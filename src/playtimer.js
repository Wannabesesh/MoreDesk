'use strict';
// Reminders for PLAY: "time to take a break", plus hourly water and stretch nudges. They only remind:
// the game is never touched. A session is time spent in games; a pause of BREAK_MS without a game ends it.

const MIN = 60e3;
const BREAK_MS = 15 * MIN;       // this long without a game = a real break, the count starts over
const WARN_MS = 10 * MIN;        // heads-up this long before the limit
const REPEAT_MS = 10 * MIN;      // still playing after "time is up": remind again this often
const MAX_STEP = 30e3;           // polls come every 5 s; a bigger gap is sleep/hibernation, not play
// hourly nudges, half an hour apart so they never arrive together
const NUDGES = { water: { at: 30 * MIN, every: 60 * MIN }, stretch: { at: 60 * MIN, every: 60 * MIN } };

function createPlayTimer() {
  let played = 0, lastTick = null, lastRunning = false, idleSince = null;
  let limitSeen, warned = false, nextUp = Infinity;

  const arm = L => { warned = played >= L - WARN_MS; nextUp = L; };
  // how many times each nudge is due by now; it fires when the count goes up
  const due = k => played >= NUDGES[k].at ? Math.floor((played - NUDGES[k].at) / NUDGES[k].every) : -1;
  const seen = Object.fromEntries(Object.keys(NUDGES).map(k => [k, -1]));

  return {
    tick({ now, running, since, limitMin = 0, nudges = {} }) {
      const first = lastTick === null;
      const L = limitMin > 0 ? limitMin * MIN : 0;
      if (running) {
        if (lastTick === null && since && since < now) played += Math.min(now - since, 24 * 60 * MIN); // started mid-game
        else if (lastTick !== null) played += Math.min(Math.max(0, now - lastTick), MAX_STEP);
        idleSince = null;
      } else {
        if (idleSince === null) idleSince = lastRunning && lastTick !== null ? lastTick : now;
        if (now - idleSince >= BREAK_MS && played) { played = 0; for (const k in seen) seen[k] = -1; if (L) arm(L); }
      }
      lastTick = now; lastRunning = !!running;

      if (limitSeen !== limitMin) { limitSeen = limitMin; if (L) arm(L); }

      let event = null;
      if (L && running) {
        if (played >= nextUp) {
          event = 'up'; warned = true;
          // keep the 10-minute rhythm; if the limit was set long after it passed, count from now
          nextUp = (played - nextUp > MAX_STEP ? played : nextUp) + REPEAT_MS;
        }
        else if (!warned && L > WARN_MS && played >= L - WARN_MS) { event = 'warn'; warned = true; }
      }
      const out = [];
      for (const k in NUDGES) {
        const n = due(k);
        if (n > seen[k]) { if (running && nudges[k] && !first) out.push(k); seen[k] = n; }   // first tick: no backlog
      }
      return { event, nudges: out, playedMs: played, leftMs: L ? Math.max(0, L - played) : null };
    },
  };
}

// a random phrase index, never the same as the last one
function pickPhrase(n, last, rnd = Math.random) {
  if (last >= 0 && last < n && n > 1) { const k = Math.floor(rnd() * (n - 1)); return k >= last ? k + 1 : k; }
  return Math.floor(rnd() * n);
}

module.exports = { createPlayTimer, pickPhrase, BREAK_MS, WARN_MS, REPEAT_MS, NUDGES };
