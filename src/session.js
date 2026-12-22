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
    // running: { id, since } of the game being played or null; ids: everything that runs; returns the session to show or null
    tick({ now, running, ids = running ? [running.id] : [], background = [] }) {
      if (cur && background.includes(cur.id)) cur = null;             // just marked as background: no credits for it
      if (cur && !cur.end && !ids.includes(cur.id)) cur = now - cur.since >= SHORT_MS ? { ...cur, end: now } : null;
      // credits leave after a while or when a game is started; one that was running all along waits for them
      if (cur?.end && (now - cur.end >= CREDITS_MS || running?.since >= cur.end)) cur = null;
      if (running && !cur?.end && cur?.id !== running.id) cur = { id: running.id, since: running.since, end: null };
      return cur;
    },
    dismiss() { if (cur?.end) cur = null; },
    reset() { cur = null; },
  };
}

module.exports = { pickMain, createSessions, SHORT_MS, CREDITS_MS };
