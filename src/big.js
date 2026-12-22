'use strict';
// Big mode: a full-screen window with the same PLAY launcher. Same data events as the widget.
(async () => {
  const $ = id => document.getElementById(id);
  const { t } = window.I18N;
  const init = await window.desk.init();
  const locale = window.I18N.locale;
  const status = () => { $('status').textContent = t('play.bigStatus', { n: Play.count() }); };
  const statics = () => {
    document.documentElement.lang = window.I18N.lang();
    $('bigHint').innerHTML = t('play.bigHint');
    status(); tick();
  };
  const tick = () => {
    const d = new Date();
    $('time').textContent = d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
    $('date').textContent = d.toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' });
  };

  window.I18N.setLang(init.settings.lang);
  Play.setBackground(init.settings.background);
  const onSteam = st => { document.body.classList.toggle('ingame', !!st?.running); Play.setSteamState(st); };
  Play.update(init.cache.steamlib?.data);
  Play.setNews(init.cache.mygames?.data?.news);
  onSteam(init.steamState);
  window.desk.onSteamState(onSteam);
  window.desk.onData((k, v) => {
    if (v.same) return;
    if (k === 'steamlib') { Play.update(v.data); status(); }
    else if (k === 'mygames') Play.setNews(v.data?.news);
  });
  window.desk.onSettings(pub => {
    const before = window.I18N.lang();
    window.I18N.setLang(pub.settings.lang);
    Play.setBackground(pub.settings.background);
    if (before !== pub.settings.lang) { statics(); Play.relang(); }
  });
  Play.show();
  statics();
  setInterval(tick, 10000);
})();
