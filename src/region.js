'use strict';
// Region and language helpers for the data sources: which feeds are on, prices, Steam release dates.

// A feed is on if the user said so; otherwise if it speaks the UI language (or is language-neutral).
const feedEnabled = (choices, feed, uiLang) =>
  typeof choices?.[feed.id] === 'boolean' ? choices[feed.id] : feed.lang === uiLang || feed.lang === 'any';

function formatPrice(cents, currency, lang) {
  if (cents == null) return '';
  if (cents === 0) return lang === 'ru' ? 'Бесплатно' : 'Free';
  const v = cents / 100;
  try {
    return new Intl.NumberFormat(lang === 'ru' ? 'ru-RU' : 'en-US', {
      style: 'currency', currency: currency || 'USD', currencyDisplay: 'narrowSymbol', minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2,
    }).format(v);
  } catch { return String(v); }
}

// Steam search HTML gives prices already formatted: "8 990,00₸" -> "8 990 ₸"
const tidyPrice = p => String(p || '').replace(/[,.]00(?=\D|$)/, '').replace(/\s*₸/, ' ₸').trim();

const MONTHS = {
  'янв': 0, 'фев': 1, 'мар': 2, 'апр': 3, 'мая': 4, 'май': 4, 'июн': 5, 'июл': 6, 'авг': 7, 'сен': 8, 'окт': 9, 'ноя': 10, 'дек': 11,
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};
function parseReleaseDate(s) {
  const t = String(s || '').toLowerCase();
  let m = t.match(/(\d{1,2})\s+([a-zа-я]{3})[a-zа-я.]*,?\s+(\d{4})/i);          // "5 дек. 2026", "5 Dec, 2026"
  if (m && MONTHS[m[2]] !== undefined) return new Date(+m[3], MONTHS[m[2]], +m[1]).getTime();
  m = t.match(/([a-z]{3})[a-z.]*\s+(\d{1,2}),?\s+(\d{4})/i);                   // "Dec 5, 2026"
  if (m && MONTHS[m[1]] !== undefined) return new Date(+m[3], MONTHS[m[1]], +m[2]).getTime();
  return null;
}

// Store search pages carry release dates as text; parseReleaseDate reads English and Russian only.
const searchLang = l => (l === 'russian' ? 'russian' : 'english');

module.exports = { feedEnabled, formatPrice, tidyPrice, parseReleaseDate, searchLang };
