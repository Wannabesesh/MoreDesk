'use strict';
// The Steam library for PLAY mode. Read-only: nothing is ever written into Steam's files.
const fs = require('fs');
const path = require('path');
const { parseAppInfo, parseCloudCollections, parseLibraryFolders, blockBody, TOOLS } = require('./steamenv');

const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
const ls = d => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };

function parseLocalConfig(text) {
  const out = {};
  for (const m of text.matchAll(/"(\d+)"\s*\n\s*\{/g)) {
    const body = blockBody(text, m.index + m[0].length);
    const own = body.replace(/\{[^]*?\}/g, '');          // only the block's own keys, not nested ones
    const lp = own.match(/"LastPlayed"\s+"(\d+)"/), pt = own.match(/"Playtime"\s+"(\d+)"/);
    if (!lp && !pt) continue;
    const id = +m[1], o = out[id] ||= { last: 0, mins: 0 };
    if (lp) o.last = Math.max(o.last, +lp[1]);
    if (pt) o.mins = Math.max(o.mins, +pt[1]);
  }
  return out;
}

function parseManifest(text) {
  return { id: +(text.match(/"appid"\s+"(\d+)"/) || [])[1], name: (text.match(/"name"\s+"([^"]*)"/) || [])[1] };
}

const fileUrl = p => 'file:///' + encodeURI(p.replace(/\\/g, '/'));

function findArt(dir, entries, names) {
  for (const n of names) {
    if (entries.some(e => e.isFile() && e.name === n)) return fileUrl(path.join(dir, n));
    for (const e of entries) if (e.isDirectory() && fs.existsSync(path.join(dir, e.name, n))) return fileUrl(path.join(dir, e.name, n));
  }
  return null;
}

// The library refreshes every few minutes and can hold thousands of games: parse appinfo only when its
// files changed, and look for a game's art only when its folder changed (Steam adds art as new files/subfolders).
const mtime = p => { try { const s = fs.statSync(p); return `${s.size}:${s.mtimeMs}`; } catch { return null; } };
// localconfig.vdf: play stats per app ({ id: { last, mins } }); PLAY, GAME's "my games" and main all read it
let lcMemo = { key: null, stats: {} };
function readLocalConfig(file) {
  const key = file && file + '|' + mtime(file);
  if (!file) return {};
  if (lcMemo.key !== key) lcMemo = { key, stats: parseLocalConfig(read(file) || '') };
  return lcMemo.stats;
}
let infoMemo = new Map();          // file → { key, apps }: a change in one shard re-reads only that shard
function appInfo(steam) {
  // Steam since December 2026 splits the cache into appcache/appinfo/appinfo_00..ff.vdf; older clients have one file
  const dir = path.join(steam, 'appcache', 'appinfo');
  const shards = ls(dir).filter(e => e.isFile() && /^appinfo_[0-9a-f]+\.vdf$/i.test(e.name)).map(e => path.join(dir, e.name));
  const files = shards.length ? shards : [path.join(steam, 'appcache', 'appinfo.vdf')];
  infoMemo = new Map(files.map(f => {
    const key = mtime(f), hit = infoMemo.get(f);
    if (hit && hit.key === key) return [f, hit];
    try { return [f, { key, apps: parseAppInfo(fs.readFileSync(f)) }]; } catch { return [f, { key: null, apps: new Map() }]; }
  }));
  return new Map([...infoMemo.values()].flatMap(m => [...m.apps]));
}
const artMemo = new Map();
function artOf(dir) {
  const key = mtime(dir), hit = artMemo.get(dir);
  if (hit && hit.key === key) return hit.art;
  const entries = ls(dir);
  const art = {
    cover: findArt(dir, entries, ['library_600x900.jpg', 'library_capsule.jpg']),
    hero: findArt(dir, entries, ['library_hero.jpg']),
    logo: findArt(dir, entries, ['logo.png']),
    header: findArt(dir, entries, ['library_header.jpg', 'header.jpg']),
  };
  artMemo.set(dir, { key, art });
  return art;
}

// Owned games = apps Steam keeps library art for (appcache/librarycache/<id>) whose type in appinfo is "game",
// plus anything installed. Hidden games (the "Hidden" collection) are left out.
async function loadLibrary({ steam, user, other = 'Other' } = {}) {
  if (!steam) return { cols: [], games: [] };
  const folders = read(path.join(steam, 'steamapps', 'libraryfolders.vdf'));
  if (folders == null) return { cols: [], games: [] };

  const info = appInfo(steam);
  const cfg = user ? path.join(steam, 'userdata', String(user), 'config') : null;
  const stats = cfg ? readLocalConfig(path.join(cfg, 'localconfig.vdf')) : {};
  const { hidden, cols } = cfg ? parseCloudCollections(read(path.join(cfg, 'cloudstorage', 'cloud-storage-namespace-1.json')) || '')
    : { hidden: new Set(), cols: [] };

  const names = {}, installed = new Set();
  const cache = path.join(steam, 'appcache', 'librarycache');
  for (const e of ls(cache)) {
    if (!e.isDirectory() || !/^\d+$/.test(e.name)) continue;
    const a = info.get(+e.name);
    if (a && a.type === 'game' && !TOOLS.test(a.name)) names[+e.name] = a.name;
  }
  for (const lib of parseLibraryFolders(folders)) {
    const dir = path.join(lib, 'steamapps');
    for (const e of ls(dir)) if (/^appmanifest_\d+\.acf$/.test(e.name)) {
      const m = parseManifest(read(path.join(dir, e.name)) || '');
      if (!m.id || TOOLS.test(m.name || '')) continue;
      const a = info.get(m.id);
      if (a && a.type && a.type !== 'game') continue;      // tools, demos, soundtracks
      installed.add(m.id); names[m.id] ||= m.name || (a && a.name);
    }
  }

  const colOf = {};
  for (const c of cols) for (const id of c.ids) colOf[id] ||= c.name;
  const games = Object.keys(names).map(Number).filter(id => names[id] && !hidden.has(id)).map(id => {
    const dir = path.join(cache, String(id)), s = stats[id] || {};
    return {
      id, name: names[id], col: colOf[id] || other,
      ...artOf(dir),
      last: s.last || 0, mins: s.mins || 0, inst: installed.has(id),
    };
  });
  const used = new Set(games.map(g => g.col));
  const colNames = cols.map(c => c.name).filter(n => used.has(n));
  if (used.has(other)) colNames.push(other);
  return { cols: colNames, games };
}

module.exports = { parseLocalConfig, readLocalConfig, parseManifest, loadLibrary };
