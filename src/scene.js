'use strict';
// The second screen: while a game runs, the widget is its scene (art, time, the evening line with achievements);
// after the game it shows the credits and asks where you stopped. Data comes ready from main (scenehost.js).
// Next to a running game nothing animates by itself: the art moves a hair once a second, the line once in 10 s.
window.Scene = (() => {
  const t = (k, v) => window.I18N.t(k, v), MIN = 60e3, H0 = 508, PAD = 40;
  const PIN_GAP = 54, LABEL_GAP = 122;         // closer achievements share one medal (labels in the credits alternate sides)
  const RARE = 10, TOP = 2;                    // % of players: below = gold medal, below = the crown
  const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
  const css = u => `url("${String(u).replace(/["\\\n]/g, encodeURIComponent)}")`;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let root, box, q;                            // the markup, built on the first scene
  let s = null, key = null, hidden = false;    // what main sent, its session (game and start), minimized by hand
  let shown = 0, gen = 0, busy = null;         // achievements already on the line; bumped to cancel what is running; the gen whose flash is running
  let W = 1808, span = 60, drift = 0, timers = [];   // line width in px and in minutes, art movement

  const clock = ms => new Date(ms).toLocaleTimeString(window.I18N.locale(), { hour: '2-digit', minute: '2-digit' });
  const events = () => (s.ach ? s.ach.events : []);
  const now = () => s.end || Math.max(Date.now(), s.since);
  const tier = e => e.pct == null ? 0 : e.pct < TOP ? 2 : e.pct < RARE ? 1 : 0;
  const pct = p => (p / 100).toLocaleString(window.I18N.locale(), { style: 'percent', maximumFractionDigits: 1 });
  const rarest = list => list.reduce((a, b) => (b.pct ?? 101) < (a.pct ?? 101) ? b : a);
  // of several achievements the rarest one speaks, among ordinary ones the last
  const face = list => { const r = rarest(list); return tier(r) ? r : list.at(-1); };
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
        <div class="sc-sweep"></div>
        <div class="sc-ach" aria-live="polite">
          <div class="sc-medal"><div class="sc-rays"></div><span class="sc-ring"></span><span class="sc-ring"></span><img alt="">${window.SceneFx.crown(true)}</div>
          <div class="sc-what"><b></b><p></p><span class="sc-pct"></span></div>
        </div>
        <div class="sc-dots"></div><canvas class="sc-fx" width="0" height="0"></canvas>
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
    box.style.cssText = `width:${iw}px;height:${ih}px;transform:scale(${k});--lift:${-(ih - 76 - ih * .53)}px;--w:${iw}px`;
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
      const n = c.items.length, e = face(c.items), r = tier(e);
      return `<div class="sc-pin ${i % 2 ? 'up' : 'dn'}${['', ' rare', ' rare top'][r]}" style="--i:${i};transform:translateX(${Math.max(24, Math.min(W - 24, x(c.at)))}px)" title="${esc(c.items.map(z => z.name).join('\n'))}">${pic(e)}${r === 2 ? window.SceneFx.crown() : ''}${n > 1 ? `<i>${n}</i>` : ''}<div><b>${esc(e.name)}</b><span>${r ? `${pct(e.pct)} · ` : ''}${n > 1 ? `${t('scene.more', { n: n - 1 })} · ` : ''}${clock(c.at)}</span></div></div>`;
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
      const n = events().length, r = n && rarest(events());
      html(q('.sc-tally'), n ? `<b>${t('scene.gained', { n })}</b>${t('scene.total', { n: s.ach.before + n, all: s.ach.total })}${
        r.pct == null ? '' : `<span class="sc-rarest${tier(r) ? ' gold' : ''}">${esc(t('scene.rarest', { name: r.name, p: pct(r.pct) }))}</span>`}` : '');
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

  // very rare: as many dots as players it takes to find one who has it; the gold one is you
  function dots(p) {
    const n = Math.min(1000, Math.round(100 / Math.max(p, .1))), cols = Math.min(n, 100), you = Math.round(n * .63), el = q('.sc-dots');
    el.style.setProperty('--cols', cols); el.classList.toggle('many', n > cols);
    el.innerHTML = Array.from({ length: n }, (_, i) => `<i${i === you ? ' class="you"' : ''} style="--n:${(i % cols) / cols}"></i>`).join('');
    return el.children[you];
  }
  // where an element's center is inside .sc-in, in its own (unscaled) pixels
  function center(el) {
    const a = el.getBoundingClientRect(), b = box.getBoundingClientRect(), k = b.width / box.offsetWidth;
    return { x: (a.x + a.width / 2 - b.x) / k, y: (a.y + a.height / 2 - b.y) / k };
  }
  const LIT = [420, 1300, 1900], STAY = [4600, 4600, 6200];          // ms by tier: the art is lit, then the medal stays
  function fill(e, more) {
    const r = tier(e), im = q('.sc-ach img'), what = q('.sc-what'), name = q('.sc-what b');
    im.className = e.icon ? '' : 'none'; im.src = e.icon || BLANK;
    name.textContent = e.name;
    q('.sc-what p').textContent = more ? t('scene.moreAch', { n: more }) : e.desc;
    q('.sc-pct').textContent = e.pct == null ? '' : e.pct < .1 ? t('scene.pctTiny', { p: pct(.1) })
      : r === 2 ? t('scene.pctTop', { n: Math.round(100 / e.pct) }) : t(r ? 'scene.pctRare' : 'scene.pct', { p: pct(e.pct) });
    root.dataset.tier = r;
    name.style.fontSize = '';
    if (r === 2) for (const px of [96, 80, 66, 54, 44]) if (what.offsetHeight > 236) name.style.fontSize = `${px}px`;   // a long title still fits beside the medal
    return r;
  }
  function effects(r, e) {
    if (getComputedStyle(root).visibility === 'hidden') return;      // collapsed or under the settings: nobody would see it
    const m = center(q('.sc-medal img')), size = [box.offsetWidth, box.offsetHeight], fx = q('.sc-fx');
    if (r === 1) window.SceneFx.sparks(fx, ...size, [{ at: 260, ...m, n: 70, speed: 620 }]);
    if (r === 2) window.SceneFx.sparks(fx, ...size, [
      { at: 1100, x: m.x, y: m.y - 112, n: 230, speed: 1050, embers: 5600 },       // the crown hits the medal
      { at: 2900, ...center(dots(e.pct)), n: 80, speed: 520 }]);
  }

  // new achievements: the art lights up, the big medal takes the clock's place, then drops onto the line
  async function flash() {
    if (busy === gen) return;
    const my = busy = gen;
    try {
      while (my === gen && s && !s.end && shown < events().length) {
        const list = events().slice(shown), upTo = shown + list.length, e = face(list), r = fill(e, list.length - 1);
        effects(r, e);                                 // measured before the entrance animations move things
        phase('flash'); root.classList.add('lit'); await wait(LIT[r]); root.classList.remove('lit');
        if (my !== gen) return;
        await wait(STAY[r]); if (my !== gen) return;
        const from = center(q('.sc-medal img')), size = q('.sc-medal img').offsetWidth;
        shown = upTo; phase('play'); draw();
        const all = clusters(PIN_GAP), i = all.findIndex(z => z.items.includes(e)), c = all[i], pin = q('.sc-pins').children[i]?.firstChild;
        if (pin) pin.animate([{ transform: `translate(${from.x - PAD - x(c.at)}px,${from.y - (box.offsetHeight - 76)}px) scale(${size / 48})` }, { transform: 'none' }], { duration: 900, easing: 'cubic-bezier(.5,0,.2,1)' });
        await wait(1100);
      }
    } finally { if (busy === my) busy = null; }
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
    window.SceneFx.stop(q('.sc-fx'));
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
