'use strict';
// How many players have each achievement: Steam's public statistics. No key and no account, only the game's id is sent.
// Answers are kept for a week; without network the scene simply shows no percentages.
const WEEK = 7 * 24 * 3600e3;
const RETRY = 10 * 60e3;         // after a failure
const KEEP = 50;                 // games kept in the file

const URL_OF = app => `https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=${app}`;
async function defaultFetchJson(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

// { "achievement key": percent }; null = nothing usable (a new game reports zeros until Steam has counted it)
function parsePercentages(json) {
  const list = json?.achievementpercentages?.achievements;
  if (!Array.isArray(list)) return null;
  const pairs = list.map(a => [String(a?.name).toLowerCase(), Number(a?.percent)]).filter(([, p]) => p >= 0 && p <= 100);
  return pairs.some(([, p]) => p > 0) ? Object.fromEntries(pairs) : null;
}

// store: { load(), save(all) }; onReady(): fresh percentages arrived
function createRarity({ store, onReady, fetchJson = defaultFetchJson, now = Date.now }) {
  const all = store.load(), busy = new Set(), failedAt = new Map();      // all: { [app]: { at, pct } }
  async function load(app) {
    busy.add(app);
    try {
      const pct = parsePercentages(await fetchJson(URL_OF(app)));
      if (!pct) throw new Error('no percentages');
      all[app] = { at: now(), pct };
      for (const old of Object.keys(all).sort((a, b) => all[b].at - all[a].at).slice(KEEP)) delete all[old];
      store.save(all);
      onReady();
    } catch { failedAt.set(app, now()); } finally { busy.delete(app); }
  }
  // what is known right now (a lookup by achievement key); starts loading when it is missing or old
  return app => {
    const hit = all[app], t = now();
    if (!(hit && t - hit.at < WEEK) && !busy.has(app) && !(t - failedAt.get(app) < RETRY)) load(app);
    return key => hit?.pct && Object.hasOwn(hit.pct, key) ? hit.pct[key] : null;
  };
}

module.exports = { parsePercentages, createRarity };
