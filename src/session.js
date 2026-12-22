'use strict';
// One play session for the "second screen": it starts with the game and, once the game is closed, stays as credits.
const MIN = 60e3;
const SHORT_MS = 5 * MIN;        // shorter sessions get no credits
const CREDITS_MS = 10 * MIN;     // credits leave by themselves after this long

// Several games may run at once. The scene belongs to the last one started that is not marked as background.
function pickMain(ids, { background = [], prev = null, prevIds = [], last = 0 } = {}) {
  const fg = ids.filter(id => !background.includes(id));
  const fresh = fg.filter(id => !prevIds.includes(id));
  if (fresh.length) return fresh.includes(last) ? last : fresh[0];
  if (fg.includes(prev)) return prev;
  return fg.includes(last) ? last : fg[0] ?? null;
}

function createSessions() {
  let cur = null;                // { id, since, end }
  return {
    // running: { id, since } or null; returns the session to show or null
    tick({ now, running, background = [] }) {
      if (running) {
        if (!cur || cur.id !== running.id || cur.end) cur = { id: running.id, since: running.since, end: null };
      } else if (cur && background.includes(cur.id)) cur = null;      // just marked as background: no credits for it
      else if (cur && !cur.end) cur = now - cur.since >= SHORT_MS ? { ...cur, end: now } : null;
      else if (cur && now - cur.end >= CREDITS_MS) cur = null;
      return cur;
    },
    dismiss() { if (cur && cur.end) cur = null; },
  };
}

module.exports = { pickMain, createSessions, SHORT_MS, CREDITS_MS };
