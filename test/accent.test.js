'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { pickAccent } = require('../src/accent');

// a w×h BGRA buffer filled by (x, y) → [r, g, b]
function img(w, h, fn) {
  const b = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, bl] = fn(x, y), i = (y * w + x) * 4;
    b[i] = bl; b[i + 1] = g; b[i + 2] = r; b[i + 3] = 255;
  }
  return b;
}
const hue = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (!d) return null;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
};

test('picks the dominant vivid hue, ignoring a larger grey area', () => {
  // 70% grey, 30% saturated red
  const r = pickAccent(img(10, 10, x => x < 7 ? [90, 90, 92] : [200, 30, 40]), 10, 10);
  const h = hue(r.acc);
  assert.ok(h < 15 || h > 345, `red expected, got ${r.acc} (hue ${h})`);
});

test('accent is bright enough to read on a dark background', () => {
  const r = pickAccent(img(10, 10, () => [60, 20, 90]), 10, 10);   // dark purple art
  const [R, G, B] = [1, 3, 5].map(i => parseInt(r.acc.slice(i, i + 2), 16));
  assert.ok(Math.max(R, G, B) >= 200, `too dark: ${r.acc}`);
});

test('greyscale art returns null (keep the default accent)', () => {
  assert.strictEqual(pickAccent(img(10, 10, (x, y) => [x * 20, x * 20, x * 20 + 3]), 10, 10), null);
});

test('ink is dark on a light accent', () => {
  const r = pickAccent(img(10, 10, () => [240, 220, 40]), 10, 10);   // yellow
  assert.match(r.ink, /^#[0-3]/);
});
