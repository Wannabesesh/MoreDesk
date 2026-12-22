'use strict';
const test = require('node:test');
const assert = require('node:assert');
const st = require('../src/steamstate');

const reg = id => `\r\nHKEY_CURRENT_USER\Software\Valve\Steam\r\n    RunningAppID    REG_DWORD    0x${id.toString(16)}\r\n\r\n`;
const acf = o => `"AppState"\n{\n\t"appid"\t\t"${o.id}"\n\t"name"\t\t"${o.name}"\n\t"StateFlags"\t\t"${o.flags}"\n` +
  `\t"BytesToDownload"\t\t"${o.td}"\n\t"BytesDownloaded"\t\t"${o.d}"\n\t"BytesToStage"\t\t"${o.ts ?? 0}"\n\t"BytesStaged"\t\t"${o.s ?? 0}"\n}\n`;

test('parseRunningAppId reads the DWORD from reg query output', () => {
  assert.strictEqual(st.parseRunningAppId(reg(668580)), 668580);
  assert.strictEqual(st.parseRunningAppId(reg(0)), 0);
  assert.strictEqual(st.parseRunningAppId(''), 0);
});

test('parseProgress: downloading manifest gives percent and phase', () => {
  assert.deepStrictEqual(st.parseProgress(acf({ id: 10, name: 'CS', flags: 1026, td: 200, d: 50 })),
    { id: 10, name: 'CS', flags: 1026, pct: 25, phase: 'download' });
});

test('parseProgress: after download it reports staging', () => {
  assert.deepStrictEqual(st.parseProgress(acf({ id: 10, name: 'CS', flags: 1026, td: 200, d: 200, ts: 400, s: 100 })),
    { id: 10, name: 'CS', flags: 1026, pct: 25, phase: 'stage' });
});

test('parseProgress: fully installed or truncated manifest gives null', () => {
  assert.strictEqual(st.parseProgress(acf({ id: 10, name: 'CS', flags: 4, td: 0, d: 0 })), null);
  assert.strictEqual(st.parseProgress('"AppState"\n{\n\t"appid"\t\t"10"\n\t"StateFl'), null);
});

test('readState combines running id and downloads, survives a failing registry read', async () => {
  const r = await st.readState({ steam: 'C:/nonexistent-steam', running: async () => { throw new Error('no key'); }, cache: {} });
  assert.deepStrictEqual(r, { running: null, ids: [], downloads: [] });
  const r2 = await st.readState({ steam: 'C:/nonexistent-steam', running: async () => 668580, runningIds: async () => [4643090, 668580], cache: {} });
  assert.deepStrictEqual(r2, { running: { id: 668580 }, ids: [668580, 4643090], downloads: [] });
});

// fake file system: one library, manifests on demand
function fakeFs(manifests) {
  const calls = { readdir: 0 };
  const fsp = {
    readFile: async f => {
      if (f.endsWith('libraryfolders.vdf')) return `"libraryfolders"\n{\n\t"0"\n\t{\n\t\t"path"\t\t"D:\\\\Lib"\n\t}\n}`;
      const m = f.match(/appmanifest_(\d+)\.acf$/); if (m && manifests[m[1]]) return manifests[m[1]];
      throw new Error('ENOENT');
    },
    readdir: async () => { calls.readdir++; return Object.keys(manifests).map(id => `appmanifest_${id}.acf`); },
  };
  return { fsp, calls };
}

test('readState rescans manifests at most every 30 s while nothing downloads', async () => {
  const { fsp, calls } = fakeFs({ 10: acf({ id: 10, name: 'CS', flags: 4, td: 0, d: 0 }) });
  const cache = {}, o = t => ({ steam: 'S', running: async () => 0, fsp, cache, now: t });
  await st.readState(o(0)); await st.readState(o(5000)); await st.readState(o(29000));
  assert.strictEqual(calls.readdir, 1);
  await st.readState(o(31000));
  assert.strictEqual(calls.readdir, 2);
});

test('readState rescans every poll while something downloads', async () => {
  const { fsp, calls } = fakeFs({ 10: acf({ id: 10, name: 'CS', flags: 1026, td: 200, d: 50 }) });
  const cache = {}, o = t => ({ steam: 'S', running: async () => 0, fsp, cache, now: t });
  const r = await st.readState(o(0)); await st.readState(o(5000));
  assert.strictEqual(calls.readdir, 2);
  assert.strictEqual(r.downloads[0].pct, 25);
});

// StateFlags is a bitmask: 2 UpdateRequired, 4 FullyInstalled, 256 UpdateRunning, 512 UpdatePaused, 1024 UpdateStarted
test('parseProgress: installed game that merely needs an update (6) is not a download', () => {
  assert.strictEqual(st.parseProgress(acf({ id: 10, name: 'CS', flags: 6, td: 0, d: 0 })), null);
});

test('parseProgress: paused update is reported as paused, keeps installed flag', () => {
  assert.deepStrictEqual(st.parseProgress(acf({ id: 10, name: 'CS', flags: 1542, td: 200, d: 50 })),
    { id: 10, name: 'CS', flags: 1542, pct: 25, phase: 'paused' });
});

test('parseProgress: running update on an installed game is a download', () => {
  assert.deepStrictEqual(st.parseProgress(acf({ id: 10, name: 'CS', flags: 1030, td: 200, d: 100 })),
    { id: 10, name: 'CS', flags: 1030, pct: 50, phase: 'download' });
});

test('readState: a paused update does not make every poll read all manifests', async () => {
  let reads = 0;
  const acf = flags => `"AppState" { "appid" "5" "name" "Game" "StateFlags" "${flags}" "BytesToDownload" "100" "BytesDownloaded" "10" }`;
  let flags = 4 | 512;
  const fsp = {
    readFile: async f => { if (/libraryfolders/.test(f)) return '"libraryfolders" { "0" { "path" "C:\\\\S" } }'; reads++; return acf(flags); },
    readdir: async () => ['appmanifest_5.acf'],
  };
  const cache = {}, poll = now => st.readState({ steam: 'C:/S', running: async () => 0, fsp, now, cache });
  assert.strictEqual((await poll(1000)).downloads[0].phase, 'paused');
  await poll(6000); assert.strictEqual(reads, 1);
  flags = 4 | 1024; await poll(40000); assert.strictEqual(reads, 2);
  await poll(45000); assert.strictEqual(reads, 3, 'a moving download is followed on every poll');
});
