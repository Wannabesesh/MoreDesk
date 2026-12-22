'use strict';
// The second screen: while a game runs, the widget is its scene (art, time, the evening line with achievements);
// after the game it shows the credits and asks where you stopped. Data comes ready from main (pollScene).
// Next to a running game nothing animates by itself: the art moves a hair once a second, the line once in 10 s.
window.Scene = (() => {
  const t = (k, v) => window.I18N.t(k, v), MIN = 60e3, H0 = 508, PAD = 40;
  const PIN_GAP = 54, LABEL_GAP = 122;         // closer achievements share one medal (labels in the credits alternate sides)
  const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
  const css = u => `url("${String(u).replace(/["\\\n]/g, encodeURIComponent)}")`;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let root, box, q;                            // the markup, built on the first scene
  let s = null, key = null, hidden = false;    // what main sent, its session (game and start), minimized by hand
  let shown = 0, busy = false, gen = 0;        // achievements already on the line; a flash is running; bumped to cancel what is running
  let W = 1808, span = 60, drift = 0, timers = [];   // line width in px and in minutes, art movement

  const clock = ms => new Date(ms).toLocaleTimeString(window.I18N.locale(), { hour: '2-digit', minute: '2-digit' });
  const events = () => (s.ach ? s.ach.events : []);
  const now = () => s.end || Math.max(Date.now(), s.since);
  const mins = ms => Math.max(0, (ms - s.since) / MIN);
  const x = ms => Math.min(1, mins(ms) / span) * W;

  function build() {
    root = document.getElementById('scene');
    root.innerHTML = `<div class="sc-art"></div><div class="sc-dark"></div><div class="sc-side"></div><div class="sc-drag"></div>
      <div class="sc-in">
        <div class="sc-logo"></div>
        <div class="sc-top"><button data-sc="bg"></button><button data-sc="min"></button><span class="sc-clock"></span></div>
        <div class="sc-tally"></div>
        <div class="sc-now"><div class="sc-time"></div><p class="sc-note"></p></div>
        <div class="sc-ach" aria-live="polite"><img alt=""><div><b></b><p></p></div></div>
        <div class="sc-line"><div class="sc-rail"></div><div class="sc-fill"></div><div class="sc-ticks"></div><div class="sc-head"></div><div class="sc-pins"></div></div>
        <form class="sc-end"><label for="scStop"></label><input id="scStop" maxlength="200" autocomplete="off" spellcheck="false"><button></button><button type="button" data-sc="close"></button></form>
      </div>`;
    box = root.querySelector('.sc-in'); q = c => root.querySelector(c);
    root.addEventListener('click', e => {
      const a = e.target.closest('[data-sc]')?.dataset.sc;
      if (a === 'min') minimize();
      else if (a === 'close') closeCredits();
      else if (a === 'bg') window.desk.setSettings({ background: [...new Set([...(api.background || []), s.id])] });
    });
    q('.sc-end').addEventListener('submit', e => { e.preventDefault(); window.desk.sceneNote(s.id, takeNote()); });
    // an icon that does not load: try the older address once, then a plain medal in the accent color, never a broken picture
    root.addEventListener('error', e => {
      const im = e.target;
      if (im.tagName !== 'IMG' || !im.closest('.sc-pin,.sc-ach')) return;
      const old = im.src.replace('shared.steamstatic.com/community_assets/images', 'cdn.cloudflare.steamstatic.com/steamcommunity/public/images');
      if (old !== im.src) im.src = old;
      else { im.className = 'none'; im.src = BLANK; }
    }, true);
    // the launcher under the scene listens on document: keys typed here are not for it
    root.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { if (s?.end) closeCredits(); else minimize(); } });
    window.addEventListener('resize', () => { if (on()) { fit(); draw(); } });
    statics();
  }
  function statics() {
    q('[data-sc=bg]').textContent = t('scene.background'); q('[data-sc=bg]').title = t('scene.backgroundHint');
    q('[data-sc=min]').textContent = t('scene.minimize');
    q('.sc-end label').textContent = t('scene.where'); q('#scStop').placeholder = t('scene.whereHint');
    q('.sc-end button').textContent = t('scene.save'); q('[data-sc=close]').textContent = t('scene.close');
  }
  // laid out for a 508 px tall strip and scaled to the widget
  function fit() {
    const w = root.clientWidth, h = root.clientHeight, k = Math.min(1.6, h / H0, w / 1000), iw = w / k, ih = h / k;
    box.style.cssText = `width:${iw}px;height:${ih}px;transform:scale(${k});--lift:${-(ih - 76 - ih * .53)}px`;
    W = iw - 2 * PAD;
  }
  const on = () => !!root && !root.hidden;
  const phase = p => { root.dataset.phase = p; };

  function clusters(gap) {
    const out = [];
    for (const e of events().slice(0, shown)) {
      const l = out.at(-1);
      if (l && x(e.at) - x(l.at) < gap) l.items.push(e); else out.push({ at: e.at, items: [e] });
    }
    return out;
  }
  const html = (el, h) => { if (el._h !== h) { el.innerHTML = h; el._h = h; } };
  const pic = e => e.icon ? `<img src="${esc(e.icon)}" alt="">` : `<img class="none" src="${BLANK}" alt="">`;
  function draw() {
    if (!s) return;
    const end = !!s.end, m = mins(now());
    span = end ? Math.max(1, m) : ([60, 120, 180, 240, 300, 360].find(v => m <= v * .97) || Math.ceil(m / 120 + .1) * 120);
    q('.sc-fill').style.transform = `scaleX(${x(now()) / W})`;
    q('.sc-head').style.transform = `translateX(${x(now())}px)`;
    html(q('.sc-pins'), clusters(end ? LABEL_GAP : PIN_GAP).map((c, i) => {
      const n = c.items.length, e = c.items.at(-1);
      return `<div class="sc-pin ${i % 2 ? 'up' : 'dn'}" style="--i:${i};transform:translateX(${Math.max(24, Math.min(W - 24, x(c.at)))}px)" title="${esc(c.items.map(z => z.name).join('\n'))}">${pic(e)}${n > 1 ? `<i>${n}</i>` : ''}<div><b>${esc(e.name)}</b><span>${n > 1 ? `${t('scene.more', { n: n - 1 })} · ` : ''}${clock(c.at)}</span></div></div>`;
    }).join(''));
    // whole hours on the line; a hint of the start time at the left edge
    let ticks = `<span class="first">${clock(s.since)}</span>`;
    const d = new Date(s.since), step = span > 720 ? 120 : 60;
    for (let v = 60 - d.getMinutes() - d.getSeconds() / 60; v < span; v += step) if (v / span * W > 70 && v / span * W < W - 20) ticks += `<span style="left:${v / span * W}px">${clock(s.since + v * MIN)}</span>`;
    html(q('.sc-ticks'), ticks);
    const f = Math.floor(m), h = Math.floor(f / 60);
    html(q('.sc-time'), `${h ? `${h}<small>${t('scene.h')}</small>` : ''}${f % 60}<small>${t('scene.min')}</small>`);
    q('.sc-clock').textContent = clock(Date.now());
    root.classList.toggle('late', m > 15);
    if (end) {
      const day = new Date(s.since).toLocaleDateString(window.I18N.locale(), { weekday: 'long', day: 'numeric', month: 'long' });
      html(q('.sc-note'), `<b>${esc(title())}</b> · ${esc(day[0].toUpperCase() + day.slice(1))}, ${clock(s.since)} – ${clock(s.end)}`);
      const n = events().length;
      html(q('.sc-tally'), n ? `<b>${t('scene.gained', { n })}</b>${t('scene.total', { n: s.ach.before + n, all: s.ach.total })}` : '');
    } else html(q('.sc-note'), s.note ? `<b>${t('scene.last')}</b> ${esc(s.note)}` : '');
  }
  const title = () => s.name || t('play.gameN', { id: s.id });

  function dress() {
    const art = s.hero || `https://cdn.cloudflare.steamstatic.com/steam/apps/${s.id}/library_hero.jpg`;
    q('.sc-art').style.backgroundImage = css(art);
    root.style.setProperty('--sc', s.acc || '#dcdad3');
    const l = q('.sc-logo'), name = () => { l.innerHTML = `<h1>${esc(title())}</h1>`; };
    if (!s.logo) { name(); return; }
    const im = Object.assign(new Image(), { alt: title(), className: s.tone || '' });
    im.onerror = name; im.src = s.logo; l.replaceChildren(im);
  }

  // new achievements: the art lights up, the big medal takes the clock's place, then drops onto the line
  async function flash() {
    if (busy) return; busy = true;
    const my = gen;
    try {
      while (my === gen && s && !s.end && shown < events().length) {
        const list = events(), e = list.at(-1), n = list.length - shown - 1;
        const im = q('.sc-ach img'); im.className = e.icon ? '' : 'none'; im.src = e.icon || BLANK;
        q('.sc-ach b').textContent = e.name;
        q('.sc-ach p').textContent = n ? t('scene.moreAch', { n }) : e.desc;
        const upTo = list.length;
        phase('flash'); root.classList.add('lit'); await wait(420); root.classList.remove('lit');
        if (my !== gen) return;
        await wait(4600); if (my !== gen) return;
        shown = upTo; phase('play'); draw();
        const c = clusters(PIN_GAP).at(-1), pin = q('.sc-pins').lastChild?.firstChild;
        if (pin) pin.animate([{ transform: `translate(${69 - x(c.at)}px,${223 - (box.offsetHeight - 76)}px) scale(${138 / 48})` }, { transform: 'none' }], { duration: 900, easing: 'cubic-bezier(.5,0,.2,1)' });
        await wait(1100);
      }
    } finally { busy = false; }
  }

  async function intro() {
    const my = gen;
    phase('off'); await wait(300); if (my !== gen) return;
    phase('intro'); await wait(2600); if (my !== gen) return;
    phase('play'); draw(); flash();
  }
  function show(v) {
    root.hidden = !v; document.body.classList.toggle('scene-on', v); document.body.classList.toggle('scene-min', !v && hidden);
    timers.forEach(clearInterval); timers = [];
    if (!v) { api.onHide?.(); return; }
    fit(); draw();
    timers = [setInterval(draw, 10e3), setInterval(() => {
      if (document.hidden || s?.end) return;
      drift += .006; q('.sc-art').style.transform = `translate(${Math.sin(drift) * 12}px,${Math.cos(drift * .7) * 8}px)`;
    }, 1000)];
  }
  const takeNote = () => { const el = q('#scStop'), v = el.value.trim(); el.value = ''; return v; };
  const closeCredits = () => { takeNote(); window.desk.sceneClose(); };      // closed by hand without saving: the old note stays
  function minimize() { if (!s || s.end) return; hidden = true; gen++; show(false); }

  const api = {
    background: [], onHide: null,
    update(v) {
      if (!root) build();
      const k = v && `${v.id}:${v.since}`, prev = s, fresh = k !== key;
      // credits left by themselves while something was typed: keep the note
      if (prev?.end && fresh) { const text = takeNote(); if (text) window.desk.sceneNote(prev.id, text); }
      s = v; key = k;
      if (!v) { gen++; hidden = false; show(false); return; }
      if (fresh) {
        gen++; hidden = false; shown = events().length; dress();
        show(true);
        if (v.end) phase('credits');
        else if (mins(Date.now()) < 2) intro(); else phase('play');
      } else if (v.end && !prev.end) {
        gen++; hidden = false; shown = events().length; root.classList.remove('lit'); show(true); phase('credits');
      } else if (v.end || hidden) shown = events().length;
      else if (root.dataset.phase === 'play') flash();
      if (prev && !fresh && (prev.hero !== v.hero || prev.logo !== v.logo || prev.name !== v.name)) dress();
      if (on()) draw();
    },
    reopen() { if (!s || !hidden) return; hidden = false; shown = events().length; show(true); phase('play'); },
    relang() { if (!root) return; statics(); if (s) draw(); },
  };
  return api;
})();
