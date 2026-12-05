'use strict';
// What the windows may open externally and where they may navigate. Links come from news feeds: untrusted.
const path = require('path');
const { fileURLToPath } = require('url');

// steam:// only for safe verbs: run/install a game, client pages. No run (arguments!), exit, uninstall and the like.
const STEAM_VERBS = new Set(['rungameid', 'install', 'nav', 'store', 'openurl', 'url']);

function isExternalAllowed(url) {
  let u; try { u = new URL(url); } catch { return false; }
  if (u.protocol === 'http:' || u.protocol === 'https:') return true;
  if (u.protocol === 'steam:') return STEAM_VERBS.has(u.hostname.toLowerCase());
  return false;
}

const inDir = (p, dir) => {
  const rel = path.relative(path.resolve(dir), path.resolve(p));
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
};

// in-window navigation only to the app's own pages
function isOwnPage(url, root) {
  let u; try { u = new URL(url); } catch { return false; }
  if (u.protocol !== 'file:') return false;
  let p; try { p = fileURLToPath(u.href.replace(/[?#].*$/, ''), { windows: true }); } catch { return false; }
  const rel = path.relative(path.resolve(root), path.resolve(p)).toLowerCase();
  return rel === 'index.html' || rel === 'big.html';
}

// Remote images from feeds and APIs: https only. A file:// or UNC image from a feed would make Windows open
// an SMB connection to that host; protocol-relative "//host/x" would resolve to file:// in our file:// page.
function safeImage(url) {
  if (typeof url !== 'string') return null;
  const s = url.trim().replace(/^\/\//, 'https://').replace(/ /g, '%20');
  return /^https:\/\/[^/\\\s]/i.test(s) && !/[\s\\]/.test(s) ? s : null;
}

module.exports = { isExternalAllowed, isOwnPage, inDir, safeImage };
