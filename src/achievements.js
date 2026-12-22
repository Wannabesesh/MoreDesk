'use strict';
// Achievements from Steam's local cache (appcache/stats, binary KeyValues). READ-ONLY, no API key, no network.
//   UserGameStatsSchema_<app>.bin          names, descriptions, icons
//   UserGameStats_<account>_<app>.bin      unlocked bits and times
const fs = require('fs');
const path = require('path');

function parseBinaryKV(b) {
  let p = 0;
  const str = () => { const e = b.indexOf(0, p); if (e < 0) throw new Error('cut'); const s = b.toString('utf8', p, e); p = e + 1; return s; };
  const obj = (top = false) => {
    const o = {};
    while (p < b.length) {
      const t = b[p++];
      if (t === 8) return o;
      const k = str();
      if (t === 0) o[k] = obj();
      else if (t === 1) o[k] = str();
      else if (t === 2) { o[k] = b.readInt32LE(p); p += 4; }
      else if (t === 3) { o[k] = b.readFloatLE(p); p += 4; }
      else if (t === 7 || t === 10) { o[k] = b.readBigUInt64LE(p).toString(); p += 8; }
      else throw new Error(`type ${t}`);
    }
    if (!top) throw new Error('cut');
    return o;
  };
  return obj(true);
}

// new games have their icons only here, not under the older steamcommunity/public/images
const ICON = (app, f) => /^[\w-]+\.(jpg|png)$/i.test(f || '') ? `https://shared.steamstatic.com/community_assets/images/apps/${app}/${f}` : null;

// every achievement of the game: [{ key, name, desc, icon, at }]; key = Steam's internal name, at = unlock time in ms, 0 = locked
function listAchievements(schemaBuf, statsBuf, app, lang = 'english') {
  const root = b => Object.values(parseBinaryKV(b))[0] || {};
  const schema = root(schemaBuf).stats || {}, user = statsBuf ? root(statsBuf) : {};
  const text = v => typeof v === 'string' ? v : String((v && (v[lang] || v.english)) || '');
  const out = [];
  for (const [sid, s] of Object.entries(schema)) {
    if (!s || typeof s.bits !== 'object') continue;
    const u = user[sid] || {};
    for (const [bit, a] of Object.entries(s.bits)) {
      const on = ((u.data || 0) >>> +bit) & 1, d = (a && a.display) || {};
      out.push({ key: String(a?.name ?? '').toLowerCase(), name: text(d.name), desc: text(d.desc), icon: ICON(app, d.icon), at: on ? (u.AchievementTimes?.[bit] || 1) * 1000 : 0 });
    }
  }
  return out;
}

// what one play session brought: { total, before, events (oldest first) }; null = the game has no achievements here
function createReader({ read = f => fs.readFileSync(f), stat = f => fs.statSync(f).mtimeMs } = {}) {
  let memo = { key: null, list: null };
  const mt = f => { try { return stat(f); } catch { return 0; } };
  return ({ steam, user, app, since, lang }) => {
    const dir = path.join(steam, 'appcache', 'stats');
    const a = path.join(dir, `UserGameStatsSchema_${app}.bin`), b = path.join(dir, `UserGameStats_${user}_${app}.bin`);
    const key = [a, mt(a), b, mt(b), lang].join('|');
    if (memo.key !== key) {
      try { memo = { key, list: listAchievements(read(a), mt(b) ? read(b) : null, app, lang) }; }
      catch { if (!memo.key || !memo.key.startsWith(a + '|')) memo = { key: null, list: null }; }   // caught mid-write: keep the last good list, retry
    }
    if (!memo.list || !memo.list.length) return null;
    const got = memo.list.filter(x => x.at), from = since - 60e3;
    return { total: memo.list.length, before: got.filter(x => x.at < from).length, events: got.filter(x => x.at >= from).sort((x, y) => x.at - y.at) };
  };
}

module.exports = { listAchievements, createReader };
