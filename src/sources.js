'use strict';
const fs = require('fs');
const { feedEnabled, formatPrice, tidyPrice, parseReleaseDate, searchLang } = require('./region');
const { safeImage } = require('./urls');

// Region, language and the user's choices; main.js calls configure() on start and whenever settings change.
const ctx = { cc: 'us', l: 'english', lang: 'en', sources: {}, localconfig: null };
exports.configure = c => Object.assign(ctx, c);
const enabledFeeds = feeds => feeds.filter(f => feedEnabled(ctx.sources, f, ctx.lang));

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) MoreDesk/1.0';
exports.UA = UA;
async function get(url, type = 'text', timeout = 15000) {
  const al = ctx.lang === 'ru' ? 'ru,en;q=0.8' : 'en,ru;q=0.5';
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': al }, signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return type === 'json' ? r.json() : r.text();
}

// ---------------- News (RSS) ----------------
const FEEDS = [
  { id: 'stopgame', name: 'StopGame', lang: 'ru', url: 'https://rss.stopgame.ru/rss_news.xml' },
  { id: 'igromania', name: 'Игромания', lang: 'ru', url: 'https://www.igromania.ru/rss/news.xml' },
  { id: 'playground', name: 'PlayGround', lang: 'ru', url: 'https://www.playground.ru/rss/news.xml' },
  { id: 'ign', name: 'IGN', lang: 'en', url: 'https://feeds.ign.com/ign/games-all' },
  { id: 'pcgamer', name: 'PC Gamer', lang: 'en', url: 'https://www.pcgamer.com/rss/' },
  { id: 'eurogamer', name: 'Eurogamer', lang: 'en', url: 'https://www.eurogamer.net/feed' },
  { id: 'rps', name: 'Rock Paper Shotgun', lang: 'en', url: 'https://www.rockpapershotgun.com/feed' },
  { id: 'gamespot', name: 'GameSpot', lang: 'en', url: 'https://www.gamespot.com/feeds/news/' },
];

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”' };
function decode(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (ENT[e.toLowerCase()] ?? m));
}
const unCdata = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
const stripTags = s => decode(unCdata(s).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
function tag(item, name) {
  const m = item.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? m[1] : '';
}
function image(item) {
  const pats = [
    /<media:content[^>]+url="([^"]+)"[^>]*(?:medium="image"|type="image)/i,
    /<enclosure[^>]+url="([^"]+)"[^>]*type="image/i,
    /<enclosure[^>]+type="image[^"]*"[^>]+url="([^"]+)"/i,
    /<enclosure[^>]+url="([^"]+\.(?:jpe?g|png|webp)[^"]*)"/i,
    /<media:thumbnail[^>]+url="([^"]+)"/i,
    /<media:content[^>]+url="([^"]+\.(?:jpe?g|png|webp)[^"]*)"/i,
  ];
  for (const p of pats) { const m = item.match(p); if (m) return safeImage(decode(m[1])); }
  const html = unCdata(item);
  const m = html.match(/<img[^>]+src=["']([^"']+)["']/i) || decode(html).match(/<img[^>]+src=["']([^"']+)["']/i);
  return m ? safeImage(decode(m[1])) : null;
}

async function feed(f) {
  const xml = await get(f.url);
  const atom = !/<item[\s>]/i.test(xml);
  const items = (atom ? xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) : xml.match(/<item[\s>][\s\S]*?<\/item>/gi)) || [];
  return items.slice(0, 30).map(it => {
    const title = stripTags(tag(it, 'title'));
    let link = atom
      ? decode(it.match(/<link[^>]+rel="alternate"[^>]*href="([^"]+)"/i)?.[1] || it.match(/<link[^>]+href="([^"]+)"/i)?.[1] || '')
      : stripTags(tag(it, 'link')) || (it.match(/<guid[^>]*>([^<]+)<\/guid>/i)?.[1] ?? '');
    link = link.replace(/[?#&]utm_[^#]*$/, '').replace(/#utm_source.*$/, '');
    const date = Date.parse(stripTags(tag(it, 'pubDate')) || stripTags(tag(it, 'published')) || stripTags(tag(it, 'updated')) || stripTags(tag(it, 'dc:date'))) || Date.now();
    const desc = stripTags(tag(it, 'description') || tag(it, 'summary') || tag(it, 'content'))
      .replace(/\s*Читать далее\s*$/, '').replace(/\s*(…|\.\.\.)?\s*\[…\]\s*$/, '…').slice(0, 260);
    return { title, link, date, desc, img: image(it), src: f.id, srcName: f.name, lang: f.lang };
  }).filter(n => n.title && /^https?:/.test(n.link));
}

// Merge several feeds (plus optional extra loaders returning items in the same shape) into one sorted list
async function collect(feeds, extras = []) {
  feeds = enabledFeeds(feeds); extras = enabledFeeds(extras);
  if (!feeds.length && !extras.length) return { items: [] };
  const res = await Promise.allSettled([...feeds.map(feed), ...extras.map(e => e.load())]);
  const items = res.flatMap(r => r.status === 'fulfilled' ? r.value : []);
  if (!items.length) throw new Error('err.news');
  const seen = new Set();
  return {
    items: items.sort((a, b) => b.date - a.date).filter(n => !seen.has(n.link) && seen.add(n.link)),
  };
}

exports.FEEDS = FEEDS;
exports.news = () => collect(FEEDS);
Object.assign(exports, { get, decode, stripTags, collect });

// ---------------- Steam store ----------------
function parseSearch(html) {
  const rows = html.split(/<a href="/).slice(1);
  return rows.map(r => {
    const url = r.slice(0, r.indexOf('"')).replace(/\?snr=.*$/, '');
    const id = r.match(/data-ds-appid="(\d+)"/)?.[1];
    const name = decode(r.match(/<span class="title">([^<]+)<\/span>/)?.[1] || '');
    const released = decode((r.match(/search_released[^>]*>([\s\S]*?)<\/div>/)?.[1] || '').trim());
    const img = r.match(/<img src="([^"]+)"/)?.[1];
    const discount = r.match(/data-discount="(\d+)"/)?.[1];
    const price = decode((r.match(/discount_final_price">([^<]+)</)?.[1] || '').trim());
    const old = decode((r.match(/discount_original_price">([^<]+)</)?.[1] || '').trim());
    return id && name ? { id: +id, name, url, released, img: safeImage(img), discount: discount ? +discount : 0, price: tidyPrice(price), old: tidyPrice(old) } : null;
  }).filter(Boolean);
}
const steamSearch = async q => parseSearch((await get(`https://store.steampowered.com/search/results/?${q}&infinite=1&l=${searchLang(ctx.l)}&cc=${ctx.cc}&ndl=1`, 'json')).results_html || '');


exports.releases = async () => {
  const [wish, top, pop] = await Promise.all([
    steamSearch('filter=popularwishlist&count=40'),
    steamSearch('filter=topsellers&count=100&category1=998'),
    steamSearch('filter=popularnew&count=100&category1=998'),
  ]);
  const ids = new Set();
  const fresh = [...top, ...pop].filter(g => !ids.has(g.id) && ids.add(g.id));
  const now = Date.now();
  const upcoming = wish.map((g, i) => ({ ...g, rank: i + 1, ts: parseReleaseDate(g.released) }));
  const recent = fresh.map(g => ({ ...g, ts: parseReleaseDate(g.released) }))
    .filter(g => g.ts && g.ts <= now && now - g.ts < 60 * 864e5).slice(0, 20);
  return { upcoming, recent };
};

exports.store = async () => {
  const [f, deals] = await Promise.all([
    get(`https://store.steampowered.com/api/featuredcategories?cc=${ctx.cc}&l=${ctx.l}`, 'json'),
    steamSearch('specials=1&filter=topsellers&count=75&category1=998'),
  ]);
  const price = (g, v) => formatPrice(v, g.currency, ctx.lang);
  const seen = new Set();
  const top = (f.top_sellers?.items || [])
    .filter(g => !seen.has(g.id) && seen.add(g.id) && !/прайм-статус|prime status/i.test(g.name))
    .map(g => ({ id: g.id, name: g.name, img: safeImage(g.small_capsule_image || g.large_capsule_image), url: `https://store.steampowered.com/app/${g.id}/`,
      discount: g.discount_percent || 0, price: price(g, g.final_price), old: g.discount_percent ? price(g, g.original_price) : '' }))
    .slice(0, 15);
  const specials = deals.filter(g => g.discount > 0).map((g, i) => ({ ...g, pop: i, price: tidyPrice(g.price), old: tidyPrice(g.old) })).slice(0, 60);
  return { top, specials };
};

// ---------------- My recently played Steam games ----------------
const steamUserConfig = () => ctx.localconfig && fs.existsSync(ctx.localconfig) ? ctx.localconfig : null;

exports.mygames = async () => {
  const f = steamUserConfig();
  if (!f) return { games: [], news: [] };
  const played = Object.entries(require('./steamlib').readLocalConfig(f))
    .map(([id, s]) => ({ id: +id, last: s.last * 1000 })).filter(g => g.last > 0)
    .sort((a, b) => b.last - a.last).slice(0, 10);
  if (!played.length) return { games: [], news: [] };
  const q = played.map((g, i) => `appids[${i}]=${g.id}`).join('&');
  const info = await get(`https://api.steampowered.com/ICommunityService/GetApps/v1/?${q}&language=${ctx.l}`, 'json').catch(() => null);
  const meta = Object.fromEntries((info?.response?.apps || []).map(a => [a.appid, a]));
  const games = played.filter(g => meta[g.id]).map(g => ({
    ...g, name: meta[g.id].name,
    icon: meta[g.id].icon ? `https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/${g.id}/${meta[g.id].icon}.jpg` : null,
  }));
  const news = (await Promise.allSettled(games.map(async g => {
    const j = await get(`https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=${g.id}&count=4&maxlength=220&feeds=steam_community_announcements`, 'json');
    return (j.appnews?.newsitems || []).slice(0, 2).map(n => ({
      game: g.name, gameId: g.id, icon: g.icon, title: n.title, url: n.url, date: n.date * 1000,
      desc: stripTags(n.contents || '').replace(/\{STEAM_CLAN_IMAGE\}\S*/g, '').replace(/\[[^\]]+\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200),
      patch: (n.tags || []).includes('patchnotes') || /patch|update|hotfix|обновлен|патч/i.test(n.title),
    }));
  }))).flatMap(r => r.status === 'fulfilled' ? r.value : []);
  news.sort((a, b) => b.date - a.date);
  return { games, news: news.slice(0, 20) };
};
