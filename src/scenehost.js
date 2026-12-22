'use strict';
// Second screen, main-process side: decides what the scene shows (running game or credits), adds art, achievements
// and the "where did you stop" note, and sends it to the window when something changed. Drawing is in scene.js.
const { createSessions } = require('./session');
const { createReader } = require('./achievements');
const { createRarity } = require('./rarity');
const { sceneLook } = require('./look');

// ctx(): { enabled, background, games, steam, user, lang }; send(view): to the window; notes, rarity: { load(), save(all) }
function createSceneHost({ ctx, send, notes: store, rarity }) {
  const sessions = createSessions(), readAchievements = createReader(), notes = store.load();
  let view = null, json = 'null', last = { running: null, ids: [] };

  const percentOf = createRarity({ store: rarity, onReady: () => update(last.running, last.ids) });

  function push(v) {
    const j = JSON.stringify(v);
    if (j === json) return;
    json = j; view = v; send(v);
  }
  function build(s, c) {
    const g = c.games.find(x => x.id === s.id) || {}, hero = g.hero || g.header || null, logo = g.logo || null;
    const got = c.user ? readAchievements({ steam: c.steam, user: c.user, app: s.id, since: s.since, lang: c.lang }) : null;
    const pct = got && percentOf(s.id);
    const ach = got && { ...got, events: got.events.map(({ key, ...e }) => ({ ...e, pct: pct(key) })) };
    return { ...s, name: g.name || null, hero, logo, ...sceneLook({ hero, logo }), ach, note: notes[s.id]?.text || '' };
  }
  // running: { id, since } of the game being played or null; ids: everything that runs
  function update(running, ids, now = Date.now()) {
    last = { running, ids };
    const c = ctx(), s = sessions.tick({ now, running, ids, background: c.background });
    push(s && c.enabled ? build(s, c) : null);
  }
  const dismiss = () => { sessions.dismiss(); update(last.running, last.ids); };
  return {
    update, dismiss,
    clear() { sessions.reset(); last = { running: null, ids: [] }; push(null); },
    view: () => view,
    note(id, text) {
      if (!Number.isInteger(id) || typeof text !== 'string') return;
      const v = text.trim().slice(0, 200);
      if (v) { notes[id] = { text: v, at: Date.now() }; store.save(notes); }
      dismiss();
    },
  };
}

module.exports = { createSceneHost };
