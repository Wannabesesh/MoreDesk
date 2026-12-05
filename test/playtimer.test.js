'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createPlayTimer, pickPhrase, BREAK_MS, REPEAT_MS } = require('../src/playtimer');

const MIN = 60e3;
// play for `mins` minutes in 5-second polls, collecting events
function play(T, from, mins, limitMin, running = true) {
  const events = [];
  let r;
  for (let t = from + 5e3; t <= from + mins * MIN; t += 5e3) {
    r = T.tick({ now: t, running, limitMin });
    if (r.event) events.push([r.event, Math.round(r.playedMs / MIN)]);
  }
  return { events, last: r, end: from + mins * MIN };
}

test('off: no events, no time left', () => {
  const T = createPlayTimer();
  T.tick({ now: 0, running: true, limitMin: 0 });
  const { events, last } = play(T, 0, 200, 0);
  assert.deepStrictEqual(events, []);
  assert.strictEqual(last.leftMs, null);
  assert.ok(last.playedMs >= 199 * MIN);
});

test('a warning 10 minutes before the limit, then "time is up", then a repeat every 10 minutes', () => {
  const T = createPlayTimer();
  T.tick({ now: 0, running: true, limitMin: 120 });
  const { events } = play(T, 0, 145, 120);
  assert.deepStrictEqual(events, [['warn', 110], ['up', 120], ['up', 130], ['up', 140]]);
  assert.strictEqual(REPEAT_MS, 10 * MIN);
});

test('time left counts down while playing', () => {
  const T = createPlayTimer();
  T.tick({ now: 0, running: true, limitMin: 60 });
  const { last } = play(T, 0, 20, 60);
  assert.strictEqual(Math.round(last.leftMs / MIN), 40);
});

test('only time in a game counts; a short pause keeps the session', () => {
  const T = createPlayTimer();
  T.tick({ now: 0, running: true, limitMin: 60 });
  let s = play(T, 0, 30, 60);
  s = play(T, s.end, 10, 60, false);                     // 10 min in the menu of another app
  assert.strictEqual(Math.round(s.last.playedMs / MIN), 30);
  s = play(T, s.end, 30, 60);
  assert.deepStrictEqual(s.events.map(e => e[0]), ['warn', 'up']);
});

test('a break of 15 minutes starts a new session', () => {
  const T = createPlayTimer();
  T.tick({ now: 0, running: true, limitMin: 60 });
  let s = play(T, 0, 55, 60);
  assert.deepStrictEqual(s.events.map(e => e[0]), ['warn']);
  s = play(T, s.end, BREAK_MS / MIN, 60, false);
  assert.strictEqual(s.last.playedMs, 0);
  s = play(T, s.end, 30, 60);
  assert.deepStrictEqual(s.events, []);
});

test('the computer sleeping mid-game does not count as play', () => {
  const T = createPlayTimer();
  T.tick({ now: 0, running: true, limitMin: 60 });
  const r = T.tick({ now: 8 * 60 * MIN, running: true, limitMin: 60 });
  assert.ok(r.playedMs < MIN, String(r.playedMs));
  assert.strictEqual(r.event, null);
});

test('MoreDesk started mid-game: the game\'s start time counts', () => {
  const T = createPlayTimer();
  const r = T.tick({ now: 100 * MIN, running: true, since: 50 * MIN, limitMin: 60 });
  assert.strictEqual(Math.round(r.playedMs / MIN), 50);
  const r2 = T.tick({ now: 100 * MIN + 5e3, running: true, since: 50 * MIN, limitMin: 60 });
  assert.strictEqual(Math.round(r2.playedMs / MIN), 50);
});

test('turning the timer on past the limit says "time is up" once, not a warning first', () => {
  const T = createPlayTimer();
  T.tick({ now: 0, running: true, limitMin: 0 });
  const s = play(T, 0, 90, 0);
  const r = T.tick({ now: s.end + 5e3, running: true, limitMin: 60 });
  assert.strictEqual(r.event, 'up');
  const after = play(T, s.end + 5e3, 9, 60);
  assert.deepStrictEqual(after.events, []);
});

test('raising the limit mid-session re-arms the warning', () => {
  const T = createPlayTimer();
  T.tick({ now: 0, running: true, limitMin: 30 });
  let s = play(T, 0, 31, 30);
  assert.deepStrictEqual(s.events.map(e => e[0]), ['warn', 'up']);
  s = play(T, s.end, 30, 60);
  assert.deepStrictEqual(s.events, [['warn', 50], ['up', 60]]);
});

test('pickPhrase never repeats the previous phrase', () => {
  for (let i = 0; i < 200; i++) {
    const last = i % 10, n = pickPhrase(10, last, Math.random);
    assert.ok(n >= 0 && n < 10 && n !== last);
  }
  assert.strictEqual(pickPhrase(10, -1, () => 0.999), 9);
});

// water and stretch nudges: hourly in play time, half an hour apart
function nudgesOver(T, from, mins, nudges, running = true, limitMin = 0) {
  const out = [];
  let r;
  for (let t = from + 5e3; t <= from + mins * MIN; t += 5e3) {
    r = T.tick({ now: t, running, limitMin, nudges });
    for (const n of r.nudges) out.push([n, Math.round(r.playedMs / MIN)]);
  }
  return { out, end: from + mins * MIN, last: r };
}
const BOTH = { water: true, stretch: true };

test('nudges: water at 30, 90, 150 min of play, stretch at 60, 120', () => {
  const T = createPlayTimer();
  T.tick({ now: 0, running: true, nudges: BOTH });
  const { out } = nudgesOver(T, 0, 155, BOTH);
  assert.deepStrictEqual(out, [['water', 30], ['stretch', 60], ['water', 90], ['stretch', 120], ['water', 150]]);
});

test('nudges: only the enabled ones; enabling later does not replay what was missed', () => {
  const T = createPlayTimer();
  T.tick({ now: 0, running: true, nudges: { water: false, stretch: true } });
  let s = nudgesOver(T, 0, 70, { water: false, stretch: true });
  assert.deepStrictEqual(s.out, [['stretch', 60]]);
  s = nudgesOver(T, s.end, 25, BOTH);
  assert.deepStrictEqual(s.out, [['water', 90]]);
});

test('nudges: a 15-minute break starts the hour over', () => {
  const T = createPlayTimer();
  T.tick({ now: 0, running: true, nudges: BOTH });
  let s = nudgesOver(T, 0, 25, BOTH);
  s = nudgesOver(T, s.end, 15, BOTH, false);
  s = nudgesOver(T, s.end, 25, BOTH);
  assert.deepStrictEqual(s.out, []);
  s = nudgesOver(T, s.end, 6, BOTH);
  assert.deepStrictEqual(s.out.map(n => n[0]), ['water']);
});

test('nudges: MoreDesk started mid-game does not fire at once', () => {
  const T = createPlayTimer();
  const r = T.tick({ now: 100 * MIN, running: true, since: 5 * MIN, nudges: BOTH });
  assert.deepStrictEqual(r.nudges, []);
  const s = nudgesOver(T, 100 * MIN, 30, BOTH);
  assert.deepStrictEqual(s.out, [['stretch', 120]]);
});

test('nudges: nothing while not in a game', () => {
  const T = createPlayTimer();
  T.tick({ now: 0, running: false, nudges: BOTH });
  assert.deepStrictEqual(nudgesOver(T, 0, 120, BOTH, false).out, []);
});
