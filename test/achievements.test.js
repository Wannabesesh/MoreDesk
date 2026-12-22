'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { listAchievements, createReader } = require('../src/achievements');

const kv = o => Buffer.concat([...Object.entries(o).map(([k, v]) => {
  const key = Buffer.from(k + '\0');
  if (typeof v === 'string') return Buffer.concat([Buffer.from([1]), key, Buffer.from(v + '\0')]);
  if (typeof v === 'number') { const b = Buffer.alloc(4); b.writeInt32LE(v | 0); return Buffer.concat([Buffer.from([2]), key, b]); }
  return Buffer.concat([Buffer.from([0]), key, kv(v)]);
}), Buffer.from([8])]);
const ach = (en, ru, icon = 'a1.jpg') => ({ name: 'X', display: { name: ru ? { english: en, russian: ru } : { english: en }, desc: { english: 'd' }, icon } });
const schema = kv({ 5: { stats: { 1: { bits: { 0: ach('One', 'Раз'), 1: ach('Two'), 31: ach('Three', 'Три', '../x.jpg') } }, 2: { name: 'kills' } } } });
const stats = t => kv({ cache: { crc: 1, 1: { data: (1 | 2 ** 31) | 0, AchievementTimes: { 0: 1000, 31: t } } } });

test('listAchievements: language with English fallback, bit 31, only plain icon names', () => {
  const l = listAchievements(schema, stats(2000), 5, 'russian');
  assert.deepStrictEqual(l.map(a => [a.name, a.at]), [['Раз', 1000e3], ['Two', 0], ['Три', 2000e3]]);
  assert.match(l[0].icon, /^https:\/\/shared\.steamstatic\.com\/community_assets\/images\/apps\/5\/a1\.jpg$/);
  assert.strictEqual(l[2].icon, null);
});

test('reader: splits old and new, re-reads only when the file changed, survives a half-written file', () => {
  let m = 1, buf = stats(2000), reads = 0;
  const r = createReader({ stat: () => m, read: f => { reads++; return /Schema/.test(f) ? schema : buf; } });
  const q = { steam: 'S', user: '1', app: 5, since: 1900e3, lang: 'english' };
  const a = r(q);
  assert.deepStrictEqual([a.total, a.before, a.events.map(e => e.name)], [3, 1, ['Three']]);
  r(q); assert.strictEqual(reads, 2);
  m = 2; buf = buf.subarray(0, 20);
  assert.strictEqual(r(q).events.length, 1);
  m = 3; buf = stats(3000);
  assert.strictEqual(r(q).events[0].at, 3000e3);
});

test('reader: no files = null', () => {
  assert.strictEqual(createReader({ stat: () => { throw new Error('x'); }, read: () => { throw new Error('x'); } })({ steam: 'S', user: '1', app: 5, since: 0 }), null);
});
