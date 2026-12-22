'use strict';
// Effects for rare achievements on the second screen: the crown (very rare only) and sparks. They run only while a flash is shown.
window.SceneFx = (() => {
  // The gradients live in the big crown; the small ones on the line refer to them by id, so the big one must stay on the page.
  const DEFS = '<defs><linearGradient id="scr-G" x2="0" y2="1"><stop offset="0" stop-color="#ffeeb0"/><stop offset="0.4" stop-color="#f6c750"/><stop offset="0.75" stop-color="#d99a28"/>' +
    '<stop offset="1" stop-color="#a8690f"/></linearGradient><linearGradient id="scr-Bk" x2="0" y2="1"><stop offset="0" stop-color="#c98f2c"/>' +
    '<stop offset="1" stop-color="#5e3a08"/></linearGradient><linearGradient id="scr-Cyl" x2="1" y2="0"><stop offset="0" stop-color="#3a2000" stop-opacity="0.62"/>' +
    '<stop offset="0.16" stop-color="#3a2000" stop-opacity="0.1"/><stop offset="0.3" stop-color="#fffbe6" stop-opacity="0.55"/>' +
    '<stop offset="0.42" stop-color="#fffbe6" stop-opacity="0"/><stop offset="0.7" stop-color="#3a2000" stop-opacity="0.08"/>' +
    '<stop offset="0.8" stop-color="#fffbe6" stop-opacity="0.28"/><stop offset="0.88" stop-color="#3a2000" stop-opacity="0.15"/>' +
    '<stop offset="1" stop-color="#3a2000" stop-opacity="0.66"/></linearGradient><linearGradient id="scr-Bnd" x2="0" y2="1"><stop offset="0" stop-color="#ffe9a6"/>' +
    '<stop offset="0.22" stop-color="#eab040"/><stop offset="0.6" stop-color="#c98620"/><stop offset="1" stop-color="#8a540a"/></linearGradient>' +
    '<linearGradient id="scr-Sh" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.9"/>' +
    '<stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><radialGradient id="scr-Bez" cx=".38" cy=".3" r=".8"><stop offset="0" stop-color="#fff0b8"/>' +
    '<stop offset="0.6" stop-color="#d99a28"/><stop offset="1" stop-color="#7d4c0a"/></radialGradient><radialGradient id="scr-Prl" cx=".38" cy=".3" r=".8">' +
    '<stop offset="0" stop-color="#ffffff"/><stop offset="0.45" stop-color="#ffeec4"/><stop offset="0.8" stop-color="#e2b45a"/>' +
    '<stop offset="1" stop-color="#a06a18"/></radialGradient><radialGradient id="scr-R" cx=".38" cy=".3" r=".8"><stop offset="0" stop-color="#ff8fa0"/>' +
    '<stop offset="0.35" stop-color="#e3203f"/><stop offset="0.75" stop-color="#8c0a22"/><stop offset="1" stop-color="#d8294a"/></radialGradient>' +
    '<radialGradient id="scr-B" cx=".38" cy=".3" r=".8"><stop offset="0" stop-color="#a8dcff"/><stop offset="0.35" stop-color="#2f7fe0"/>' +
    '<stop offset="0.75" stop-color="#0d2f7c"/><stop offset="1" stop-color="#3f8fe6"/></radialGradient><clipPath id="scr-Clip">' +
    '<path d="M30 93 13 42Q28 63 43 67L56 27Q66 56 78 62L100 10 122 62Q134 56 144 27L157 67Q172 63 187 42L170 93Q100 113 30 93Z"/>' +
    '<path d="M27 91Q100 112 173 91L170 111Q100 133 30 111Z"/></clipPath></defs>';
  const BODY = '<path d="M38 88 34 47 60 66 77 33 100 62 123 33 140 66 166 47 162 88Q100 72 38 88Z" fill="url(#scr-Bk)" stroke="#4a2c04" stroke-width="1"/>' +
    '<path d="M30 93 13 42Q28 63 43 67L56 27Q66 56 78 62L100 10 122 62Q134 56 144 27L157 67Q172 63 187 42L170 93Q100 113 30 93Z" fill="url(#scr-G)"/>' +
    '<path d="M13 42 30 64 36 95Z" fill="#6b3d02" opacity=".3"/><path d="M56 27 78 62 62 100Z" fill="#6b3d02" opacity=".3"/>' +
    '<path d="M100 10 122 62 100 103Z" fill="#6b3d02" opacity=".3"/><path d="M144 27 157 67 140 100Z" fill="#6b3d02" opacity=".3"/>' +
    '<path d="M187 42 170 93 168 94Z" fill="#6b3d02" opacity=".3"/>' +
    '<path d="M30 93 13 42Q28 63 43 67L56 27Q66 56 78 62L100 10 122 62Q134 56 144 27L157 67Q172 63 187 42L170 93Q100 113 30 93Z" fill="url(#scr-Cyl)"/>' +
    '<path d="M13 42Q28 63 43 67L56 27Q66 56 78 62L100 10 122 62Q134 56 144 27L157 67Q172 63 187 42" fill="none" stroke="#fff6d2" stroke-width="1.6" stroke-linejoin="round" opacity=".9"/>' +
    '<path d="M27 91Q100 112 173 91L170 111Q100 133 30 111Z" fill="url(#scr-Bnd)"/><path d="M27 91Q100 112 173 91L170 111Q100 133 30 111Z" fill="url(#scr-Cyl)"/>' +
    '<path d="M27 91Q100 112 173 91M30 111Q100 133 170 111" fill="none" stroke="#ffefb8" stroke-width="2.2" stroke-linecap="round"/>' +
    '<path d="M28 94Q100 115 172 94M30 108Q100 130 170 108" fill="none" stroke="#6b3d02" stroke-width="1" opacity=".65"/>' +
    '<ellipse cx="100" cy="76" rx="10.2" ry="13.2" fill="url(#scr-Bez)" stroke="#6b430a" stroke-width=".7"/><ellipse cx="100" cy="76" rx="8" ry="11" fill="url(#scr-R)"/>' +
    '<path d="M95.6 72.15h8.8l2.4 5.5-6.8 7.699999999999999-6.8-7.699999999999999Z" fill="#fff" opacity=".16"/>' +
    '<ellipse cx="97.44" cy="71.05" rx="2.72" ry="2.2" fill="#fff" opacity=".8"/>' +
    '<ellipse cx="100" cy="112" rx="10.2" ry="8.4" fill="url(#scr-Bez)" stroke="#6b430a" stroke-width=".7"/><ellipse cx="100" cy="112" rx="8" ry="6.2" fill="url(#scr-B)"/>' +
    '<path d="M95.6 109.83h8.8l2.4 3.1-6.8 4.34-6.8-4.34Z" fill="#fff" opacity=".16"/>' +
    '<ellipse cx="97.44" cy="109.21" rx="2.72" ry="1.2400000000000002" fill="#fff" opacity=".8"/>' +
    '<ellipse cx="67" cy="109.5" rx="7.8" ry="7.4" fill="url(#scr-Bez)" stroke="#6b430a" stroke-width=".7"/><ellipse cx="67" cy="109.5" rx="5.6" ry="5.2" fill="url(#scr-R)"/>' +
    '<path d="M63.92 107.68h6.16l1.68 2.6-4.76 3.6399999999999997-4.76-3.6399999999999997Z" fill="#fff" opacity=".16"/>' +
    '<ellipse cx="65.208" cy="107.16" rx="1.904" ry="1.04" fill="#fff" opacity=".8"/>' +
    '<ellipse cx="133" cy="109.5" rx="7.8" ry="7.4" fill="url(#scr-Bez)" stroke="#6b430a" stroke-width=".7"/>' +
    '<ellipse cx="133" cy="109.5" rx="5.6" ry="5.2" fill="url(#scr-R)"/>' +
    '<path d="M129.92 107.68h6.16l1.68 2.6-4.76 3.6399999999999997-4.76-3.6399999999999997Z" fill="#fff" opacity=".16"/>' +
    '<ellipse cx="131.208" cy="107.16" rx="1.904" ry="1.04" fill="#fff" opacity=".8"/>' +
    '<ellipse cx="43" cy="104.5" rx="6.2" ry="6.6000000000000005" fill="url(#scr-Bez)" stroke="#6b430a" stroke-width=".7"/>' +
    '<ellipse cx="43" cy="104.5" rx="4" ry="4.4" fill="url(#scr-B)"/><path d="M40.8 102.96h4.4l1.2 2.2-3.4 3.08-3.4-3.08Z" fill="#fff" opacity=".16"/>' +
    '<ellipse cx="41.72" cy="102.52" rx="1.36" ry="0.8800000000000001" fill="#fff" opacity=".8"/>' +
    '<ellipse cx="157" cy="104.5" rx="6.2" ry="6.6000000000000005" fill="url(#scr-Bez)" stroke="#6b430a" stroke-width=".7"/>' +
    '<ellipse cx="157" cy="104.5" rx="4" ry="4.4" fill="url(#scr-B)"/><path d="M154.8 102.96h4.4l1.2 2.2-3.4 3.08-3.4-3.08Z" fill="#fff" opacity=".16"/>' +
    '<ellipse cx="155.72" cy="102.52" rx="1.36" ry="0.8800000000000001" fill="#fff" opacity=".8"/>' +
    '<circle cx="13" cy="38" r="6" fill="url(#scr-Prl)" stroke="#8a5a14" stroke-width=".8"/>' +
    '<circle cx="56" cy="22" r="7" fill="url(#scr-Prl)" stroke="#8a5a14" stroke-width=".8"/>' +
    '<circle cx="100" cy="9" r="8" fill="url(#scr-Prl)" stroke="#8a5a14" stroke-width=".8"/>' +
    '<circle cx="144" cy="22" r="7" fill="url(#scr-Prl)" stroke="#8a5a14" stroke-width=".8"/>' +
    '<circle cx="187" cy="38" r="6" fill="url(#scr-Prl)" stroke="#8a5a14" stroke-width=".8"/><g clip-path="url(#scr-Clip)">' +
    '<path class="glint" d="M-60 0h26l-34 134h-26Z" fill="url(#scr-Sh)"/></g>' +
    '<path class="star" style="animation-delay:1.9s;transform-origin:97px 70px" d="M97 53Q98.53 68.47 114 70 98.53 71.53 97 87 95.47 71.53 80 70 95.47 68.47 97 53Z" fill="#fff"/>' +
    '<path class="star" style="animation-delay:2.7s;transform-origin:142px 19px" d="M142 5Q143.26 17.74 156 19 143.26 20.26 142 33 140.74 20.26 128 19 140.74 17.74 142 5Z" fill="#fff"/>' +
    '<path class="star" style="animation-delay:3.4s;transform-origin:65px 107px" d="M65 96Q65.99 106.01 76 107 65.99 107.99 65 118 64.01 107.99 54 107 64.01 106.01 65 96Z" fill="#fff"/>' +
    '<path class="star" style="animation-delay:4.2s;transform-origin:54px 19px" d="M54 7Q55.08 17.92 66 19 55.08 20.08 54 31 52.92 20.08 42 19 52.92 17.92 54 7Z" fill="#fff"/>';
  const crown = big => `<svg class="sc-crown" viewBox="0 0 200 134" aria-hidden="true">${big ? DEFS : ''}${BODY}</svg>`;

  const CALM = matchMedia('(prefers-reduced-motion: reduce)');
  const rnd = (a, b) => a + Math.random() * (b - a);
  let run = 0;
  function burst(out, { x, y, n, speed }) {
    for (let i = 0; i < n; i++) {
      const a = rnd(0, Math.PI * 2), v = speed * Math.sqrt(rnd(.03, 1));
      out.push({ x, y, vx: Math.cos(a) * v * 1.5, vy: Math.sin(a) * v - speed * .3, g: 620, drag: 1.5, life: rnd(.7, 1.9), age: 0, w: rnd(1.4, 3.6), hue: rnd(38, 50) });
    }
  }
  const ember = (w, h) => ({ x: rnd(0, w), y: h + 8, vx: rnd(-14, 14), vy: rnd(-130, -50), g: -8, drag: .05, life: rnd(2, 4), age: 0, w: rnd(1.2, 3), hue: rnd(36, 48), dot: true });
  // moves one spark and draws it; false = burnt out
  function spark(cx, p, dt) {
    if (p.age > p.life) return false;
    const d = Math.exp(-p.drag * dt);
    p.vx *= d; p.vy = p.vy * d + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    cx.strokeStyle = `hsla(${p.hue},96%,${p.age < .25 ? 86 : 64}%,${(1 - p.age / p.life) ** .7})`; cx.lineWidth = p.w;
    cx.beginPath(); cx.moveTo(p.x, p.y);
    if (p.dot) cx.lineTo(p.x + .1, p.y); else cx.lineTo(p.x - p.vx * .035, p.y - p.vy * .035);
    cx.stroke();
    return true;
  }
  // plan: [{ at (ms), x, y, n, speed, embers (ms of slow lights rising from below) }], in order of time
  function sparks(canvas, w, h, plan) {
    stop(canvas);
    if (CALM.matches) return;
    canvas.width = w; canvas.height = h;
    const cx = canvas.getContext('2d'), id = run, todo = [...plan], t0 = performance.now();
    let live = [], last = t0, emberEnd = 0;
    cx.globalCompositeOperation = 'lighter'; cx.lineCap = 'round';
    const step = now => {
      if (id !== run) return;
      if (now - last > 1000) { stop(canvas); return; }     // the widget was covered: no late fireworks when it shows again
      // sparks age in real time, so dropped frames next to a heavy game do not make the show longer; only the step is limited
      const real = Math.max(0, now - last) / 1000, dt = Math.min(.04, real), t = now - t0; last = now;
      while (todo.length && todo[0].at <= t) { const b = todo.shift(); burst(live, b); if (b.embers) emberEnd = b.at + b.embers; }
      if (t < emberEnd && Math.random() < dt * 42) live.push(ember(w, h));
      cx.clearRect(0, 0, w, h);
      live = live.filter(p => { p.age += real; return spark(cx, p, dt); });
      if (todo.length || live.length || t < emberEnd) requestAnimationFrame(step); else stop(canvas);
    };
    requestAnimationFrame(step);
  }
  // no canvas memory is kept between flashes
  function stop(canvas) { run++; canvas.width = canvas.height = 0; }
  return { crown, sparks, stop };
})();
