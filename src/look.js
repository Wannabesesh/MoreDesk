'use strict';
// Colors taken from a game's art (accent.js does the math). Images are read only from Steam's own files; results stay in memory.
const path = require('path');
const { fileURLToPath } = require('url');
const { nativeImage } = require('electron');
const { inDir } = require('./urls');
const { pickAccent, pickSceneAccent, logoTone } = require('./accent');

// a small bitmap of a file:// image: [buffer, width, height], or null
function pixels(url, width) {
  if (typeof url !== 'string' || !url.startsWith('file:///')) return null;
  const im = nativeImage.createFromPath(path.normalize(fileURLToPath(url)));
  if (im.isEmpty()) return null;
  const small = im.resize({ width, quality: 'good' }), z = small.getSize();
  return [small.toBitmap(), z.width, z.height];
}
const tryPick = (pick, url, width) => { try { const p = pixels(url, width); return p && pick(...p); } catch { return null; } };

// PLAY: accent from the first usable image. The addresses come from the window, so only Steam's art cache is allowed.
const accents = new Map();
function accentOf(urls, artDir) {
  const key = JSON.stringify(urls);
  if (accents.has(key)) return accents.get(key);
  const allowed = u => { try { return inDir(path.normalize(fileURLToPath(u)).toLowerCase(), artDir.toLowerCase()); } catch { return false; } };
  let res = null;
  for (const u of [].concat(urls || [])) if (allowed(u) && (res = tryPick(pickAccent, u, 64))) break;
  accents.set(key, res);
  return res;
}

// Second screen: the line's color and how to show the logo on dark. The paths come from our own library scan.
const looks = new Map();
function sceneLook({ hero, logo }) {
  const key = `${hero}|${logo}`;
  if (!looks.has(key)) looks.set(key, { acc: tryPick(pickSceneAccent, hero, 64), tone: tryPick(logoTone, logo, 80) || '' });
  return looks.get(key);
}

module.exports = { accentOf, sceneLook };
