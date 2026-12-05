'use strict';
const test = require('node:test');
const assert = require('node:assert');
const P = require('../src/placement');

const mon = (id, x, w = 1920, h = 1080) => ({ id, bounds: { x, y: 0, width: w, height: h }, workArea: { x, y: 0, width: w, height: h - 40 } });
const LEFT = mon(1, 0), RIGHT = mon(2, 1920);
const onRight = { x: 1960, y: 30, width: 1500, height: 400 };

test('defaultBounds: top half of the monitor, full width with a margin', () => {
  assert.deepStrictEqual(P.defaultBounds(RIGHT), { x: 1936, y: 16, width: 1888, height: 504 });
});

test('pickDisplay: the chosen monitor, else the rightmost one', () => {
  assert.strictEqual(P.pickDisplay([LEFT, RIGHT], 1).id, 1);
  assert.strictEqual(P.pickDisplay([LEFT, RIGHT], null).id, 2);
  assert.strictEqual(P.pickDisplay([LEFT, RIGHT], 999).id, 2);
});

test('place: saved bounds are used when they sit on the widget\'s monitor', () => {
  assert.deepStrictEqual(P.place({ displays: [LEFT, RIGHT], display: 2, saved: onRight }), onRight);
});

test('place: monitor unplugged -> default spot on what is left; plugged back -> the saved spot again', () => {
  const away = P.place({ displays: [LEFT], display: 2, saved: onRight });
  assert.deepStrictEqual(away, P.defaultBounds(LEFT));
  assert.deepStrictEqual(P.place({ displays: [LEFT, RIGHT], display: 2, saved: onRight }), onRight);
});

test('place: saved bounds on another monitor than the chosen one are not used', () => {
  assert.deepStrictEqual(P.place({ displays: [LEFT, RIGHT], display: 1, saved: onRight }), P.defaultBounds(LEFT));
});

test('place: no saved bounds -> default on the chosen monitor', () => {
  assert.deepStrictEqual(P.place({ displays: [LEFT, RIGHT], display: null, saved: null }), P.defaultBounds(RIGHT));
});

test('displayOf: the monitor holding most of the window', () => {
  assert.strictEqual(P.displayOf([LEFT, RIGHT], onRight).id, 2);
  assert.strictEqual(P.displayOf([LEFT, RIGHT], { x: 100, y: 30, width: 2000, height: 400 }).id, 1);
});
