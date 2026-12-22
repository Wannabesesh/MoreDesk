'use strict';
// Where Steam lives on this PC and what it knows: install path, accounts, library folders,
// collections and app names. Read-only: MoreDesk never writes into Steam's files.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const ID64_BASE = 76561197960265728n;

// ---------- install path ----------
function parseSteamPathReg(out) {
  const m = String(out || '').match(/SteamPath\s+REG_SZ\s+(.+?)\s*$/im);
  return m ? m[1].trim() : null;
}

let regSz = null;
try {
  const koffi = require('koffi');
  const advapi = koffi.load('advapi32.dll');
  const fn = advapi.func('long __stdcall RegGetValueW(intptr hkey, str16 sub, str16 value, uint32 flags, void *type, _Out_ uint8 *data, _Inout_ uint32 *size)');
  const HKCU = 0x80000001, RRF_RT_REG_SZ = 0x2;
  regSz = (sub, value) => {
    const size = [2048], buf = Buffer.alloc(2048);
    if (fn(HKCU, sub, value, RRF_RT_REG_SZ, null, buf, size) !== 0) return null;
    return buf.toString('utf16le', 0, Math.max(0, size[0] - 2)) || null;
  };
} catch {}

const regQuery = () => new Promise(res =>
  execFile('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { windowsHide: true, timeout: 4000 },
    (e, out) => res(e ? null : parseSteamPathReg(out))));

async function findSteamPath({ exists = fs.existsSync, preferred = null } = {}) {
  const cands = preferred ? [preferred] : [];
  try { const p = regSz && regSz('Software\\Valve\\Steam', 'SteamPath'); if (p) cands.push(p); } catch {}
  if (cands.length === (preferred ? 1 : 0)) { const p = await regQuery(); if (p) cands.push(p); }
  cands.push('C:/Program Files (x86)/Steam', 'C:/Program Files/Steam');
  for (const c of cands) {
    const p = path.normalize(c);
    if (exists(path.join(p, 'steamapps'))) return p;
  }
  return null;
}

// ---------- text VDF helpers ----------
function blockBody(text, from) {
  let depth = 1;
  for (let i = from; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return text.slice(from, i);
  }
  return text.slice(from);
}
const field = (body, k) => (body.match(new RegExp(`"${k}"\\s+"([^"]*)"`, 'i')) || [])[1];

// Steam service packages that show up in appmanifest like games
const TOOLS = /Redistributables|^Proton\b|Steam Linux Runtime|^SteamVR/;

// ---------- accounts ----------
const toAccountId = id64 => String(BigInt(id64) - ID64_BASE);

function parseLoginUsers(text) {
  const t = String(text || ''), users = [];
  for (const m of t.matchAll(/"(7656\d{13})"\s*\{/g)) {
    const b = blockBody(t, m.index + m[0].length);
    users.push({
      id64: m[1], accountId: toAccountId(m[1]),
      name: field(b, 'AccountName') || '', persona: field(b, 'PersonaName') || '',
      mostRecent: field(b, 'MostRecent') === '1', ts: +(field(b, 'Timestamp') || 0),
    });
  }
  users.sort((a, b) => (b.mostRecent - a.mostRecent) || (b.ts - a.ts));
  return users.map(({ ts, ...u }) => u);
}

// ---------- library folders ----------
const parseLibraryFolders = text =>
  [...String(text || '').matchAll(/"path"\s+"([^"]+)"/g)].map(m => m[1].replace(/\\\\/g, '\\'));

// ---------- collections (Steam keeps them in the cloud-storage JSON) ----------
function parseCloudCollections(text) {
  const out = { hidden: new Set(), cols: [] };
  let arr; try { arr = JSON.parse(text); } catch { return out; }
  if (!Array.isArray(arr)) return out;
  const favs = [], rest = [];
  for (const e of arr) {
    const [key, v] = Array.isArray(e) ? e : [];
    if (typeof key !== 'string' || !key.startsWith('user-collections.') || !v || v.is_deleted || !v.value) continue;
    let c; try { c = JSON.parse(v.value); } catch { continue; }
    const ids = (Array.isArray(c.added) ? c.added : []).map(Number).filter(Number.isInteger);
    if (c.id === 'hidden') { ids.forEach(i => out.hidden.add(i)); continue; }
    if (!ids.length || !c.name) continue;              // dynamic (filter-based) collections have no static list
    if (c.id === 'favorite') favs.push({ name: c.name, ids, favorite: true });
    else rest.push({ name: c.name, ids });
  }
  rest.sort((a, b) => a.name.localeCompare(b.name));
  out.cols = [...favs, ...rest];
  return out;
}

// ---------- appinfo (binary): name and type of every app Steam knows about ----------
// One appcache/appinfo.vdf, or since December 2026 256 shards in appcache/appinfo/. The same KV body in both.
const SHARD_MAGIC = 0x0756442a;
function parseAppInfo(buf) {
  const apps = new Map();
  try {
    const magic = buf.readUInt32LE(0), ver = magic & 0xff, shard = magic === SHARD_MAGIC;
    if ((buf.readUInt32LE(0) >>> 8) !== 0x075644) return apps;
    let pos = 8, strings = null;
    if (shard) {
      const at = 44 + buf.readUInt32LE(20);
      strings = buf.toString('utf8', at, at + buf.readUInt32LE(28)).split('\0');
    } else if (ver >= 0x29) {
      const off = Number(buf.readBigInt64LE(pos)); pos += 8;
      const cnt = buf.readUInt32LE(off); strings = [];
      for (let i = 0, p = off + 4; i < cnt; i++) { const e = buf.indexOf(0, p); strings.push(buf.toString('utf8', p, e)); p = e + 1; }
    }
    const cstr = p => { const e = buf.indexOf(0, p); return [buf.toString('utf8', p, e), e + 1]; };
    const key = p => strings ? [strings[buf.readUInt32LE(p)], p + 4] : cstr(p);
    // reads a KV object; only keeps what we need (appinfo → common → name/type)
    const kv = p => {
      const d = {};
      for (;;) {
        const t = buf[p++];                                 // past the end: undefined, throws below
        if (t === 8) return [d, p];
        let k; [k, p] = key(p);
        let v;
        if (t === 0) [v, p] = kv(p);
        else if (t === 1) [v, p] = cstr(p);
        else if (t === 2 || t === 3) { v = t === 2 ? buf.readInt32LE(p) : buf.readFloatLE(p); p += 4; }
        else if (t === 7 || t === 10) { p += 8; continue; }
        else throw new Error(`type ${t}`);
        d[k] = v;
      }
    };
    const add = (id, p) => {
      try {
        const [d] = kv(p), c = (d.appinfo || d).common || {};
        if (c.name) apps.set(id, { name: String(c.name), type: String(c.type || '').toLowerCase() });
      } catch {}
    };
    if (shard) {                                             // 44-byte header, 80-byte index records, strings, data
      const data = 44 + buf.readUInt32LE(20) + buf.readUInt32LE(28);
      for (let i = 0, n = buf.readUInt32LE(16); i < n; i++) add(buf.readUInt32LE(44 + i * 80), data + buf.readUInt32LE(48 + i * 80) + 20);
      return apps;
    }
    const hdr = 4 + 4 + 8 + 20 + 4 + (ver >= 0x28 ? 20 : 0);
    for (;;) {
      const id = buf.readUInt32LE(pos);
      if (id === 0) break;
      const end = pos + 8 + buf.readUInt32LE(pos + 4);
      add(id, pos + 8 + hdr);
      pos = end;
    }
  } catch {}
  return apps;
}

// ---------- everything at once ----------
async function detectSteam(opts = {}) {
  const root = await findSteamPath({ preferred: opts.steamPath });
  if (!root) return null;
  const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
  const users = parseLoginUsers(read(path.join(root, 'config', 'loginusers.vdf')))
    .filter(u => fs.existsSync(path.join(root, 'userdata', u.accountId)));
  const libraries = parseLibraryFolders(read(path.join(root, 'steamapps', 'libraryfolders.vdf')));
  if (!libraries.length) libraries.push(root);
  return { path: root, users, libraries };
}

module.exports = {
  parseSteamPathReg, findSteamPath, parseLoginUsers, toAccountId, parseLibraryFolders,
  parseCloudCollections, parseAppInfo, detectSteam, blockBody, field, TOOLS,
};
