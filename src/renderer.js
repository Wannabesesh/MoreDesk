'use strict';
const $ = id => document.getElementById(id);
const { t } = window.I18N;
// replaceChildren() would print null/false as text; drop them (conditional children are used throughout)
const nativeReplace = Element.prototype.replaceChildren;
Element.prototype.replaceChildren = function (...kids) { return nativeReplace.apply(this, kids.flat().filter(k => k != null && k !== false)); };

const state = { cache: {}, prefs: {}, heroIdx: 0, collapsed: false, settings: null };
const seen = new Set(JSON.parse(localStorage.getItem('seen') || '[]'));
const DAY = 864e5;
const HERO_MS = 12000;
const locale = window.I18N.locale;

// ---------- modes: GAME / DEV / PLAY ----------
// Game prefs live at the top level of state.prefs, Dev prefs in state.prefs.dev.
const isDev = () => state.prefs.mode === 'dev';
const P = () => isDev() ? (state.prefs.dev ||= { lang: 'all', repos: 'trending', soft: 'ideas' }) : state.prefs;
const newsKey = () => isDev() ? 'devnews' : 'news';
const MODES = {
  game: {
    c3: { title: 'game.releases', group: 'rel', tabs: [['upcoming', 'game.upcoming'], ['recent', 'game.recent']], keys: ['releases'], render: () => renderReleases() },
    c4: { title: 'game.steam', group: 'steam', tabs: [['deals', 'game.deals'], ['top', 'game.top'], ['mine', 'game.mine']], keys: ['store', 'mygames'], render: () => renderSteam() },
  },
  dev: {
    c3: { title: 'dev.repos', group: 'repos', tabs: [['trending', 'Trending'], ['fresh', 'dev.fresh'], ['hf', 'dev.hf']], keys: ['repos'], render: () => renderRepos() },
    c4: { title: 'dev.soft', group: 'soft', tabs: [['ideas', 'dev.ideas'], ['show', 'Show HN'], ['rel', 'dev.releases']], keys: ['showhn', 'devreleases'], render: () => renderSoft() },
  },
};
const M = () => MODES[isDev() ? 'dev' : 'game'];
const kfmt = n => n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.0', '')}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1).replace('.0', '')}k` : String(n ?? 0);
const enabledModes = () => ['game', 'dev', 'play'].filter(m => state.settings?.modes?.[m] !== false);

// ---------- helpers ----------
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'bg') { if (!/^https:\/\//i.test(String(v))) continue;   // remote art only; main filters too
      const u = String(v).replace(/["\\\n]/g, ''); el.style.backgroundImage = `url("${u}")`; const i = new Image(); i.onerror = () => { el.style.backgroundImage = 'none'; }; i.src = u; }
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return el;
}
window.h = h;
const hhmm = d => new Date(d).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
const dayStart = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };
function dayLabel(d) {
  const diff = Math.round((dayStart(Date.now()) - dayStart(d)) / DAY);
  if (diff === 0) return t('time.Today');
  if (diff === 1) return t('time.Yesterday');
  return new Date(d).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
}
function ago(d) {
  const s = (Date.now() - d) / 1000;
  if (s < 90) return t('time.justNow');
  if (s < 3600) return t('time.minAgo', { n: Math.round(s / 60) });
  if (s < 86400) return t('time.hoursAgo', { n: Math.round(s / 3600) });
  const n = Math.floor(s / 86400);
  return n === 1 ? t('time.yesterday') : t('time.daysAgo', { n });
}
window.ago = ago;
const MON = () => t('months').split(',');
function untilText(d) {
  const n = Math.ceil((d - Date.now()) / DAY);
  if (n <= 0) return t('time.today');
  if (n === 1) return t('time.tomorrow');
  return t('time.inDays', { n });
}
function markSeen(key) { seen.add(key); localStorage.setItem('seen', JSON.stringify([...seen].slice(-1000))); }
// Steam items open in the desktop client instead of the browser
const steamStore = g => g.id ? `steam://store/${g.id}` : g.url;
const open = (url, key) => { if (key) markSeen(key); window.desk.open(url); };
const skel = (el, n = 6) => el.replaceChildren(...Array.from({ length: n }, () => h('div', { class: 'skel' })));
function savePrefs() { window.desk.prefs({ prefs: state.prefs }); }

// static texts in index.html: data-i18n (text), data-i18n-title (tooltip)
function applyStatic() {
  document.documentElement.lang = window.I18N.lang();
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); });
}

// ---------- clock ----------
function tickClock() {
  const d = new Date();
  $('time').textContent = hhmm(d);
  $('date').textContent = d.toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '');
}
setInterval(tickClock, 5000);

// ---------- news ----------
function newsItems() {
  const n = state.cache[newsKey()]?.data;
  if (!n) return [];
  const { lang = 'all' } = P();
  return n.items.filter(i => lang === 'all' || i.lang === lang);
}
// language tabs only make sense when the feeds speak more than one language
function syncLangTabs() {
  const langs = new Set((state.cache[newsKey()]?.data?.items || []).map(i => i.lang).filter(l => l !== 'any'));
  $('newsLangTabs').hidden = langs.size < 2;
  if (langs.size < 2 && P().lang !== 'all') P().lang = 'all';
}

function renderNews() {
  const list = $('newsList');
  syncLangTabs();
  if (!state.cache[newsKey()]) return skel(list);
  const items = newsItems().slice(0, 150);
  $('newsCount').textContent = items.length ? `· ${items.length}` : '';
  if (!items.length) { list.replaceChildren(h('div', { class: 'empty' }, t('game.noNews'))); return renderHero(); }
  const rows = [];
  let lastDay = null;
  for (const i of items) {
    const d = dayStart(i.date);
    if (d !== lastDay) { if (lastDay !== null || d !== dayStart(Date.now())) rows.push(h('div', { class: 'daysep' }, dayLabel(i.date))); lastDay = d; }
    rows.push(h('div', {
      class: 'news-row' + (seen.has(i.link) ? ' seen' : '') + (Date.now() - i.date < 3600e3 ? ' fresh' : ''),
      title: i.desc || i.title,
      onclick: e => { open(i.link, i.link); e.currentTarget.classList.add('seen'); },
      onmouseenter: () => previewHero(i),
    },
      h('div', { class: 'tm' }, hhmm(i.date)),
      h('div', {}, h('div', { class: 't' }, i.title), h('div', { class: 's' }, i.srcName, i.points ? `  ·  ▲ ${i.points}` : ''))));
  }
  list.replaceChildren(...rows);
  renderHero(); renderTicker();
}
$('newsList').addEventListener('mouseleave', () => { if (state.previewing) { state.previewing = false; renderHero(); } });

// ---------- hero carousel ----------
function heroPool() {
  const items = newsItems().filter(i => i.img);
  const mine = items.filter(i => i.lang === window.I18N.lang());
  return (P().lang === 'all' && mine.length >= 3 ? mine : items).slice(0, 6);
}
function heroDom(i, pool, idx) {
  const box = $('hero');
  box.classList.toggle('preview', !pool);
  box.classList.remove('paused');
  box.replaceChildren(
    h('div', { class: 'img', bg: i.img }),
    pool ? h('div', { class: 'bars' }, pool.map((_, k) => h('i', {
      class: k < idx ? 'done' : k === idx ? 'on' : '', style: `--dur:${HERO_MS}ms`,
      onanimationend: () => { if (!state.previewing && !state.collapsed) { state.heroIdx++; renderHero(true); } },
    }))) : null,
    h('div', { class: 'txt' },
      h('div', { class: 'kicker' }, h('span', { class: 'tag' }, i.srcName), h('span', {}, ago(i.date))),
      h('h1', {}, i.title),
      i.desc ? h('p', {}, i.desc) : null));
  box.onclick = () => open(i.link, i.link);
}
function renderHero(animate) {
  const pool = heroPool(), box = $('hero');
  if (!pool.length) { box.replaceChildren(h('div', { class: 'skel', style: 'height:100%;margin:0' })); return; }
  const idx = state.heroIdx % pool.length;
  if (animate) { box.querySelectorAll('.img,.txt').forEach(e => e.classList.add('fade')); setTimeout(() => heroDom(pool[idx], pool, idx), 420); }
  else heroDom(pool[idx], pool, idx);
}
function previewHero(i) {
  if (!i.img) return;
  state.previewing = true;
  heroDom(i, null, 0);
}
$('hero').addEventListener('mouseenter', () => $('hero').classList.add('paused'));
$('hero').addEventListener('mouseleave', () => $('hero').classList.remove('paused'));

function renderTicker() {
  const items = newsItems().slice(0, 12);
  if (!items.length) return;
  const track = $('tickerTrack');
  const mk = () => items.map(i => h('a', { onclick: () => open(i.link, i.link) }, h('em', {}, i.srcName), i.title));
  track.replaceChildren(...mk(), ...mk());
  requestAnimationFrame(() => { track.style.animationDuration = `${Math.max(40, track.scrollWidth / 2 / 55)}s`; });
}

// ---------- releases ----------
function relRow(g, cal, sub) {
  return h('div', { class: 'rel-row', title: g.name, onclick: () => open(steamStore(g)) },
    cal, h('div', { class: 'cap', bg: g.img }),
    h('div', { style: 'min-width:0' }, h('div', { class: 'n' }, g.name), h('div', { class: 'sub' }, sub)));
}
const calDate = d => { const x = new Date(d); return h('div', { class: 'cal' }, h('b', {}, x.getDate()), h('span', {}, MON()[x.getMonth()])); };
// Steam's own text for undated releases: a year/quarter, "coming soon" or nothing
function whenText(s) {
  if (/^\d{4}$|квартал|quarter|^Q\d/i.test(s || '')) return t('game.releaseOn', { when: s });
  if (/скоро|coming soon/i.test(s || '')) return t('game.comingSoon');
  return t('game.tba');
}

function renderReleases() {
  const list = $('c3List'), r = state.cache.releases?.data;
  if (!r) return skel(list);
  if (state.prefs.rel === 'recent') {
    if (!r.recent.length) return list.replaceChildren(h('div', { class: 'empty' }, t('game.empty')));
    return list.replaceChildren(...r.recent.map(g => relRow(g, calDate(g.ts),
      [g.discount ? h('span', { class: 'soon' }, `−${g.discount}%  `) : null, g.price || ago(g.ts)])));
  }
  const dated = r.upcoming.filter(g => g.ts && g.ts >= dayStart(Date.now())).sort((a, b) => a.ts - b.ts);
  const rest = r.upcoming.filter(g => !dated.includes(g));
  list.replaceChildren(
    dated.length ? h('div', { class: 'daysep' }, t('game.nearestDates')) : null,
    ...dated.map(g => relRow(g, calDate(g.ts), [h('span', { class: 'soon' }, untilText(g.ts)), `  ·  ${t('game.wishRank', { n: g.rank })}`])),
    h('div', { class: 'daysep' }, t('game.wishlistTop')),
    ...rest.map(g => relRow(g, h('div', { class: 'cal rank' }, h('b', {}, g.rank), h('span', {}, '#')), whenText(g.released))));
}

// ---------- steam ----------
function renderSteam() {
  const list = $('c4List'), tab = state.prefs.steam;
  if (tab === 'mine') {
    const m = state.cache.mygames?.data;
    if (!m) return skel(list);
    if (!m.news.length) return list.replaceChildren(h('div', { class: 'empty' }, t('game.noMine')));
    return list.replaceChildren(...m.news.map(n => h('div', {
      class: 'mine-row' + (seen.has(n.url) ? ' seen' : ''), title: n.desc,
      onclick: e => { open(`steam://openurl/${n.url}`, n.url); e.currentTarget.classList.add('seen'); },
    },
      h('div', { class: 'ic', bg: n.icon }),
      h('div', { style: 'min-width:0' },
        h('div', { class: 'g' }, h('span', {}, n.game), n.patch ? h('span', { class: 'patch' }, t('game.patch')) : null, h('span', { style: 'margin-left:auto;font-weight:400' }, ago(n.date))),
        h('div', { class: 't' }, n.title)))));
  }
  const s = state.cache.store?.data;
  if (!s) return skel(list);
  if (tab === 'top') {
    return list.replaceChildren(...s.top.map((g, k) => h('div', { class: 'top-row', title: g.name, onclick: () => open(steamStore(g)) },
      h('div', { class: 'rk' }, k + 1), h('div', { class: 'cap', bg: g.img }),
      h('div', { class: 'n' }, g.name),
      h('div', { class: 'prices' }, g.discount ? h('span', { class: 'mini-pct' }, `−${g.discount}%`) : null, h('span', {}, g.price)))));
  }
  const num = p => +String(p || '').replace(/[^\d]/g, '') || 0;
  const bySale = state.prefs.dealSort !== 'pop';
  const deals = [...s.specials].sort(bySale ? (a, b) => b.discount - a.discount || num(b.old) - num(a.old) : (a, b) => (a.pop ?? 0) - (b.pop ?? 0));
  const sortBtn = (key, label) => h('button', { class: (state.prefs.dealSort || 'sale') === key ? 'on' : '',
    onclick: () => { state.prefs.dealSort = key; savePrefs(); renderSteam(); list.scrollTop = 0; } }, label);
  list.replaceChildren(h('div', { class: 'sortbar' }, h('span', {}, t('game.sort')), sortBtn('sale', t('game.sortSale')), sortBtn('pop', t('game.sortPop'))),
    h('div', { class: 'deals' }, deals.map(g => h('div', { class: 'deal', title: g.name, onclick: () => open(steamStore(g)) },
    h('div', { class: 'pic', bg: g.img }, h('span', { class: 'pct' }, `−${g.discount}%`)),
    h('div', { class: 'n' }, g.name),
    h('div', { class: 'prices' }, h('span', {}, g.price), g.old ? h('s', {}, g.old) : null)))));
}

// ---------- dev: repositories ----------
function repoRow(r, meta) {
  return h('div', { class: 'repo-row', title: r.desc || r.name, onclick: () => open(r.url) },
    h('div', { class: 'rn' }, h('span', { class: 'own' }, `${r.owner} / `), h('b', {}, r.name)),
    r.desc ? h('div', { class: 'rd' }, r.desc) : null,
    h('div', { class: 'rm' }, meta));
}
const langDot = r => r.lang ? h('span', { class: 'lng' }, h('i', { style: `background:${r.color || 'var(--ink3)'}` }), r.lang) : null;
function renderRepos() {
  const list = $('c3List'), d = state.cache.repos?.data, tab = P().repos;
  if (!d) return skel(list);
  if (tab === 'hf') {
    if (!d.hf.length) return list.replaceChildren(h('div', { class: 'empty' }, t('dev.hfDown')));
    return list.replaceChildren(...d.hf.map(m => {
      const [owner, name] = m.id.split('/');
      return h('div', { class: 'repo-row', title: m.id, onclick: () => open(m.url) },
        h('div', { class: 'rn' }, h('span', { class: 'own' }, `${owner} / `), h('b', {}, name)),
        h('div', { class: 'rm' },
          m.task ? h('span', { class: 'chip' }, m.task) : null,
          m.size ? h('span', { class: 'chip acc' }, m.size) : null,
          h('span', {}, `♥ ${kfmt(m.likes)}`), h('span', {}, `↓ ${kfmt(m.downloads)}`),
          m.created ? h('span', { class: 'dim' }, ago(m.created)) : null));
    }));
  }
  if (tab === 'fresh') {
    if (!d.fresh.length) return list.replaceChildren(h('div', { class: 'empty' }, t('dev.ghDown')));
    return list.replaceChildren(h('div', { class: 'daysep' }, t('dev.createdWeek')),
      ...d.fresh.map(r => repoRow(r, [langDot(r), h('span', { class: 'star' }, `★ ${kfmt(r.stars)}`), h('span', { class: 'dim' }, t('dev.created', { ago: ago(r.created) }))])));
  }
  const day = d.trending.filter(r => r.period !== 'week'), week = d.trending.filter(r => r.period === 'week');
  const row = r => repoRow(r, [langDot(r), h('span', {}, `★ ${kfmt(r.stars)}`),
    r.today ? h('span', { class: 'star' }, `+${kfmt(r.today)} ${r.period === 'week' ? t('dev.perWeek') : t('dev.perDay')}`) : null]);
  list.replaceChildren(
    day.length ? h('div', { class: 'daysep' }, t('dev.trendToday')) : null, ...day.map(row),
    week.length ? h('div', { class: 'daysep' }, t('dev.trendWeek')) : null, ...week.map(row));
}

// ---------- dev: software & ideas ----------
const ideasList = () => (window.IDEAS || []).map(i => ({ ...i, ...(i[window.I18N.lang()] || i.en) }));
function ideaOfDay() { return Math.floor(dayStart(Date.now()) / DAY) % Math.max(1, ideasList().length); }
function renderSoft() {
  const list = $('c4List'), tab = P().soft;
  if (tab === 'ideas') {
    const ideas = ideasList();
    if (!ideas.length) return list.replaceChildren();
    if (state.ideaIdx == null) state.ideaIdx = ideaOfDay();
    const i = ideas[state.ideaIdx % ideas.length];
    const today = state.ideaIdx % ideas.length === ideaOfDay();
    const lvl = t(`dev.lvl${i.lvl}`);
    return list.replaceChildren(
      h('div', { class: 'idea' },
        h('div', { class: 'idea-k' }, h('span', { class: 'tag' }, today ? t('dev.ideaToday') : t('dev.idea')), h('span', {}, i.tag)),
        h('h3', {}, i.t), h('p', {}, i.d),
        h('div', { class: 'idea-m' },
          h('span', { class: 'lvl', title: lvl }, [1, 2, 3].map(n => h('i', { class: n <= i.lvl ? 'on' : '' })), lvl),
          h('span', {}, `⏱ ${i.time}`)),
        h('div', { class: 'stack' }, i.stack.split(' · ').map(x => h('span', { class: 'chip' }, x))),
        h('div', { class: 'idea-actions' },
          h('button', { onclick: () => { state.ideaIdx = (state.ideaIdx + 1 + Math.floor(Math.random() * (ideas.length - 1))) % ideas.length; renderSoft(); } }, t('dev.anotherIdea')),
          !today ? h('button', { onclick: () => { state.ideaIdx = ideaOfDay(); renderSoft(); } }, t('dev.toToday')) : null)),
      h('div', { class: 'daysep' }, t('dev.allIdeas', { n: ideas.length })),
      ...ideas.map((x, k) => h('div', { class: 'idea-row' + (k === state.ideaIdx % ideas.length ? ' on' : ''), onclick: () => { state.ideaIdx = k; renderSoft(); list.scrollTop = 0; } },
        h('span', { class: 'n' }, x.t), h('span', { class: 'dim' }, x.tag))));
  }
  if (tab === 'show') {
    const d = state.cache.showhn?.data;
    if (!d) return skel(list);
    return list.replaceChildren(h('div', { class: 'daysep' }, t('dev.showBest')), ...d.map(x => h('div', { class: 'show-row' + (seen.has(x.url) ? ' seen' : ''), title: x.pitch || x.name,
      onclick: e => { open(x.url, x.url); e.currentTarget.classList.add('seen'); } },
      h('div', { class: 'pts' }, h('b', {}, x.points), h('span', {}, '▲')),
      h('div', { style: 'min-width:0' },
        h('div', { class: 'n' }, x.name), x.pitch ? h('div', { class: 'rd' }, x.pitch) : null,
        h('div', { class: 'rm' }, x.host ? h('span', {}, x.host) : null, h('span', { class: 'dim' }, ago(x.date)),
          h('a', { class: 'disc', onclick: e => { e.stopPropagation(); open(x.discuss); } }, `💬 ${x.comments ?? 0}`))))));
  }
  const d = state.cache.devreleases?.data;
  if (!d) return skel(list);
  return list.replaceChildren(h('div', { class: 'daysep' }, t('dev.toolVersions')), ...d.map(r => h('div', { class: 'rel2-row', title: r.title || r.tag, onclick: () => open(r.url) },
    h('div', { style: 'min-width:0' }, h('div', { class: 'n' }, r.name), h('div', { class: 'rd one' }, r.title && r.title !== r.tag ? r.title : r.repo)),
    h('div', { class: 'rv' }, h('span', { class: 'ver' + (Date.now() - r.date < 3 * DAY ? ' new' : '') }, r.tag), h('span', { class: 'dim' }, ago(r.date))))));
}

// ---------- window controls ----------
function setOpacity(v) { document.documentElement.style.setProperty('--a', v); }
window.setOpacity = setOpacity;
const ICON_MIN = '<svg viewBox="0 0 24 24"><path d="M6 12h12"/></svg>';
const ICON_MAX = '<svg viewBox="0 0 24 24"><path d="M7 14l5-5 5 5"/></svg>';
// "fill the screen": main does the window, the page only follows (main confirms through onFull)
const ICON_FULL = '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>';
const ICON_UNFULL = '<svg viewBox="0 0 24 24"><path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/></svg>';
function showFull(on) {
  state.full = on;
  document.body.classList.toggle('full', on);
  $('btnFull').title = on ? t('top.fullExit') : t('top.full');
  $('btnFull').innerHTML = on ? ICON_UNFULL : ICON_FULL;
}
function setCollapsed(v, send) {
  if (v && state.full) { window.desk.setFull(false); }
  state.collapsed = v;
  $('shell').classList.toggle('collapsed', v);
  $('btnCollapse').title = v ? t('top.expand') : t('top.collapse');
  $('btnCollapse').innerHTML = v ? ICON_MAX : ICON_MIN;
  if (v) SettingsUI.close();
  if (send) window.desk.collapse(v);
  if (!v) renderHero();
}
function buildColumns() {
  for (const c of ['c3', 'c4']) {
    const cfg = M()[c];
    $(`${c}Title`).textContent = t(cfg.title);
    const nav = $(`${c}Tabs`);
    nav.dataset.group = cfg.group;
    if (!P()[cfg.group]) P()[cfg.group] = cfg.tabs[0][0];
    nav.replaceChildren(...cfg.tabs.map(([id, label]) => h('button', { 'data-tab': id }, t(label))));
  }
  syncTabs();
}
function syncTabs() {
  document.querySelectorAll('.tabs').forEach(tb => {
    const cur = P()[tb.dataset.group];
    tb.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.tab === cur));
  });
}
document.querySelectorAll('.tabs').forEach(tb => tb.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  P()[tb.dataset.group] = b.dataset.tab; savePrefs(); syncTabs();
  tb.closest('.col').querySelector('.scroll').scrollTop = 0;
  if (tb.dataset.group === 'lang') { state.heroIdx = 0; renderNews(); }
  else if (tb.id === 'c3Tabs') M().c3.render();
  else M().c4.render();
}));

function renderAll() { renderNews(); M().c3.render(); M().c4.render(); renderStatus(); }
function setMode(mode, save) {
  const on = enabledModes();
  if (!on.includes(mode)) mode = on[0] || 'game';
  state.prefs.mode = mode;
  document.body.classList.toggle('dev', mode === 'dev');
  document.body.classList.toggle('play', mode === 'play');
  document.title = 'MoreDesk';
  if (mode === 'play') Play.show(); else Play.hide();
  $('modes').querySelectorAll('button').forEach(b => {
    b.hidden = !on.includes(b.dataset.mode);
    b.classList.toggle('on', b.dataset.mode === mode);
  });
  state.heroIdx = 0; state.previewing = false;
  document.querySelectorAll('.scroll').forEach(el => { el.scrollTop = 0; });
  buildColumns(); renderAll();
  if (save) savePrefs();
}
$('modes').addEventListener('click', e => {
  const b = e.target.closest('button');
  const order = enabledModes();
  const next = b ? b.dataset.mode : order[(order.indexOf(state.prefs.mode) + 1) % order.length];
  if (next && next !== state.prefs.mode) {
    $('body').classList.add('switching');
    setTimeout(() => { setMode(next, true); $('body').classList.remove('switching'); }, 160);
  }
});

$('btnCollapse').onclick = () => setCollapsed(!state.collapsed, true);
// a collapsed widget has no room for the panel: expand it first
function openSettings() { if (state.collapsed) setCollapsed(false, true); SettingsUI.open(); }
$('btnSettings').onclick = () => state.collapsed ? openSettings() : SettingsUI.toggle();
$('btnRefresh').onclick = () => { $('btnRefresh').classList.add('spin'); window.desk.refresh(true); setTimeout(() => $('btnRefresh').classList.remove('spin'), 4000); };
$('btnFit').onclick = () => window.desk.fitWidth();
$('btnFull').onclick = () => { if (state.collapsed && !state.full) setCollapsed(false, true); window.desk.setFull(!state.full); };
window.desk.onFull?.(showFull);
// Esc leaves full screen, unless something on top (settings, library, roulette) takes it first: capture runs before them
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !state.full) return;
  if (!$('settings').hidden || document.querySelector('#pLib.on, #pRoll.on')) return;
  window.desk.setFull(false);
  e.stopPropagation();                    // one Esc, one step: the scene under it stays
}, true);

// resize grip (transparent windows have no native resize border)
$('grip').addEventListener('pointerdown', e => {
  const g = e.currentTarget; g.setPointerCapture(e.pointerId);
  const sx = e.screenX, sy = e.screenY, w0 = innerWidth, h0 = innerHeight;
  let raf;
  const move = ev => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => window.desk.resize(w0 + ev.screenX - sx, h0 + ev.screenY - sy)); };
  const up = () => { g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); };
  g.addEventListener('pointermove', move); g.addEventListener('pointerup', up);
});

function renderStatus() {
  if (state.prefs.mode === 'play') {
    const at = state.cache.steamlib?.at;
    $('status').textContent = at ? t('play.libraryUpdated', { n: Play.count(), ago: ago(at) }) : t('play.reading');
    return;
  }
  const keys = [newsKey(), ...M().c3.keys, ...M().c4.keys];
  const at = keys.map(k => state.cache[k]?.at).filter(Boolean);
  $('status').textContent = at.length ? t('app.updated', { ago: ago(Math.max(...at)) }) : t('app.loading');
}

// settings changed (here or in another window): language, modes, opacity
function applySettings(pub, first) {
  const s = pub.settings, prevLang = window.I18N.lang(), prevModes = JSON.stringify(state.settings?.modes), prevTrailers = state.settings?.trailers;
  state.settings = s;
  window.I18N.setLang(s.lang);
  setOpacity(s.opacity);
  Scene.background = s.background || []; Play.setBackground(Scene.background);
  if (first) return;
  if (prevLang !== s.lang) { applyStatic(); tickClock(); setCollapsed(state.collapsed, false); showFull(!!state.full); setMode(state.prefs.mode, false); Play.relang(); Scene.relang(); }
  else if (prevModes !== JSON.stringify(s.modes)) setMode(state.prefs.mode, true);
  if (prevTrailers !== s.trailers) Play.reloadTrailer();
}

// ---------- boot ----------
(async () => {
  const init = await window.desk.init();
  applySettings(init, true);
  applyStatic(); tickClock();
  state.cache = init.cache || {};
  state.prefs = { lang: 'all', rel: 'upcoming', steam: 'deals', mode: 'game', ...init.settings.prefs };
  if (!['deals', 'top', 'mine'].includes(state.prefs.steam)) state.prefs.steam = 'deals';
  setCollapsed(init.settings.collapsed, false);
  showFull(false);
  const onSteam = st => { document.body.classList.toggle('ingame', !!st?.running); Play.setSteamState(st); };
  Play.update(state.cache.steamlib?.data);
  onSteam(init.steamState);
  Play.setNews(state.cache.mygames?.data?.news);
  window.desk.onSteamState(onSteam);
  Scene.onHide = () => Play.resume();
  Scene.update(init.scene || null);
  window.desk.onScene?.(v => Scene.update(v));
  // a collapsed widget has no room for the scene: expand it first
  Play.onNowClick = $('btnScene').onclick = () => { if (state.collapsed) setCollapsed(false, true); Scene.reopen(); };
  setMode(state.prefs.mode, false);
  SettingsUI.init(init);
  window.desk.onSettings(pub => { applySettings(pub); SettingsUI.update(pub); });
  window.desk.onData((key, val) => {
    if (val.same) { if (state.cache[key]) state.cache[key].at = val.at; renderStatus(); return; }
    state.cache[key] = val;
    if (key === 'steamlib') { Play.update(val.data); renderStatus(); return; }
    if (key === 'mygames') Play.setNews(val.data?.news);
    if (key === newsKey()) { if (!state.previewing) renderNews(); }
    else if (M().c3.keys.includes(key)) M().c3.render();
    else if (M().c4.keys.includes(key)) M().c4.render();
    renderStatus();
  });
  window.desk.onError((key, msg) => { if (!state.cache[key]) $('status').textContent = t('app.loadError', { msg: t(msg) }); });
  window.desk.onUpdateReady(v => SettingsUI.updateReady(v));
  window.desk.onOpenSettings?.(openSettings);
  setInterval(renderStatus, 60e3);
  if (init.settings.firstRun) SettingsUI.wizard();
})();
