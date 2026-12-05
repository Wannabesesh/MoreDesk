'use strict';
const test = require('node:test');
const assert = require('node:assert');
const I = require('../src/i18n');

test('English and Russian dictionaries have exactly the same keys', () => {
  const en = Object.keys(I.DICT.en).sort(), ru = Object.keys(I.DICT.ru).sort();
  assert.deepStrictEqual(en.filter(k => !ru.includes(k)), [], 'missing in ru');
  assert.deepStrictEqual(ru.filter(k => !en.includes(k)), [], 'missing in en');
});

test('t() substitutes variables and falls back to the key', () => {
  I.setLang('en');
  assert.strictEqual(I.t('timer.played', { t: '2 h' }), 'In games for 2 h');
  assert.strictEqual(I.t('no.such.key'), 'no.such.key');
});

test('plural forms: English one/other, Russian one/few/many', () => {
  I.setLang('en');
  assert.strictEqual(I.t('time.daysAgo', { n: 1 }), '1 day ago');
  assert.strictEqual(I.t('time.daysAgo', { n: 5 }), '5 days ago');
  I.setLang('ru');
  assert.strictEqual(I.t('time.daysAgo', { n: 1 }), '1 день назад');
  assert.strictEqual(I.t('time.daysAgo', { n: 3 }), '3 дня назад');
  assert.strictEqual(I.t('time.daysAgo', { n: 11 }), '11 дней назад');
  assert.strictEqual(I.t('time.daysAgo', { n: 21 }), '21 день назад');
});

test('setLang ignores unknown languages', () => {
  I.setLang('ru'); I.setLang('xx');
  assert.strictEqual(I.lang(), 'ru');
});

test('duration: minutes, whole hours, hours and minutes', () => {
  I.setLang('en');
  assert.deepStrictEqual([I.duration(20e3), I.duration(45 * 60e3), I.duration(120 * 60e3), I.duration(72 * 60e3)],
    ['1 min', '45 min', '2 h', '1 h 12 min']);
  I.setLang('ru');
  assert.strictEqual(I.duration(72 * 60e3), '1 ч 12 мин');
  assert.strictEqual(I.locale(), 'ru-RU');
});
