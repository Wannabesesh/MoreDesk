'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { pickMain, createSessions, SHORT_MS, CREDITS_MS } = require('../src/session');
const M = 60e3;

test('pickMain: a background game never takes the scene, the last started game does', () => {
  assert.strictEqual(pickMain([1], { background: [1], last: 1 }), null);
  assert.strictEqual(pickMain([1, 2], { background: [1], last: 2 }), 2);
  assert.strictEqual(pickMain([1, 2], { prev: 1, prevIds: [1], last: 1 }), 2);
  assert.strictEqual(pickMain([1, 2], { prev: 2, prevIds: [1, 2], last: 1 }), 2, 'stays with the current one');
  assert.strictEqual(pickMain([1], { prev: 2, prevIds: [1, 2], last: 0 }), 1);
  assert.strictEqual(pickMain([], { prev: 2 }), null);
});

test('session: credits after a real session, they leave after 10 minutes', () => {
  const s = createSessions(), run = { id: 7, since: 0 };
  assert.deepStrictEqual(s.tick({ now: 1, running: run }), { id: 7, since: 0, end: null });
  assert.strictEqual(s.tick({ now: 60 * M, running: null }).end, 60 * M);
  assert.strictEqual(s.tick({ now: 61 * M, running: null }).end, 60 * M, 'the end does not move');
  assert.strictEqual(s.tick({ now: 60 * M + CREDITS_MS, running: null }), null);
});

test('session: no credits for a short one, a dismissed one or one just marked as background', () => {
  const s = createSessions(), run = { id: 7, since: 0 };
  s.tick({ now: 1, running: run });
  assert.strictEqual(s.tick({ now: SHORT_MS - 1, running: null }), null);
  s.tick({ now: 1, running: run }); s.dismiss();
  assert.ok(s.tick({ now: 2, running: run }), 'a running session cannot be dismissed');
  s.tick({ now: 60 * M, running: null }); s.dismiss();
  assert.strictEqual(s.tick({ now: 61 * M, running: null }), null);
  s.tick({ now: 1, running: run });
  assert.strictEqual(s.tick({ now: 60 * M, running: null, background: [7] }), null);
});

test('session: another game that was running all along does not eat the credits', () => {
  const s = createSessions(), a = { id: 7, since: 10 * M }, b = { id: 9, since: 0 };
  s.tick({ now: 10 * M, running: a, ids: [7, 9] });
  assert.deepStrictEqual(s.tick({ now: 60 * M, running: b, ids: [9] }), { id: 7, since: 10 * M, end: 60 * M });
  s.dismiss();
  assert.deepStrictEqual(s.tick({ now: 61 * M, running: b, ids: [9] }), { id: 9, since: 0, end: null });
});

test('session: a game started over another one takes the scene at once, without credits', () => {
  const s = createSessions();
  s.tick({ now: 1, running: { id: 7, since: 0 }, ids: [7] });
  assert.strictEqual(s.tick({ now: 60 * M, running: { id: 9, since: 60 * M }, ids: [7, 9] }).id, 9);
  // closed and replaced within one poll
  assert.strictEqual(s.tick({ now: 90 * M, running: { id: 7, since: 90 * M }, ids: [7] }).id, 7);
});

test('session: reset forgets the game, no credits for the time nobody watched', () => {
  const s = createSessions();
  s.tick({ now: 1, running: { id: 7, since: 0 } }); s.reset();
  assert.strictEqual(s.tick({ now: 200 * M, running: null }), null);
});

test('session: launching again replaces the credits', () => {
  const s = createSessions();
  s.tick({ now: 1, running: { id: 7, since: 0 } }); s.tick({ now: 60 * M, running: null });
  assert.deepStrictEqual(s.tick({ now: 62 * M, running: { id: 7, since: 62 * M } }), { id: 7, since: 62 * M, end: null });
});
