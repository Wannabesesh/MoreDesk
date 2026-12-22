'use strict';
// PLAY mode: a launcher for your Steam games. Data comes from main (cache key `steamlib`).
// Wrapped in an IIFE: renderer.js declares its own $, ago and friends in the shared scope.
window.Play = (() => {
  const q = s => document.querySelector(s);
  const t = (k, v) => window.I18N.t(k, v);
  const BIG = document.body.classList.contains('big');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const CDN = (id, f) => `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/${f}`;
  const PLAY_ICO = '<svg viewBox="0 0 24 24"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.4-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z" fill="currentColor" stroke="none"/></svg>';
  const DL_ICO = '<svg viewBox="0 0 24 24"><path d="M12 4v11m-5-5 5 5 5-5M5 20h14"/></svg>';
  const DICE_ICO = '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1.3" fill="currentColor"/><circle cx="15" cy="15" r="1.3" fill="currentColor"/><circle cx="15" cy="9" r="1.3" fill="currentColor"/><circle cx="9" cy="15" r="1.3" fill="currentColor"/></svg>';
  const GRID_ICO = '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></svg>';

  let lib = { cols: [], games: [] }, byId = {}, recent = [];
  let cur = null, fi = -1, active = false, armed = false, launching = false;
  let root, track, shelf, heroEl, bgL, libEl, gridEl, chipsEl, searchEl, launchEl;

  // ---------- formatting ----------
  function ago(ts) {
    if (!ts) return t('play.neverPlayed');
    const d = Math.floor((Date.now() / 1000 - ts) / 86400);
    if (d <= 0) return t('time.today'); if (d === 1) return t('time.yesterday');
    if (d < 7) return t('time.daysAgo', { n: d }); if (d < 60) return t('time.weeksAgo', { n: Math.round(d / 7) });
    if (d < 365) return t('time.monthsAgo', { n: Math.round(d / 30) }); return t('time.yearsAgo', { n: Math.round(d / 365) });
  }
  const hrs = m => !m ? null : m < 60 ? t('time.min', { n: m }) : t('play.hoursPlayed', { n: Math.round(m / 60) });
  // download label: for an installed game (bit 4) it is an update
  const dlLabel = d => {
    const what = d.flags & 4 ? t('play.update') : t('play.download');
    if (d.phase === 'paused') return t('play.paused', { what });
    if (d.phase === 'queued') return t('play.queued');
    if (d.phase === 'stage') return t('play.unpacking', { n: d.pct });
    return t('play.progress', { what, n: d.pct });
  };
  const needsDownload = g => { const d = dlOf(g); return !!(d && !(d.flags & 4)); };   // not playable yet
  const dlOf = g => g && steam.downloads.find(d => d.id === g.id);
  // several games can run at once; steam.running is the one being played, without the background ones
  const isRun = g => !!(g && ((steam.ids.includes(g.id) || steam.running?.id === g.id)));
  let background = [];
  const isBg = g => background.includes(g.id);
  const pills = g => [
    isRun(g) && !isBg(g) && `<span class="pp run">${t('play.inGame')}</span>`,
    (isRun(g) || isBg(g)) && `<button class="pp bg${isBg(g) ? ' on' : ''}" data-act="bg" title="${t('scene.backgroundHint')}">${isBg(g) ? t('play.isBg') : t('play.makeBg')}</button>`,
    dlOf(g) ? `<span class="pp dl">${dlLabel(dlOf(g))}</span>`
      : g.inst ? `<span class="pp ok">${t('play.installed')}</span>` : `<span class="pp">${t('play.notInstalled')}</span>`,
    `<span class="pp">${esc(g.col)}</span>`, `<span class="pp">${ago(g.last)}</span>`,
    hrs(g.mins) && `<span class="pp">${hrs(g.mins)}</span>`,
  ].filter(Boolean).join('');

  // image with fallbacks: Steam cache → CDN → a placeholder with the name
  function img(src, cdn, name, cls) {
    const el = new Image(); el.className = cls || ''; el.loading = 'lazy'; el.draggable = false;
    el.addEventListener('error', () => {
      if (cdn && el.src !== cdn) { el.src = cdn; return; }
      const ph = document.createElement('div'); ph.className = 'ph'; ph.textContent = name; el.replaceWith(ph);
    });
    el.src = src || cdn;
    return el;
  }

  // ---------- background ----------
  let bgi = 0, bgCur = '';
  function setBg(url) {
    if (!url || url === bgCur) return; bgCur = url;
    const im = new Image();
    im.onload = () => {
      if (bgCur !== url) return;
      bgi ^= 1;
      bgL[bgi].style.backgroundImage = `url("${url}")`;
      bgL[bgi].classList.remove('on'); void bgL[bgi].offsetWidth; bgL[bgi].classList.add('on');
      bgL[bgi ^ 1].classList.remove('on');
    };
    im.src = url;
  }

  // ---------- background trailer ----------
  // main finds the trailer (trailer.js); hls.js plays it muted from ~10 s in (past the publisher logos).
  let vid, hls = null, vidFor = null, vidT, killT, hover = false;
  function killPlayer() {
    if (hls) { hls.destroy(); hls = null; }
    if (vid) { vid.pause(); vid.removeAttribute('src'); vid.load(); }
  }
  let vgen = 0;                                  // generation: any stop makes an in-flight trailer request stale
  const canPlay = g => !!(g && cur === g && vid && hover && active && !document.hidden && !document.body.classList.contains('scene-on') && !steam.running && !rolling && !launching
    && !libEl.classList.contains('on') && !q('#shell').classList.contains('collapsed'));
  function stopVideo() {
    clearTimeout(vidT); vidFor = null; vgen++;
    if (!vid) return;
    vid.classList.remove('on');
    clearTimeout(killT); killT = setTimeout(() => { if (!vidFor) killPlayer(); }, 1300);   // fade out first, then stop
  }
  function scheduleVideo() {
    clearTimeout(vidT);
    const g = cur;
    if (!canPlay(g)) return;
    const gen = vgen;
    vidT = setTimeout(async () => {
      const t = await window.desk.trailer?.(g.id).catch(() => null);
      if (t && gen === vgen && canPlay(g)) startVideo(g, t);   // a game may have started or the window closed meanwhile
    }, 1200);
  }
  function startVideo(g, t) {
    clearTimeout(killT); killPlayer(); vidFor = g.id;
    vid.onplaying = () => { if (vidFor === g.id) vid.classList.add('on'); };
    vid.onerror = () => { if (vidFor === g.id) stopVideo(); };
    if (t.kind === 'hls' && window.Hls && Hls.isSupported()) {
      hls = new Hls({ startPosition: 10, capLevelToPlayerSize: true, enableWorker: false, maxBufferLength: 20 });
      hls.on(Hls.Events.ERROR, (_e, d) => { if (d.fatal && vidFor === g.id) stopVideo(); });
      // quality from settings: the best stream not taller than maxHeight (the lowest one if all are taller)
      if (t.maxHeight) hls.on(Hls.Events.MANIFEST_PARSED, (_e, d) => {
        const ok = d.levels.map((l, i) => [l.height, i]).filter(([h]) => h && h <= t.maxHeight);
        hls.autoLevelCapping = ok.length ? ok.sort((a, b) => b[0] - a[0])[0][1] : 0;
      });
      hls.loadSource(t.url); hls.attachMedia(vid);
    } else {
      vid.src = t.url;
      vid.onloadedmetadata = () => { if (vid.duration > 30) vid.currentTime = 10; };
    }
    vid.play().catch(() => {});
  }

  // ---------- accent from the art ----------
  const SILVER = { acc: '#dcdad3', ink: '#141414' };   // for nearly black-and-white art
  function setAccent(a) {
    const st = document.body.style;
    if (a) { st.setProperty('--acc', a.acc); st.setProperty('--acc-ink', a.ink); }
    else { st.removeProperty('--acc'); st.removeProperty('--acc-ink'); }
  }
  function applyAccent(g) {
    if (!window.desk.accent) return;
    window.desk.accent([g.hero, g.cover].filter(Boolean)).then(a => {
      if (cur === g && active) setAccent(a || SILVER);
    }).catch(() => {});
  }

  // ---------- hero ----------
  function showHero(g) {
    cur = g;
    if (!g) { heroEl.innerHTML = `<h1>${t('play.noSteam')}</h1><p class="pnosteam">${t('play.noSteamHint')}</p>`; return; }
    setBg(g.hero || g.header || CDN(g.id, 'library_hero.jpg'));
    applyAccent(g);
    stopVideo(); scheduleVideo();
    heroEl.innerHTML = `<div class="logo-wrap"></div>
      <div class="meta">${pills(g)}</div>
      <div class="pupd-wrap">${updLine(g)}</div>
      <div class="acts">
        ${launchBtn(g)}
        <button class="gbtn" data-act="lib">${GRID_ICO}${t('play.library')} <b>${lib.games.length}</b></button>
        <button class="gbtn" data-act="store">Steam</button>
        <button class="gbtn dice" data-act="roll" title="${t('play.whatToPlay')}">${DICE_ICO}</button>
      </div>`;
    const wrap = heroEl.querySelector('.logo-wrap');
    const title = () => { wrap.innerHTML = `<h1>${esc(g.name)}</h1>`; };
    if (g.logo) { const l = img(g.logo, null, g.name, 'logo'); l.loading = 'eager'; l.addEventListener('error', title); wrap.append(l); }
    else title();
  }

  function launchBtn(g, act = 'launch') {
    if (needsDownload(g)) return `<button class="pbtn install" data-act="downloads">${DL_ICO}${dlLabel(dlOf(g))}</button>`;
    // only the running game itself is blocked: Steam happily runs several (a desktop companion next to a real game)
    if (g.inst && isRun(g)) return `<button class="pbtn busy" data-act="${act}" disabled>${t('play.inGame')}</button>`;
    return `<button class="pbtn ${g.inst ? '' : 'install'}" data-act="${act}">${g.inst ? PLAY_ICO + t('play.play') : DL_ICO + t('play.install')}</button>`;
  }
  // live parts of the hero (pills and button), without restarting animations or the trailer
  function refreshHeroLive() {
    if (!cur || !heroEl) return;
    const m = heroEl.querySelector('.meta'), u = heroEl.querySelector('.pupd-wrap');
    setHtml(m, pills(cur)); setHtml(u, updLine(cur));
    if (rollWin && rollResEl.classList.contains('on')) setHtml(rollResEl.querySelector('.meta'), pills(rollWin));
    // patch the button in place so keyboard focus and the shine animation survive the 5 s poll
    const b = heroEl.querySelector('[data-act=launch],[data-act=downloads]');
    if (!b) return;
    const t = document.createElement('template'); t.innerHTML = launchBtn(cur).trim();
    const n = t.content.firstElementChild;
    if (n.dataset.act !== b.dataset.act) { b.replaceWith(n); return; }
    if (b.className !== n.className) b.className = n.className;
    b.disabled = n.disabled;
    if (b._h !== n.innerHTML) { b.innerHTML = n.innerHTML; b._h = n.innerHTML; }
  }
  const setHtml = (el, h) => { if (el && el._h !== h) { el.innerHTML = h; el._h = h; } };

  // ---------- patches (from the "my games" news that GAME collects) ----------
  let patches = {};
  function setNews(news) {
    patches = {};
    const lim = Date.now() - 14 * 864e5;
    for (const n of Array.isArray(news) ? news : [])
      if (n && n.patch && n.gameId && n.date > lim && (!patches[n.gameId] || patches[n.gameId].date < n.date)) patches[n.gameId] = n;
    if (!root) return;
    decorate(); refreshHeroLive();
  }
  const updLine = g => {
    const n = g && patches[g.id];
    return n ? `<button class="pupd" data-act="news" data-url="${esc(n.url || '')}"><b>${t('play.updateLine')}</b>${esc(n.title)} · ${ago(n.date / 1000)}</button>` : '';
  };

  // ---------- "now playing" and downloads ----------
  let steam = { running: null, ids: [], downloads: [] }, nowT;
  const dur = window.I18N.duration;
  // break reminder: time left in this session (see playtimer.js)
  const leftNote = () => {
    const tm = steam.timer;
    if (!tm || tm.leftMin == null) return '';
    return `<em class="pleft${tm.leftMin <= 0 ? ' up' : ''}">${tm.leftMin <= 0 ? t('play.breakTime') : t('play.left', { t: dur(tm.leftMin * 60e3) })}</em>`;
  };
  function renderNow() {
    const el = q('#pNow'); if (!el) return;
    const r = steam.running, g = r && byId[r.id];
    clearTimeout(nowT);
    if (!r) { el.classList.remove('on'); return; }
    el.innerHTML = `<i></i>${t('play.nowPlaying')} <b>${esc(g ? g.name : t('play.gameN', { id: r.id }))}</b><span>${r.since ? dur(Date.now() - r.since) : ''}</span>${leftNote()}`;
    el.classList.add('on');
    nowT = setTimeout(renderNow, 30000);
  }
  function decorate() {
    for (const c of track.children) {
      const id = +c.dataset.id, d = dlOf({ id });
      c.classList.toggle('run', isRun({ id })); c.dataset.now = t('play.nowPlaying');
      const hasP = !!patches[id], pb = c.querySelector('.ppatch');
      if (hasP && !pb) c.append(Object.assign(document.createElement('span'), { className: 'ppatch', textContent: t('play.patchBadge') }));
      if (!hasP && pb) pb.remove();
      let bar = c.querySelector('.pbar');
      if (d && !bar) { bar = document.createElement('div'); bar.className = 'pbar'; bar.innerHTML = '<i></i>'; c.append(bar); }
      if (!d && bar) bar.remove();
      if (d) bar.style.setProperty('--p', (d.phase === 'queued' ? 0 : d.pct) + '%');
    }
  }
  function setSteamState(s) {
    const prevDl = steam.downloads.map(d => d.id).join();
    steam = s && typeof s === 'object' ? { running: s.running || null, ids: s.ids || [], downloads: s.downloads || [], timer: s.timer || null } : { running: null, ids: [], downloads: [] };
    if (!root) return;
    if (steam.running) stopVideo(); else scheduleVideo();
    // a download starting or finishing changes the shelf
    if (steam.downloads.map(d => d.id).join() !== prevDl && lib.games.length) relayout(cur && cur.id);
    decorate(); refreshHeroLive(); renderNow();
  }

  // ---------- recent games shelf ----------
  let tx = 0;                                // current shelf offset, px
  const markFocus = () => [...track.children].forEach((c, k) => c.classList.toggle('f', k === fi));
  function focusShelf(i) {
    if (!recent.length) return;
    fi = Math.max(0, Math.min(recent.length - 1, i));
    markFocus();
    positionTrack();
    showHero(recent[fi]);                    // no delay, on purpose
  }
  // the offset uses element sizes, which are zero while the mode is hidden (display:none); see show()
  function positionTrack() {
    const c = track.children[fi]; if (!c) return;
    // the shelf stays put while the focused card is fully visible and moves only when focus hits an edge
    const W = shelf.clientWidth, max = Math.max(0, track.scrollWidth - W);
    const PEEK = 110;                                   // px of the previous card left visible when going back
    const right = c.offsetLeft + c.offsetWidth + 100;   // room for the card zoom and the right-side fade
    const PAD = parseFloat(getComputedStyle(track).paddingLeft) || 40;
    if (right > tx + W) tx = right - W;
    if (c.offsetLeft - PAD - PEEK < tx) tx = c.offsetLeft - PAD - PEEK;   // keep part of the previous card visible on the left
    tx = Math.min(max, Math.max(0, tx));
    track.style.transform = `translateX(${-tx}px)`;
  }
  function buildShelf() {
    track.replaceChildren();
    recent.forEach((g, i) => {
      const c = document.createElement('div');
      c.className = 'pcard'; c.style.setProperty('--i', i); c.dataset.id = g.id;
      c.append(img(g.cover, CDN(g.id, 'library_600x900.jpg'), g.name));
      if (g.inst) c.append(Object.assign(document.createElement('i'), { className: 'dot' }));
      let ht;
      c.addEventListener('mouseenter', () => { ht = setTimeout(() => { armed = false; focusShelf(i); }, 220); });
      c.addEventListener('mouseleave', () => clearTimeout(ht));
      // a click launches only an already focused card; hover just focuses
      c.addEventListener('click', () => {
        clearTimeout(ht);
        if (i === fi && cur === g && armed) launch(g); else { focusShelf(i); armed = true; }
      });
      track.append(c);
    });
  }
  // the wheel accumulates; one step per 150 ms at most (wheel and a held arrow key alike)
  let acc = 0, accT, lastStep = 0;
  function step(d) {
    const t = performance.now(); if (t - lastStep < 150) return false;
    lastStep = t; armed = true; focusShelf(fi < 0 ? 0 : fi + d); return true;
  }

  // ---------- library ----------
  let fsel = 0;
  // [label, test] lists for the chips; the roulette puts "never played" first
  const FILTERS = {
    all: () => [t('play.all'), () => true],
    inst: () => [t('play.instFilter'), g => g.inst],
    never: () => [t('play.neverFilter'), g => !g.last],
  };
  const filterList = order => [...order.map(k => FILTERS[k]()), ...lib.cols.map(c => [c, g => g.col === c])];
  const filters = () => filterList(['all', 'inst', 'never']);
  const chipsHtml = (list, sel, attr) => list.map(([n, f], i) =>
    `<button class="pchip ${i === sel ? 'on' : ''}" data-${attr}="${i}">${esc(n)}<b>${lib.games.filter(f).length}</b></button>`).join('');
  function renderChips() { chipsEl.innerHTML = chipsHtml(filters(), fsel, 'f'); }
  function renderGrid() {
    const s = searchEl.value.trim().toLowerCase(), F = filters()[fsel] || filters()[0];
    const list = lib.games.filter(F[1]).filter(g => !s || g.name.toLowerCase().includes(s))
      .sort((a, b) => (b.inst - a.inst) || (b.last - a.last) || a.name.localeCompare(b.name));
    gridEl.replaceChildren();
    if (!list.length) { gridEl.innerHTML = `<div class="pempty">${t('play.nothingFound')}</div>`; return; }
    list.forEach((g, i) => {
      const c = document.createElement('div');
      c.className = 'lcard' + (g.inst ? '' : ' off'); c.style.setProperty('--i', Math.min(i, 30)); c.title = g.name;
      c.append(img(g.header, CDN(g.id, 'header.jpg'), g.name));
      if (g.inst) c.append(Object.assign(document.createElement('i'), { className: 'dot' }));
      let t;
      c.addEventListener('mouseenter', () => { t = setTimeout(() => setBg(g.hero || g.header), 160); });
      c.addEventListener('mouseleave', () => clearTimeout(t));
      c.addEventListener('click', () => pick(g));
      gridEl.append(c);
    });
  }
  function openLib(focusSearch) {
    renderChips(); renderGrid();
    libEl.classList.add('on'); root.classList.add('lib-open');
    stopVideo();
    if (focusSearch) searchEl.focus();
  }
  function closeLib() {
    libEl.classList.remove('on'); root.classList.remove('lib-open');
    searchEl.blur();
    if (cur) setBg(cur.hero || cur.header);
    scheduleVideo();
  }
  // picking from the library: focus it on the shelf if it is there, otherwise just show the hero
  function pick(g) {
    closeLib();
    const i = recent.indexOf(g);
    if (i >= 0) focusShelf(i);
    else { fi = -1; markFocus(); showHero(g); }
  }

  // ---------- "What to play?" roulette ----------
  let rollEl, reelEl, rollResEl, rsel = 0, rolling = false, rollWin = null, rollT, beforeRoll = null;
  const STEP = 166, WIN_AT = 38;
  const rollFilters = () => filterList(['never', 'inst', 'all']);
  function renderRollChips() { q('#pRollChips').innerHTML = chipsHtml(rollFilters(), rsel, 'rf'); }
  function roll() {
    closeLib(); stopVideo();
    if (!rollEl.classList.contains('on')) { beforeRoll = { g: cur, fi }; renderRollChips(); rollEl.classList.add('on'); root.classList.add('roll-open'); }
    const pool = lib.games.filter((rollFilters()[rsel] || rollFilters()[0])[1]);
    rollWin = null; rollResEl.classList.remove('on');
    if (!pool.length) { reelEl.replaceChildren(); rollResEl.innerHTML = `<p class="pempty">${t('play.noGamesFilter')}</p>`; rollResEl.classList.add('on'); return; }
    const pickR = () => pool[Math.floor(Math.random() * pool.length)];
    const win = pickR();
    const items = Array.from({ length: WIN_AT + 6 }, (_, i) => i === WIN_AT ? win : pickR());
    reelEl.style.transition = 'none'; reelEl.style.transform = 'translateX(0)';
    reelEl.replaceChildren(...items.map((g, i) => {
      const c = document.createElement('div'); c.className = 'rcard' + (i === WIN_AT ? ' w' : '');
      c.append(img(g.cover, CDN(g.id, 'library_600x900.jpg'), g.name)); return c;
    }));
    void reelEl.offsetWidth;
    const center = reelEl.parentElement.clientWidth / 2 - 75;
    rolling = true; rollWin = win;
    reelEl.style.transition = 'transform 3.6s cubic-bezier(.12, .8, .18, 1)';
    reelEl.style.transform = `translateX(${-(WIN_AT * STEP - center + (Math.random() * 60 - 30))}px)`;
    clearTimeout(rollT); rollT = setTimeout(() => { if (rolling) land(); }, 3800);   // in case transitionend never fires
  }
  function land() {
    rolling = false;
    const g = rollWin; if (!g) return;
    reelEl.children[WIN_AT]?.classList.add('win');
    fi = -1; markFocus();
    showHero(g);                                   // art, accent and trailer load behind the roulette
    rollResEl.innerHTML = `<div class="rr-name">${esc(g.name)}</div><div class="meta">${pills(g)}</div>
      <div class="acts">${launchBtn(g, 'rollplay')}
      <button class="gbtn" data-act="reroll">${DICE_ICO}${t('play.again')}</button><button class="gbtn" data-act="rollgo">${t('play.toGame')}</button></div>`;
    rollResEl.classList.add('on');
  }
  // keep = go on with the winner (already in the hero); otherwise the main screen comes back as it was before the roulette
  function closeRoll(keep = false) {
    rolling = false; rollEl.classList.remove('on'); root.classList.remove('roll-open');
    const back = beforeRoll; beforeRoll = null;
    if (!keep && back && back.g !== cur) { fi = back.fi; markFocus(); showHero(back.g); }
    else scheduleVideo();
  }

  // ---------- launch ----------
  function launch(g) {
    if (!g || launching) return;              // a held Enter or a double click launches once
    if (g.inst && isRun(g)) return;           // this very game is already running (see launchBtn)
    if (needsDownload(g)) { window.desk.open('steam://nav/downloads'); return; }   // still downloading: nothing to launch
    launching = true;
    if (rollEl && rollEl.classList.contains('on')) closeRoll(true);
    stopVideo();                              // after closeRoll: it schedules a trailer, which `launching` now blocks
    launchEl.innerHTML = `<div class="lin">${g.logo ? `<img src="${esc(g.logo)}">` : `<h2>${esc(g.name)}</h2>`}
      <div class="lbar"><i></i></div><p>${g.inst ? t('play.launching') : t('play.openingInstall')}</p></div>`;
    launchEl.classList.add('on');
    setTimeout(() => window.desk.open(g.inst ? `steam://rungameid/${g.id}` : `steam://install/${g.id}`), 600);
    if (BIG) setTimeout(() => window.desk.bigClose?.(), 1400);   // big mode steps aside for the game
    else if (document.body.classList.contains('full')) setTimeout(() => window.desk.setFull?.(false), 1400);   // so does a full-screen widget
    setTimeout(() => launchEl.classList.remove('on'), 3000);
    // drop the splash from the DOM so its endless animations stop
    setTimeout(() => { launchEl.replaceChildren(); launching = false; }, 3500);
  }

  // ---------- markup ----------
  function build() {
    root = q('#play');
    root.innerHTML = `
      <div class="pbg"><div class="bgl"></div><div class="bgl"></div><video class="pvid" muted loop playsinline disablepictureinpicture></video><div class="shade"></div></div>
      <div class="pnow" id="pNow"></div>
      <div class="phero" id="pHero"></div>
      <div class="pshelf-wrap">
        <div class="pshelf-h"><b data-pt="play.recent">${t('play.recent')}</b> <span data-pth="play.shelfHint">${t('play.shelfHint')}</span></div>
        <div class="pshelf" id="pShelf"><div class="ptrack" id="pTrack"></div></div>
      </div>
      <div class="plib" id="pLib">
        <div class="plib-top">
          <label class="psearch"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
            <input id="pSearch" placeholder="${t('play.search')}" spellcheck="false"></label>
          <div class="pchips" id="pChips"></div>
          <button class="px" data-act="close" title="${t('play.closeEsc')}">✕</button>
        </div>
        <div class="pgrid-wrap"><div class="pgrid" id="pGrid"></div></div>
      </div>
      <div class="proll" id="pRoll">
        <div class="proll-top"><span class="proll-t">${DICE_ICO}<span data-pt="play.whatToPlay">${t('play.whatToPlay')}</span></span><div class="pchips" id="pRollChips"></div>
          <button class="px" data-act="rollclose" title="${t('play.closeEsc')}">✕</button></div>
        <div class="preel-wrap"><div class="preel" id="pReel"></div></div>
        <div class="proll-res" id="pRollRes"></div>
      </div>
      <div class="plaunch" id="pLaunch"></div>`;
    heroEl = q('#pHero'); shelf = q('#pShelf'); track = q('#pTrack'); libEl = q('#pLib');
    gridEl = q('#pGrid'); chipsEl = q('#pChips'); searchEl = q('#pSearch'); launchEl = q('#pLaunch');
    bgL = root.querySelectorAll('.bgl'); vid = root.querySelector('.pvid');
    if (BIG) hover = true;                 // full-screen window: the mouse is always "over the widget"
    // window hidden (big mode closed, collapsed, ...): no trailers in the background
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { hover = false; stopVideo(); }
      else { if (BIG) hover = true; scheduleVideo(); }
    });
    rollEl = q('#pRoll'); reelEl = q('#pReel'); rollResEl = q('#pRollRes');
    if (!BIG) q('#pNow').addEventListener('click', () => api.onNowClick?.());
    q('#pRollChips').addEventListener('click', e => {
      const b = e.target.closest('[data-rf]'); if (!b) return;
      rsel = +b.dataset.rf; renderRollChips(); roll();
    });
    reelEl.addEventListener('transitionend', e => { if (e.target === reelEl && rolling) land(); });
    // video plays only while the mouse is over the widget; 2 s after it leaves, it fades back to the art
    let leaveT;
    document.documentElement.addEventListener('mouseenter', () => { clearTimeout(leaveT); hover = true; scheduleVideo(); });
    document.documentElement.addEventListener('mouseleave', () => {
      hover = false; clearTimeout(vidT); clearTimeout(leaveT); leaveT = setTimeout(stopVideo, 2000);
    });

    root.addEventListener('click', e => {
      const a = e.target.closest('[data-act]'); if (!a) return;
      const act = a.dataset.act;
      if (act === 'launch') launch(cur);
      else if (act === 'lib') openLib(false);
      else if (act === 'roll' || act === 'reroll') roll();
      else if (act === 'rollclose') closeRoll();
      else if (act === 'rollgo') closeRoll(true);
      else if (act === 'rollplay' && rollWin) launch(rollWin);
      else if (act === 'downloads') window.desk.open('steam://nav/downloads');
      else if (act === 'news' && /^https?:/.test(a.dataset.url || '')) window.desk.open('steam://openurl/' + a.dataset.url);   // as in GAME: inside the Steam client
      else if (act === 'close') closeLib();
      else if (act === 'bg' && cur) window.desk.setSettings({ background: isBg(cur) ? background.filter(i => i !== cur.id) : [...background, cur.id] });
      else if (act === 'store' && cur) window.desk.open(`steam://nav/games/details/${cur.id}`);
    });
    chipsEl.addEventListener('click', e => {
      const b = e.target.closest('[data-f]'); if (!b) return;
      fsel = +b.dataset.f; renderChips(); renderGrid();
    });
    chipsEl.addEventListener('wheel', e => { if (e.deltaY) { e.preventDefault(); chipsEl.scrollLeft += e.deltaY; } }, { passive: false });
    let sT; searchEl.addEventListener('input', () => { clearTimeout(sT); sT = setTimeout(renderGrid, 120); });
    shelf.addEventListener('wheel', e => {
      e.preventDefault();
      acc += e.deltaY || e.deltaX;
      clearTimeout(accT); accT = setTimeout(() => { acc = 0; }, 220);
      if (Math.abs(acc) >= 50 && step(Math.sign(acc))) acc = 0;
    }, { passive: false });

    window.addEventListener('resize', () => { if (active && fi >= 0) positionTrack(); });
    document.addEventListener('keydown', e => {
      if (!active || q('#shell').classList.contains('collapsed') || document.body.classList.contains('scene-on')) return;
      const libOpen = libEl.classList.contains('on'), inSearch = document.activeElement === searchEl;
      if (rollEl.classList.contains('on')) {        // roulette on top: Esc closes, Enter plays, Space spins again
        if (e.key === 'Escape') closeRoll();
        else if (e.key === 'Enter' && !e.repeat && !rolling && rollWin) launch(rollWin);
        else if (e.key === ' ' && !rolling) { e.preventDefault(); roll(); }
        return;
      }
      if (e.key === 'Escape') {
        if (libOpen) { if (searchEl.value) { searchEl.value = ''; renderGrid(); } closeLib(); }
        else if (BIG) window.desk.bigClose?.();
        return;
      }
      if (inSearch) return;
      // focus on a header button/slider or settings open: keys go there, not to the launcher
      const t = e.target;
      if (q('#settings')?.hidden === false || (t !== document.body && t.closest && t.closest('input,button,select,textarea'))) return;
      if (!libOpen) {
        if (e.key === 'ArrowRight') { e.preventDefault(); step(1); return; }
        if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); return; }
        if (e.key === 'Enter') { e.preventDefault(); if (!e.repeat) launch(cur); return; }
      }
      if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && /\S/.test(e.key)) {
        if (!libOpen) openLib(true); else searchEl.focus();
      }
    });
  }

  // ---------- API ----------
  let lastJson = '';
  function update(data) {
    if (!root) build();
    const json = JSON.stringify(data || null);
    if (json === lastJson) return;          // the same data arrives every 5 minutes: skip the redraw
    lastJson = json;
    lib = data && Array.isArray(data.games) ? data : { cols: [], games: [] };
    byId = Object.fromEntries(lib.games.map(g => [g.id, g]));
    relayout(cur && cur.id);
    if (libEl.classList.contains('on')) { renderChips(); renderGrid(); }
    renderNow();
  }
  // shelf: downloads first, then recent games
  function relayout(keepId) {
    const dl = steam.downloads.map(d => byId[d.id]).filter(Boolean);
    recent = [...dl, ...lib.games.filter(g => g.last && !dl.includes(g)).sort((a, b) => b.last - a.last)].slice(0, 16);
    buildShelf();
    const i = recent.findIndex(g => g.id === keepId);
    if (i >= 0 && cur && cur.id === keepId) {     // same game: move the focus only, leave the hero and trailer alone
      fi = i; markFocus(); positionTrack();
    }
    else if (i >= 0) focusShelf(i);
    else if (keepId && byId[keepId]) showHero(byId[keepId]);
    else if (recent.length) focusShelf(0);
    else showHero(lib.games[0] || null);
    decorate();
  }
  const api = {
    update, setSteamState, setNews,
    setBackground(ids) { background = Array.isArray(ids) ? ids : []; if (root) refreshHeroLive(); },
    // background video setting changed: drop the playing trailer, ask again with the new quality (or none)
    reloadTrailer() { if (!root) return; stopVideo(); scheduleVideo(); },
    // language switched: texts baked into the markup at build time, then everything visible
    relang() {
      if (!root) return;
      root.querySelectorAll('[data-pt]').forEach(e => { e.textContent = t(e.dataset.pt); });
      root.querySelectorAll('[data-pth]').forEach(e => { e.innerHTML = t(e.dataset.pth); });
      searchEl.placeholder = t('play.search');
      root.querySelectorAll('.px').forEach(e => { e.title = t('play.closeEsc'); });
      if (cur) showHero(cur);
      decorate(); renderNow();
      if (libEl.classList.contains('on')) { renderChips(); renderGrid(); }
      if (rollEl && rollEl.classList.contains('on')) renderRollChips();
    },
    show() { if (!root) update(null); active = true; root.hidden = false; if (fi >= 0) positionTrack(); if (cur) applyAccent(cur); },
    hide() { active = false; setAccent(null); if (root) { root.hidden = true; closeLib(); stopVideo(); killPlayer(); } },
    resume() { if (root) scheduleVideo(); },        // the scene left: the trailer may play again
    count: () => lib.games.length,
  };
  return api;
})();
