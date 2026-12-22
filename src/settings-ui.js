'use strict';
// Settings panel and the first-run wizard. Every change is applied right away (no "Save" button).
window.SettingsUI = (() => {
  const t = (k, v) => window.I18N.t(k, v);
  const el = (...a) => window.h(...a);
  const COUNTRIES = ['us', 'gb', 'de', 'fr', 'es', 'it', 'pl', 'nl', 'se', 'tr', 'br', 'mx', 'ar', 'ca', 'au', 'in', 'jp', 'kr', 'cn',
    'ru', 'ua', 'kz', 'by', 'uz', 'ge', 'am', 'az'];
  const STORE_LANGS = [['english', 'English'], ['russian', 'Русский'], ['ukrainian', 'Українська'], ['german', 'Deutsch'], ['french', 'Français'],
    ['spanish', 'Español'], ['polish', 'Polski'], ['turkish', 'Türkçe'], ['brazilian', 'Português (BR)'], ['japanese', '日本語'],
    ['koreana', '한국어'], ['schinese', '简体中文']];
  const LINKS = { github: 'https://github.com/Wannabesesh/MoreDesk', paypal: 'https://paypal.me/wannabesesh' };

  let pub = null, box = null, tab = 'general', wiz = -1, updateVer = null;
  const S = () => pub.settings;
  const set = patch => window.desk.setSettings(patch).then(p => { pub = p; render(); });

  // ---------- small controls ----------
  const seg = (opts, value, onPick) => el('div', { class: 'sseg' },
    opts.map(([v, label]) => el('button', { class: v === value ? 'on' : '', onclick: () => v !== value && onPick(v) }, label)));
  const toggle = (on, label, onChange, hint, disabled) => el('label', { class: 'stog' + (disabled ? ' off' : '') },
    el('input', { type: 'checkbox', ...(on ? { checked: '' } : {}), ...(disabled ? { disabled: '' } : {}), onchange: e => onChange(e.target.checked) }),
    el('span', { class: 'sw' }), el('span', {}, el('b', {}, label), hint ? el('small', {}, hint) : null));
  const row = (label, ...ctl) => el('div', { class: 'srow' }, el('div', { class: 'slabel' }, label), el('div', { class: 'sctl' }, ...ctl));
  const select = (opts, value, onPick) => el('select', { class: 'ssel', onchange: e => onPick(e.target.value) },
    opts.map(([v, label]) => el('option', { value: v, ...(v === value ? { selected: '' } : {}) }, label)));
  const regionName = cc => { try { return new Intl.DisplayNames([window.I18N.lang()], { type: 'region' }).of(cc.toUpperCase()); } catch { return cc.toUpperCase(); } };

  // ---------- blocks shared by the tabs and the wizard ----------
  const langCtl = () => seg([['en', 'English'], ['ru', 'Русский']], S().lang, v => {
    // switching the UI language also moves the store language, unless the user picked a third one
    const l = ['english', 'russian'].includes(S().steam.l) ? (v === 'ru' ? 'russian' : 'english') : S().steam.l;
    set({ lang: v, steam: { l } });
  });
  const modesCtl = () => el('div', { class: 'schips' }, ['game', 'dev', 'play'].map(m => {
    const on = S().modes[m] !== false, last = on && Object.values(S().modes).filter(Boolean).length === 1;
    return el('button', { class: 'schip' + (on ? ' on' : ''), title: last ? '' : null,
      onclick: () => { if (!last) set({ modes: { [m]: !on } }); } }, m.toUpperCase());
  }));
  const displayCtl = () => el('div', { class: 'sdisp' }, pub.displays.map(d => el('button', {
    class: 'sdbtn' + (d.active ? ' on' : ''), style: `aspect-ratio:${d.w}/${d.h}`, onclick: () => set({ display: d.id }),
  }, el('b', {}, d.n), el('small', {}, `${d.w}×${d.h}`), d.primary ? el('i', {}, t('set.primary')) : null)));
  const steamStatus = () => pub.steam
    ? el('div', { class: 'sstat ok' }, el('i'), t('set.steamFound', { path: pub.steam.path }))
    : el('div', { class: 'sstat' }, el('i'), t('set.steamMissing'));
  let pickError = false;
  const rescanBtn = () => el('div', { class: 'sbtns' },
    el('button', { class: 'sbtn', onclick: () => window.desk.rescanSteam().then(p => { pub = p; pickError = false; render(); }) }, t('set.rescan')),
    el('button', { class: 'sbtn', onclick: () => window.desk.pickSteam().then(p => { pickError = !!p.pickError; pub = p; render(); }) }, t('set.pickSteam')),
    pickError ? el('small', { class: 'shint warn' }, t('set.pickSteamBad')) : null);
  const accountCtl = () => pub.steam && pub.steam.users.length > 1
    ? row(t('set.account'), select(pub.steam.users.map(u => [u.accountId, u.persona ? `${u.persona} (${u.name})` : u.name]), pub.steam.account,
      v => set({ steam: { accountId: v } })))
    : pub.steam && pub.steam.users[0] ? row(t('set.account'), el('div', { class: 'sval' }, pub.steam.users[0].persona || pub.steam.users[0].name)) : null;
  const regionCtl = () => {
    const list = [...new Set([S().steam.cc, ...COUNTRIES])].map(c => [c, regionName(c)]).sort((a, b) => a[1].localeCompare(b[1]));
    return [
      row(t('set.region'), select(list, S().steam.cc, v => set({ steam: { cc: v } })), el('small', { class: 'shint' }, t('set.regionHint'))),
      row(t('set.storeLang'), select(STORE_LANGS, S().steam.l, v => set({ steam: { l: v } }))),
    ];
  };
  const trailersCtl = () => [seg([[0, t('set.trailersOff')], [480, '480p'], [720, '720p'], [1080, '1080p']], S().trailers, v => set({ trailers: v })),
    el('small', { class: 'shint' }, t('set.trailersHint'))];
  const adultCtl = () => toggle(S().adultTrailers, t('set.adult'), v => set({ adultTrailers: v }), t('set.adultHint'));
  const hotkeyCtl = () => {
    const k = S().hotkey, fail = k !== 'off' && !pub.hotkeyActive;
    return [seg([['win+g', t('set.hkWinG')], ['ctrl+alt+g', t('set.hkCtrlAltG')], ['off', t('set.hkOff')]], k, v => set({ hotkey: v })),
      fail ? el('small', { class: 'shint warn' }, t('set.hkFail')) : null];
  };

  // break reminder after this much play: off, 1, 1.5, 2, 3 hours
  const limitCtl = () => {
    const h = n => t('time.h', { n: n.toLocaleString(window.I18N.locale()) });
    return [seg([[0, t('set.playLimitOff')], [60, h(1)], [90, h(1.5)], [120, h(2)], [180, h(3)]], S().playLimit, v => set({ playLimit: v })),
      el('small', { class: 'shint' }, t('set.playLimitHint'))];
  };

  // ---------- tabs ----------
  function general() {
    const op = S().opacity;
    return [
      row(t('set.language'), langCtl()),
      row(t('set.modes'), modesCtl(), el('small', { class: 'shint' }, t('set.modesHint'))),
      row(t('set.opacity'), el('div', { class: 'srange' },
        el('input', { type: 'range', min: '0.2', max: '1', step: '0.01', value: String(op),
          oninput: e => { window.setOpacity(+e.target.value); e.target.nextSibling.textContent = `${Math.round(e.target.value * 100)}%`; },
          onchange: e => set({ opacity: +e.target.value }) }),
        el('output', {}, `${Math.round(op * 100)}%`))),
      row(t('set.display'), displayCtl()),
      row(t('set.hotkey'), ...hotkeyCtl()),
      S().modes.play ? row(t('set.scene'), toggle(S().scene !== false, t('set.sceneOn'), v => set({ scene: v }), t('set.sceneHint'))) : null,
      S().modes.play ? row(t('set.playLimit'), ...limitCtl()) : null,
      S().modes.play ? row(t('set.nudges'), el('div', { class: 'stogs' },
        toggle(S().nudges.water, t('set.nudgeWater'), v => set({ nudges: { ...S().nudges, water: v } })),
        toggle(S().nudges.stretch, t('set.nudgeStretch'), v => set({ nudges: { ...S().nudges, stretch: v } }))),
        el('small', { class: 'shint' }, t('set.nudgesHint'))) : null,
      row('', toggle(S().autostart, t('set.autostart'), v => set({ autostart: v }), pub.packaged ? null : t('set.autostartDev'), !pub.packaged)),
      row(t('set.position'), el('div', { class: 'sbtns' },
        el('button', { class: 'sbtn', onclick: () => window.desk.resetPosition() }, t('set.resetPos')),
        el('button', { class: 'sbtn', onclick: () => window.desk.fitWidth() }, t('top.fit')),
        el('button', { class: 'sbtn danger', onclick: () => window.desk.quit() }, t('set.quit'))),
        el('small', { class: 'shint' }, t('set.dragHint'))),
    ];
  }
  function steam() {
    return [
      row('Steam', steamStatus(), rescanBtn()),
      accountCtl(),
      ...regionCtl(),
      row(t('set.trailers'), ...trailersCtl()),
      row('', adultCtl()),
    ];
  }
  function feedList(feeds) {
    const lang = S().lang, choice = S().sources;
    const on = f => typeof choice[f.id] === 'boolean' ? choice[f.id] : f.lang === lang || f.lang === 'any';
    return el('div', { class: 'sfeeds' }, feeds.map(f => el('label', {},
      el('input', { type: 'checkbox', ...(on(f) ? { checked: '' } : {}), onchange: e => set({ sources: { ...choice, [f.id]: e.target.checked } }) }),
      el('span', {}, f.name), el('em', {}, f.lang === 'any' ? '' : f.lang.toUpperCase()))));
  }
  function sourcesTab() {
    return [row(t('set.gameFeeds'), feedList(pub.feeds.game)), row(t('set.devFeeds'), feedList(pub.feeds.dev))];
  }
  function about() {
    return [
      el('div', { class: 'sabout' },
        el('div', { class: 'slogo' }, el('span', { class: 'mark' }), 'MOREDESK'),
        el('div', { class: 'sver' }, t('set.version', { v: pub.version })),
        updateVer ? el('button', { class: 'sbtn acc', onclick: () => window.desk.installUpdate() }, `${t('set.updateReady', { v: updateVer })} · ${t('set.restart')}`) : null,
        el('p', {}, t('set.madeBy')),
        el('p', { class: 'dim' }, t('set.privacy')),
        el('div', { class: 'sbtns' },
          el('button', { class: 'sbtn', onclick: () => window.desk.open(LINKS.github) }, t('set.github')),
          el('button', { class: 'sbtn acc', onclick: () => window.desk.open(LINKS.paypal) }, t('set.support')))),
    ];
  }

  // ---------- wizard ----------
  const STEPS = [
    () => [el('h2', {}, t('wiz.welcome')), el('p', { class: 'slead' }, t('wiz.welcomeText')), row(t('set.language'), langCtl())],
    () => [el('h2', {}, t('wiz.stepSteam')), row('Steam', steamStatus(), pub.steam ? null : rescanBtn()), accountCtl()],
    () => [el('h2', {}, t('wiz.stepRegion')), ...regionCtl(), row('', adultCtl())],
    () => [el('h2', {}, t('wiz.stepScreen')), row(t('set.display'), displayCtl()), row(t('set.modes'), modesCtl(), el('small', { class: 'shint' }, t('set.modesHint')))],
    () => [el('h2', {}, t('wiz.finish')), el('p', { class: 'slead' }, t('wiz.finishText'))],
  ];
  function finishWizard() { close(); }

  // ---------- frame ----------
  function render() {
    if (!box || box.hidden || !pub) return;
    if (wiz >= 0) {
      const last = wiz === STEPS.length - 1;
      box.className = 'settings wizard';
      box.replaceChildren(
        el('div', { class: 'swiz' },
          el('div', { class: 'sdots' }, STEPS.map((_, i) => el('i', { class: i === wiz ? 'on' : i < wiz ? 'done' : '' }))),
          el('div', { class: 'sbody' }, STEPS[wiz]()),
          el('div', { class: 'sfoot' },
            !last ? el('button', { class: 'sbtn ghost', onclick: finishWizard }, t('wiz.skip')) : el('span'),
            el('div', { class: 'sbtns' },
              wiz > 0 ? el('button', { class: 'sbtn', onclick: () => { wiz--; render(); } }, t('wiz.back')) : null,
              el('button', { class: 'sbtn acc', onclick: () => { if (last) finishWizard(); else { wiz++; render(); } } }, last ? t('wiz.done') : t('wiz.next'))))));
      return;
    }
    const TABS = [['general', 'set.general', general], ['steam', 'set.steam', steam], ['sources', 'set.sources', sourcesTab], ['about', 'set.about', about]];
    const cur = TABS.find(x => x[0] === tab) || TABS[0];
    const scroll = box.querySelector('.sbody')?.scrollTop || 0;
    box.className = 'settings';
    box.replaceChildren(
      el('nav', { class: 'snav' },
        el('div', { class: 'stitle' }, t('set.title')),
        TABS.map(([id, key]) => el('button', { class: id === cur[0] ? 'on' : '', onclick: () => { tab = id; render(); box.querySelector('.sbody').scrollTop = 0; } },
          t(key), id === 'about' && updateVer ? el('i', { class: 'sdot' }) : null)),
        el('button', { class: 'sclose', title: t('set.close'), onclick: close }, '✕')),
      el('div', { class: 'sbody' }, cur[2]()));
    box.querySelector('.sbody').scrollTop = scroll;
  }
  function openPanel() { box.hidden = false; document.body.classList.add('settings-open'); render(); }
  function close() {
    if (!box) return;
    if (wiz >= 0) { wiz = -1; window.desk.setSettings({ firstRun: false }); }   // closing the setup any way = skipping it
    box.hidden = true; document.body.classList.remove('settings-open'); window.desk.lower?.(); }

  document.addEventListener('keydown', e => { if (e.key === 'Escape' && box && !box.hidden && wiz < 0) close(); });

  return {
    init(p) { pub = p; box = document.getElementById('settings'); },
    update(p) { pub = p; render(); },
    toggle() { if (box.hidden) { wiz = -1; openPanel(); } else close(); },
    open() { if (wiz < 0) openPanel(); },
    close,
    wizard() { wiz = 0; openPanel(); },
    updateReady(v) { updateVer = v; document.getElementById('btnSettings')?.classList.add('has-dot'); render(); },
  };
})();
