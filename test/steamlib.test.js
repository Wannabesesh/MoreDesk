'use strict';
const test = require('node:test');
const assert = require('node:assert');
const lib = require('../src/steamlib');
const { makeSteam, collection, appinfoShard } = require('./helpers/fakesteam');

test('parseLocalConfig reads LastPlayed and Playtime per app, ignoring nested blocks', () => {
  const txt = [
    '\t\t\t\t"apps"', '\t\t\t\t{',
    '\t\t\t\t\t"668580"', '\t\t\t\t\t{',
    '\t\t\t\t\t\t"LastPlayed"\t\t"1796464029"',
    '\t\t\t\t\t\t"cloud"', '\t\t\t\t\t\t{', '\t\t\t\t\t\t\t"last_sync_state"\t\t"synchronized"', '\t\t\t\t\t\t}',
    '\t\t\t\t\t}',
    '\t\t\t\t\t"1030300"', '\t\t\t\t\t{',
    '\t\t\t\t\t\t"Playtime"\t\t"5272"',
    '\t\t\t\t\t}',
    '\t\t\t\t}',
  ].join('\n');
  assert.deepStrictEqual(lib.parseLocalConfig(txt), {
    668580: { last: 1796464029, mins: 0 },
    1030300: { last: 0, mins: 5272 },
  });
});

test('parseManifest reads appid and name', () => {
  assert.deepStrictEqual(
    lib.parseManifest('"AppState"\n{\n\t"appid"\t\t"668580"\n\t"name"\t\t"Atomic Heart"\n}'),
    { id: 668580, name: 'Atomic Heart' });
});

test('loadLibrary returns empty library when Steam is missing', async () => {
  assert.deepStrictEqual(await lib.loadLibrary({ steam: 'C:/nonexistent-steam', user: '1' }), { cols: [], games: [] });
});

test('loadLibrary: owned games, installed state, stats, collections, hidden and tools', async () => {
  const s = makeSteam({
    apps: [
      { id: 10, name: 'Counter-Strike', type: 'Game', installed: true, last: 1700000000, mins: 90 },
      { id: 20, name: 'Portal', type: 'Game' },
      { id: 30, name: 'Secret Game', type: 'Game' },
      { id: 40, name: 'Store Page I Viewed', type: 'Game', cached: false },
      { id: 228980, name: 'Steamworks Common Redistributables', type: 'Tool', installed: true },
      { id: 50, name: 'Some DLC', type: 'DLC' },
    ],
    collections: [
      collection('favorite', { id: 'favorite', name: 'Favorites', added: [20] }),
      collection('hidden', { id: 'hidden', name: 'Hidden', added: [30] }),
      collection('uc-a', { id: 'uc-a', name: 'Shooters', added: [10, 20] }),
    ],
  });
  try {
    const r = await lib.loadLibrary({ steam: s.root, user: s.accountId, other: 'Other' });
    const by = Object.fromEntries(r.games.map(g => [g.id, g]));
    assert.deepStrictEqual(Object.keys(by).map(Number).sort((a, b) => a - b), [10, 20]);   // hidden, tool, DLC, not-owned are out
    assert.deepStrictEqual(r.cols, ['Favorites', 'Shooters']);
    assert.strictEqual(by[20].col, 'Favorites');                                           // favorites win
    assert.strictEqual(by[10].col, 'Shooters');
    assert.deepStrictEqual([by[10].inst, by[10].last, by[10].mins], [true, 1700000000, 90]);
    assert.strictEqual(by[20].inst, false);
    assert.ok(by[20].cover.startsWith('file:///') && !by[20].cover.includes(' '), by[20].cover);
  } finally { s.cleanup(); }
});

test('loadLibrary puts games without a collection into the "other" group', async () => {
  const s = makeSteam({ apps: [{ id: 10, name: 'Counter-Strike', type: 'Game' }] });
  try {
    const r = await lib.loadLibrary({ steam: s.root, user: s.accountId, other: 'Other' });
    assert.deepStrictEqual(r.cols, ['Other']);
    assert.strictEqual(r.games[0].col, 'Other');
  } finally { s.cleanup(); }
});

// count filesystem work so a 5-minute refresh of a big, unchanged library stays cheap
function spyFs(fn) {
  const fs = require('fs'), orig = { readdirSync: fs.readdirSync, readFileSync: fs.readFileSync };
  const seen = { art: 0, appinfo: 0 };
  fs.readdirSync = (p, ...a) => { if (/librarycache[\\/]\d+/.test(String(p))) seen.art++; return orig.readdirSync(p, ...a); };
  fs.readFileSync = (p, ...a) => { if (/appinfo(_..)?\.vdf$/.test(String(p))) seen.appinfo++; return orig.readFileSync(p, ...a); };
  return Promise.resolve(fn()).then(r => ({ r, seen }), e => { throw e; }).finally(() => Object.assign(fs, orig));
}

test('loadLibrary: a second load of an unchanged library re-reads neither appinfo.vdf nor the art folders', async () => {
  const s = makeSteam({ apps: [{ id: 10, name: 'A', type: 'Game' }, { id: 20, name: 'B', type: 'Game' }] });
  try {
    const first = await spyFs(() => lib.loadLibrary({ steam: s.root, user: s.accountId }));
    const second = await spyFs(() => lib.loadLibrary({ steam: s.root, user: s.accountId }));
    assert.ok(first.seen.art > 0 && first.seen.appinfo === 1);
    assert.deepStrictEqual(second.seen, { art: 0, appinfo: 0 });
    assert.deepStrictEqual(second.r, first.r);
  } finally { s.cleanup(); }
});

test('loadLibrary: split appinfo cache: not-installed games are in the library, unchanged shards are not re-read, new ones are', async () => {
  const fs = require('fs'), path = require('path');
  const s = makeSteam({ sharded: true, apps: [{ id: 10, name: 'A', type: 'Game', installed: true }, { id: 20, name: 'B', type: 'Game' }, { id: 30, name: 'T', type: 'Tool' }] });
  const load = () => spyFs(() => lib.loadLibrary({ steam: s.root, user: s.accountId }));
  try {
    const first = await load(), second = await load();
    assert.deepStrictEqual(first.r.games.map(g => g.id), [10, 20]);
    assert.strictEqual(second.seen.appinfo, 0);
    assert.deepStrictEqual(second.r, first.r);
    fs.mkdirSync(path.join(s.root, 'appcache/librarycache/40'));
    fs.writeFileSync(path.join(s.root, 'appcache/appinfo/appinfo_28.vdf'), appinfoShard([{ id: 40, name: 'C', type: 'Game' }]));
    assert.deepStrictEqual((await load()).r.games.map(g => g.id), [10, 20, 40]);
  } finally { s.cleanup(); }
});

test('loadLibrary: art Steam adds later is picked up', async () => {
  const fs = require('fs'), path = require('path');
  const s = makeSteam({ apps: [{ id: 10, name: 'A', type: 'Game' }] });
  try {
    const before = await lib.loadLibrary({ steam: s.root, user: s.accountId });
    assert.strictEqual(before.games[0].logo, null);
    const dir = path.join(s.root, 'appcache', 'librarycache', '10');
    fs.writeFileSync(path.join(dir, 'logo.png'), 'x');
    const later = new Date(Date.now() + 5000); fs.utimesSync(dir, later, later);
    const after = await lib.loadLibrary({ steam: s.root, user: s.accountId });
    assert.match(after.games[0].logo, /logo\.png$/);
  } finally { s.cleanup(); }
});
