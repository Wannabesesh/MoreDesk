'use strict';
// Fills the reminder (break, water, stretch) from the query string. Text only (textContent), nothing is parsed as HTML.
(() => {
  const p = new URLSearchParams(location.search);
  const set = (id, v) => { document.getElementById(id).textContent = v || ''; };
  set('ttl', p.get('title'));
  set('body', p.get('body'));
  set('foot', p.get('foot'));
  const box = document.getElementById('toast');
  const kind = p.get('kind');
  box.classList.add(['warn', 'up', 'water', 'stretch'].includes(kind) ? kind : 'up');
  const ms = Math.max(1000, +p.get('ms') || 12000);
  document.getElementById('bar').style.animationDuration = ms + 'ms';
  requestAnimationFrame(() => box.classList.add('in'));
  setTimeout(() => box.classList.remove('in'), ms - 450);
})();
