'use strict';
// User settings: one JSON file in the app's data folder. Unknown keys are dropped, wrong types fall back to defaults.
const fs = require('fs');
const path = require('path');

const LANGS = ['en', 'ru'];

function defaults({ locale = 'en-US', country = '', portable = false } = {}) {
  const lang = /^ru\b/i.test(locale) ? 'ru' : 'en';
  const cc = (country || (lang === 'ru' ? 'ru' : 'us')).toLowerCase();
  return {
    lang,
    modes: { game: true, dev: true, play: true },
    opacity: 0.62,
    autostart: !portable,         // the portable exe unpacks to a temp folder: off unless asked
    display: null,                // display id the widget lives on; null = rightmost
    bounds: null,
    collapsed: false,
    hotkey: 'win+g',              // 'win+g' | 'ctrl+alt+g' | 'off' | an Electron accelerator
    steam: { path: null, accountId: null, cc, l: lang === 'ru' ? 'russian' : 'english' },   // path: picked by hand, else auto
    adultTrailers: false,
    trailers: 1080,               // background video in PLAY: max height, 0 = off
    scene: true,                  // the second screen: the widget becomes the running game's scene
    background: [],               // app ids that do not count as playing (desktop companions, wallpapers)
    playLimit: 0,                 // minutes of play before a break reminder; 0 = off
    nudges: { water: false, stretch: false },   // hourly reminders while gaming
    sources: {},                  // source id -> enabled (missing = default for the language)
    prefs: {},                    // small UI state (tabs, sort orders)
    firstRun: true,
  };
}

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

// Takes the shape and types from `base`; values from `patch` win when they fit.
function merge(base, patch) {
  const out = {};
  for (const [k, b] of Object.entries(base)) {
    const p = isObj(patch) ? patch[k] : undefined;
    if (p === undefined) { out[k] = isObj(b) ? merge(b, {}) : b; continue; }
    if (k === 'lang') out[k] = LANGS.includes(p) ? p : b;
    else if (k === 'sources') out[k] = isObj(p) ? Object.fromEntries(Object.entries(p).filter(([, v]) => typeof v === 'boolean')) : b;
    else if (k === 'prefs') out[k] = isObj(p) ? p : b;
    else if (k === 'bounds') out[k] = isObj(p) && ['x', 'y', 'width', 'height'].every(n => Number.isFinite(p[n])) ? p : b;
    else if (k === 'path') out[k] = p === null || typeof p === 'string' ? p : b;
    else if (k === 'display' || k === 'accountId') out[k] = p === null || typeof p === 'number' || typeof p === 'string' ? p : b;
    else if (k === 'trailers') out[k] = [0, 480, 720, 1080].includes(p) ? p : b;
    else if (k === 'background') out[k] = Array.isArray(p) ? [...new Set(p.filter(n => Number.isInteger(n) && n > 0))].slice(0, 200) : b;
    else if (k === 'playLimit') out[k] = Number.isFinite(p) ? Math.min(24 * 60, Math.max(0, Math.round(p))) : b;
    else if (k === 'opacity') out[k] = Number.isFinite(p) ? Math.min(1, Math.max(0.2, p)) : b;
    else if (isObj(b)) out[k] = merge(b, p);
    else out[k] = typeof p === typeof b ? p : b;
  }
  return out;
}

function load(file, env) {
  const d = defaults(env);
  try { return merge(d, JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { return d; }
}

// Returns false instead of throwing: antivirus or an editor holding the file must not crash the app.
function save(file, s) {
  const tmp = file + '.tmp';
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(s, null, 2));
    fs.renameSync(tmp, file);
    return true;
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch {}
    console.warn('settings not saved:', e.code || e.message);
    return false;
  }
}

module.exports = { defaults, merge, load, save, LANGS };
