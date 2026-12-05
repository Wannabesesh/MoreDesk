'use strict';
// Live Steam state for PLAY: which game is running and what is downloading. READ-ONLY (registry + appmanifest).
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { parseLibraryFolders, TOOLS } = require('./steamenv');

const STEAM = 'C:/Program Files (x86)/Steam';

function parseRunningAppId(out) {
  const m = String(out || '').match(/RunningAppID\s+REG_DWORD\s+0x([0-9a-f]+)/i);
  return m ? parseInt(m[1], 16) : 0;
}

const num = (t, k) => { const m = t.match(new RegExp(`"${k}"\\s+"(\\d+)"`)); return m ? +m[1] : null; };

function parseProgress(text) {
  const t = String(text || '');
  const id = num(t, 'appid'), flags = num(t, 'StateFlags');
  if (!id || flags == null) return null;                            // broken or half-written file
  // bitmask: 4 installed, 256/1024 update running/started, 512 paused
  const installed = !!(flags & 4), active = !!(flags & (256 | 1024)), paused = !!(flags & 512);
  if (installed && !active && !paused) return null;                  // playable; "update required" (6) is not a download
  const name = (t.match(/"name"\s+"([^"]*)"/) || [])[1] || String(id);
  const td = num(t, 'BytesToDownload') || 0, d = num(t, 'BytesDownloaded') || 0;
  const ts = num(t, 'BytesToStage') || 0, s = num(t, 'BytesStaged') || 0;
  if (paused) return { id, name, flags, pct: td > 0 ? Math.floor(d / td * 100) : 0, phase: 'paused' };
  if (td > 0 && d < td) return { id, name, flags, pct: Math.floor(d / td * 100), phase: 'download' };
  if (ts > 0 && s < ts) return { id, name, flags, pct: Math.floor(s / ts * 100), phase: 'stage' };
  return { id, name, flags, pct: 0, phase: 'queued' };              // waiting in the queue / verifying files
}

// RunningAppID: read directly with RegGetValueW (koffi) instead of spawning reg.exe every 5 s; reg.exe is the fallback
let regGet = null;
try {
  const koffi = require('koffi');
  const advapi = koffi.load('advapi32.dll');
  const fn = advapi.func('long __stdcall RegGetValueW(intptr hkey, str16 sub, str16 value, uint32 flags, void *type, _Out_ uint32 *data, _Inout_ uint32 *size)');
  const HKCU = 0x80000001, RRF_RT_REG_DWORD = 0x10;
  regGet = () => { const d = [0], sz = [4]; const r = fn(HKCU, 'Software\\Valve\\Steam', 'RunningAppID', RRF_RT_REG_DWORD, null, d, sz); return r === 0 ? d[0] : 0; };
} catch {}
const regQuery = () => new Promise((res, rej) =>
  execFile('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'RunningAppID'], { windowsHide: true, timeout: 4000 },
    (e, out) => e ? rej(e) : res(parseRunningAppId(out))));
const readRunningAppId = async () => { if (regGet) { try { return regGet(); } catch {} } return regQuery(); };

const RESCAN = 30000;                    // with nothing downloading, rescan manifests at most every 30 s
const defaultCache = {};
async function scanDownloads(steam, fsp) {
  const downloads = [];
  let folders = '';
  try { folders = await fsp.readFile(path.join(steam, 'steamapps', 'libraryfolders.vdf'), 'utf8'); } catch {}
  for (const lib of parseLibraryFolders(folders)) {
    const dir = path.join(lib, 'steamapps');
    let names = [];
    try { names = (await fsp.readdir(dir)).filter(n => /^appmanifest_\d+\.acf$/.test(n)); } catch {}
    for (const n of names) {
      let p = null;
      try { p = parseProgress(await fsp.readFile(path.join(dir, n), 'utf8')); } catch {}
      if (p && !TOOLS.test(p.name)) downloads.push(p);
    }
  }
  return downloads;
}

async function readState({ steam = STEAM, running = readRunningAppId, fsp = fs.promises, now = Date.now(), cache = defaultCache } = {}) {
  let run = null;
  try { const id = await running(); if (id) run = { id }; } catch {}
  let downloads = cache.downloads;
  if (!downloads || downloads.length || now - (cache.at || 0) >= RESCAN) {
    downloads = await scanDownloads(steam, fsp);
    cache.downloads = downloads; cache.at = now;
  }
  return { running: run, downloads };
}

module.exports = { parseRunningAppId, parseProgress, readState, readRunningAppId };
