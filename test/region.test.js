'use strict';
const test = require('node:test');
const assert = require('node:assert');
const R = require('../src/region');

test('feedEnabled: explicit choice wins, otherwise feeds in the UI language (or any) are on', () => {
  const ru = { id: 'stopgame', lang: 'ru' }, en = { id: 'ign', lang: 'en' }, any = { id: 'hn', lang: 'any' };
  assert.strictEqual(R.feedEnabled({}, ru, 'ru'), true);
  assert.strictEqual(R.feedEnabled({}, en, 'ru'), false);
  assert.strictEqual(R.feedEnabled({}, any, 'ru'), true);
  assert.strictEqual(R.feedEnabled({ ign: true }, en, 'ru'), true);
  assert.strictEqual(R.feedEnabled({ stopgame: false }, ru, 'ru'), false);
});

test('formatPrice uses the store currency and the UI language', () => {
  assert.strictEqual(R.formatPrice(0, 'USD', 'en'), 'Free');
  assert.strictEqual(R.formatPrice(0, 'KZT', 'ru'), 'Бесплатно');
  assert.strictEqual(R.formatPrice(1999, 'USD', 'en'), '$19.99');
  assert.strictEqual(R.formatPrice(899000, 'KZT', 'ru').replace(/\s/g, ' '), '8 990 ₸');
  assert.strictEqual(R.formatPrice(null, 'USD', 'en'), '');
});

test('parseReleaseDate understands Steam dates in Russian and English', () => {
  const d = (y, m, day) => new Date(y, m, day).getTime();
  assert.strictEqual(R.parseReleaseDate('5 дек. 2026'), d(2026, 11, 5));
  assert.strictEqual(R.parseReleaseDate('12 мая 2025'), d(2025, 4, 12));
  assert.strictEqual(R.parseReleaseDate('5 Dec, 2026'), d(2026, 11, 5));
  assert.strictEqual(R.parseReleaseDate('Dec 5, 2026'), d(2026, 11, 5));
  assert.strictEqual(R.parseReleaseDate('Coming soon'), null);
  assert.strictEqual(R.parseReleaseDate('Q1 2027'), null);
});

test('tidyPrice drops empty cents and keeps the currency sign', () => {
  assert.strictEqual(R.tidyPrice('8 990,00₸'), '8 990 ₸');
  assert.strictEqual(R.tidyPrice('$19.99'), '$19.99');
  assert.strictEqual(R.tidyPrice('1 299 руб.'), '1 299 руб.');
});

test('searchLang: store search falls back to English when we cannot parse that language\'s dates', () => {
  const { searchLang } = require('../src/region');
  assert.strictEqual(searchLang('russian'), 'russian');
  assert.strictEqual(searchLang('english'), 'english');
  for (const l of ['german', 'french', 'japanese', 'schinese', '', undefined]) assert.strictEqual(searchLang(l), 'english');
});
