'use strict';
// Background trailer for PLAY mode: the public Steam store API, anonymous (no account login).
// Mature games hide their trailers behind an age check; the age-check cookie is sent only when the user
// turned on "Show trailers of 18+ games" in settings. Some publishers hide trailers per region, so we retry with cc=us.
const { UA } = require('./sources');
const AGE = 'birthtime=470682001; lastagecheckage=1-0-1985; wants_mature_content=1';
const https = u => typeof u === 'string' && u.startsWith('https://');

// maxHeight below 1080: a plain file trailer takes its 480p version (Steam has no 720p file); HLS is capped by the player
function pickTrailer(movies, maxHeight = 1080) {
  if (!Array.isArray(movies) || !movies.length) return null;
  const order = [...movies.filter(m => m.highlight), ...movies.filter(m => !m.highlight)];
  for (const m of order) {
    if (https(m.hls_h264)) return { url: m.hls_h264, kind: 'hls' };
    const f = maxHeight < 1080 ? m.mp4?.['480'] || m.webm?.['480'] || m.mp4?.max || m.webm?.max
      : m.mp4?.max || m.webm?.max || m.mp4?.['480'];
    if (https(f)) return { url: f, kind: 'file' };
  }
  return null;
}

async function defaultFetchJson(url, { adult } = {}) {
  const headers = { 'User-Agent': UA };
  if (adult) headers.Cookie = AGE;
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.json();
}

// quality: max height in pixels, 0 = background video off
async function getTrailer(id, { fetchJson = defaultFetchJson, cache = new Map(), adult = false, cc = '', quality = 1080 } = {}) {
  id = Number(id);
  if (!Number.isInteger(id) || id <= 0 || !quality) return null;
  const key = `${id}:${adult ? 1 : 0}:${quality}`;
  if (cache.has(key)) return cache.get(key);
  const api = c => fetchJson(`https://store.steampowered.com/api/appdetails?appids=${id}${c ? `&cc=${c}` : ''}`, { adult })
    .then(j => pickTrailer(j?.[id]?.data?.movies, quality));
  const p = api(cc).then(t => t || (cc === 'us' ? null : api('us')))
    .catch(() => { cache.delete(key); return null; });   // network errors are not cached forever
  cache.set(key, p);
  return p;
}

module.exports = { pickTrailer, getTrailer };
