'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { parsePercentages, createRarity } = require('../src/rarity');
const answer = o => ({ achievementpercentages: { achievements: Object.entries(o).map(([name, percent]) => ({ name, percent })) } });
const tick = () => new Promise(r => setImmediate(r));

test('parsePercentages: names without case, percent may be a string, zeros only = not counted yet', () => {
  assert.deepStrictEqual(parsePercentages(answer({ ACH_One: '40.0', two: 1.4, bad: 'x' })), { ach_one: 40, two: 1.4 });
  assert.strictEqual(parsePercentages(answer({ a: 0, b: '0.0' })), null);
  assert.strictEqual(parsePercentages({}), null);
  assert.strictEqual(parsePercentages(null), null);
});

test('rarity: loads once, answers from the store, refreshes after a week and keeps the old answer meanwhile', async () => {
  let now = 0, calls = [], ready = 0, saved = null, reply = answer({ a: 5 });
  const make = data => createRarity({ store: { load: () => data, save: v => { saved = structuredClone(v); } }, onReady: () => { ready++; }, now: () => now, fetchJson: async u => { calls.push(u); return reply; } });
  const r = make({});
  assert.strictEqual(r(7)('a'), null); r(7);
  await tick();
  assert.deepStrictEqual([calls.length, ready, r(7)('a'), r(7)('constructor')], [1, 1, 5, null]);
  assert.match(calls[0], /gameid=7$/);
  const again = make(saved);
  assert.strictEqual(again(7)('a'), 5); assert.strictEqual(calls.length, 1);
  now = 8 * 24 * 3600e3; reply = answer({ a: 4 });
  assert.strictEqual(again(7)('a'), 5); await tick();
  assert.strictEqual(again(7)('a'), 4);
});

test('rarity: offline is quiet, the next try comes in 10 minutes', async () => {
  let now = 0, calls = 0;
  const r = createRarity({ store: { load: () => ({}), save() {} }, onReady: () => assert.fail(), now: () => now, fetchJson: async () => { calls++; throw new Error('offline'); } });
  r(7); await tick(); now = 5 * 60e3; assert.strictEqual(r(7)('a'), null); await tick(); assert.strictEqual(calls, 1);
  now = 11 * 60e3; r(7); await tick(); assert.strictEqual(calls, 2);
});
