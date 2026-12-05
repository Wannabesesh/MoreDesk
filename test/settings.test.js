'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const S = require('../src/settings');

test('defaults follow the system language: Russian locale gets ru / RUB-friendly region', () => {
  const ru = S.defaults({ locale: 'ru-RU', country: 'KZ' });
  assert.strictEqual(ru.lang, 'ru');
  assert.deepStrictEqual(ru.steam, { path: null, accountId: null, cc: 'kz', l: 'russian' });
  const en = S.defaults({ locale: 'en-GB', country: '' });
  assert.strictEqual(en.lang, 'en');
  assert.deepStrictEqual(en.steam, { path: null, accountId: null, cc: 'us', l: 'english' });
  assert.strictEqual(en.adultTrailers, false);
  assert.strictEqual(en.firstRun, true);
  assert.deepStrictEqual(en.modes, { game: true, dev: true, play: true });
});

test('merge keeps unknown keys out and fills missing ones from defaults', () => {
  const d = S.defaults({ locale: 'en-US' });
  const m = S.merge(d, { lang: 'ru', steam: { cc: 'de' }, junk: 1, modes: { dev: false } });
  assert.strictEqual(m.lang, 'ru');
  assert.deepStrictEqual(m.steam, { path: null, accountId: null, cc: 'de', l: 'english' });
  assert.deepStrictEqual(m.modes, { game: true, dev: false, play: true });
  assert.ok(!('junk' in m));
});

test('merge rejects values of the wrong type', () => {
  const d = S.defaults({ locale: 'en-US' });
  const m = S.merge(d, { lang: 'xx', opacity: 'loud', adultTrailers: 'yes', hotkey: 42 });
  assert.strictEqual(m.lang, 'en');
  assert.strictEqual(m.opacity, d.opacity);
  assert.strictEqual(m.adultTrailers, false);
  assert.strictEqual(m.hotkey, d.hotkey);
});

test('load: missing or broken file gives defaults, save/load round-trips', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moredesk-cfg-'));
  const f = path.join(dir, 'settings.json');
  try {
    assert.strictEqual(S.load(f, { locale: 'en-US' }).lang, 'en');
    fs.writeFileSync(f, '{oops');
    assert.strictEqual(S.load(f, { locale: 'ru-RU' }).lang, 'ru');
    const s = S.merge(S.defaults({ locale: 'en-US' }), { lang: 'ru', firstRun: false });
    S.save(f, s);
    assert.deepStrictEqual(S.load(f, { locale: 'en-US' }), s);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('portable build: autostart is off by default (its exe lives in a temp folder)', () => {
  assert.strictEqual(S.defaults({ locale: 'en-US' }).autostart, true);
  assert.strictEqual(S.defaults({ locale: 'en-US', portable: true }).autostart, false);
});

test('save() never throws (a locked or read-only file must not crash the app)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'md-set-'));
  const blocker = path.join(dir, 'settings.json');
  fs.mkdirSync(blocker);                       // a directory where the file should be: rename fails
  assert.strictEqual(S.save(blocker, S.defaults()), false);
  assert.strictEqual(S.save(path.join(dir, 'ok.json'), S.defaults()), true);
});

test('steam.path: a folder the user picked by hand is kept; junk is dropped', () => {
  const d = S.defaults();
  assert.strictEqual(d.steam.path, null);
  assert.strictEqual(S.merge(d, { steam: { path: 'D:/Games/Steam' } }).steam.path, 'D:/Games/Steam');
  assert.strictEqual(S.merge(d, { steam: { path: 42 } }).steam.path, null);
  assert.strictEqual(S.merge(d, { steam: { path: null } }).steam.path, null);
});

test('playLimit: off by default, only whole non-negative minutes', () => {
  const d = S.defaults();
  assert.strictEqual(d.playLimit, 0);
  assert.strictEqual(S.merge(d, { playLimit: 120 }).playLimit, 120);
  assert.strictEqual(S.merge(d, { playLimit: -5 }).playLimit, 0);
  assert.strictEqual(S.merge(d, { playLimit: 'a lot' }).playLimit, 0);
  assert.strictEqual(S.merge(d, { playLimit: 1e9 }).playLimit, 24 * 60);
});

test('nudges: water and stretch reminders are off by default, booleans only', () => {
  const d = S.defaults();
  assert.deepStrictEqual(d.nudges, { water: false, stretch: false });
  assert.deepStrictEqual(S.merge(d, { nudges: { water: true, stretch: 'yes', junk: true } }).nudges, { water: true, stretch: false });
});

test('trailers: background video quality, 1080p by default, only off/480/720/1080', () => {
  const d = S.defaults();
  assert.strictEqual(d.trailers, 1080);
  assert.strictEqual(S.merge(d, { trailers: 720 }).trailers, 720);
  assert.strictEqual(S.merge(d, { trailers: 0 }).trailers, 0);
  assert.strictEqual(S.merge(d, { trailers: 4000 }).trailers, 1080);
  assert.strictEqual(S.merge(d, { trailers: '720' }).trailers, 1080);
});
