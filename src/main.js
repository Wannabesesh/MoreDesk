'use strict';
const { app, BrowserWindow, ipcMain, shell, screen, nativeImage, globalShortcut, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const sources = require('./sources');
const dev = require('./devsources');
const Settings = require('./settings');
const { detectSteam } = require('./steamenv');
const { isExternalAllowed, isOwnPage, inDir } = require('./urls');
const I18N = require('./i18n');

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
app.setAppUserModelId('com.wannabesesh.moredesk');

const SETTINGS_FILE = path.join(app.getPath('userData'), 'settings.json');
const CACHE_FILE = path.join(app.getPath('userData'), 'cache.json');
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJson = (f, v) => { try { fs.writeFileSync(f, JSON.stringify(v)); } catch {} };

let cfg;                       // settings (see settings.js); loaded when the app is ready (needs the system locale)
let cache = readJson(CACHE_FILE, {});
let win, bigWin = null;
const COLLAPSED_H = 58;
const PORTABLE = !!process.env.PORTABLE_EXECUTABLE_FILE;
const saveCfg = () => Settings.save(SETTINGS_FILE, cfg);
const tr = (k, v) => { I18N.setLang(cfg.lang); return I18N.t(k, v); };
// height on screen: a collapsed widget is a thin bar, the full height stays in cfg.bounds
const shown = b => ({ ...b, height: cfg.collapsed ? COLLAPSED_H : b.height });
// both windows: isolated renderer, links leave for the browser, the page never navigates away
const WEB_PREFS = { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true };
function guardNav(w) {
  w.webContents.setWindowOpenHandler(({ url }) => { openUrl(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e, url) => { if (!isOwnPage(url, __dirname)) { e.preventDefault(); openUrl(url); } });
}

// ---------- Steam on this PC ----------
let steam = null;              // { path, users, libraries } or null
const account = () => {
  if (!steam || !steam.users.length) return null;
  return steam.users.find(u => u.accountId === String(cfg.steam.accountId)) || steam.users[0];
};
const localconfig = () => account() && path.join(steam.path, 'userdata', account().accountId, 'config', 'localconfig.vdf');
async function findSteam() {
  try { steam = await detectSteam({ steamPath: cfg.steam.path }); } catch { steam = null; }
  applySourceContext();
}
function applySourceContext() {
  sources.configure({ cc: cfg.steam.cc, l: cfg.steam.l, lang: cfg.lang, sources: cfg.sources, localconfig: localconfig() });
}

// ---------- Desktop pinning (always at the bottom of the z-order) ----------
let pin = null;
try {
  const koffi = require('koffi');
  const user32 = koffi.load('user32.dll');
  pin = {
    SetWindowPos: user32.func('bool __stdcall SetWindowPos(intptr hWnd, intptr after, int x, int y, int cx, int cy, uint flags)'),
    GetForegroundWindow: user32.func('intptr __stdcall GetForegroundWindow()'),
    GetWindowThreadProcessId: user32.func('uint32 __stdcall GetWindowThreadProcessId(intptr hWnd, void *pid)'),
    AttachThreadInput: user32.func('bool __stdcall AttachThreadInput(uint32 a, uint32 b, bool attach)'),
    SetForegroundWindow: user32.func('bool __stdcall SetForegroundWindow(intptr hWnd)'),
    BringWindowToTop: user32.func('bool __stdcall BringWindowToTop(intptr hWnd)'),
  };
} catch (e) { console.error('koffi unavailable, desktop pinning disabled', e); }

const HWND_BOTTOM = 1, SWP_NOSIZE = 1, SWP_NOMOVE = 2, SWP_NOACTIVATE = 0x10;
function hwndOf(w) { return Number(w.getNativeWindowHandle().readBigUInt64LE(0)); }
// While the first-run setup or the settings panel opened by a second launch is up, the widget stays in front.
let raised = false;
function sendToBottom() {
  if (raised) return;
  if (pin && win && !win.isDestroyed())
    pin.SetWindowPos(hwndOf(win), HWND_BOTTOM, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
}
function installPinning() {
  if (!pin) return;
  // After any activation (click on the widget, Alt+Tab, etc.) quietly drop back under all other windows.
  let t;
  const later = () => { clearTimeout(t); t = setTimeout(sendToBottom, 30); };
  win.hookWindowMessage(0x0006, later); // WM_ACTIVATE
  win.on('focus', later);
  win.on('blur', later);
  sendToBottom();
}

// ---------- Widget window ----------
const Placement = require('./placement');
const targetDisplay = () => Placement.pickDisplay(screen.getAllDisplays(), cfg.display);
const defaultBounds = (d = targetDisplay()) => Placement.defaultBounds(d);
const placeWidget = () => Placement.place({ displays: screen.getAllDisplays(), display: cfg.display, saved: cfg.bounds });
// Windows moves the window itself when a monitor goes away; those moves must not overwrite the saved spot
let settleUntil = 0;
const keepBounds = nb => { cfg.bounds = { ...nb, height: cfg.collapsed ? (cfg.bounds?.height || defaultBounds().height) : nb.height }; saveCfg(); };

function createWindow() {
  const b = placeWidget();
  win = new BrowserWindow({
    ...shown(b),
    minWidth: 560, minHeight: COLLAPSED_H,
    frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false,
    skipTaskbar: true, resizable: true, maximizable: false, minimizable: false, fullscreenable: false,
    show: false, title: 'MoreDesk', icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: WEB_PREFS,
  });
  win.loadFile(path.join(__dirname, 'index.html'));
  win.once('ready-to-show', () => { installPinning(); if (cfg.firstRun) raiseWidget(); else win.showInactive(); });
  if (process.env.MOREDESK_TOAST) { // debug: show the break reminder and save a snapshot of its own contents
    setTimeout(() => {
      const tw = showToast(process.env.MOREDESK_TOAST, 2 * 3600e3);
      if (process.env.MOREDESK_TOAST_SHOT) setTimeout(async () => {
        fs.writeFileSync(process.env.MOREDESK_TOAST_SHOT, (await tw.webContents.capturePage()).toPNG());
      }, 1500);
    }, 2500);
  }
  if (process.env.MOREDESK_SHOT) { // debug: save a snapshot of the widget's own contents (never the screen)
    setTimeout(async () => {
      fs.writeFileSync(process.env.MOREDESK_SHOT, (await win.webContents.capturePage()).toPNG());
    }, +process.env.MOREDESK_SHOT_DELAY || 15000);
  }

  let saveT;
  const saveBounds = () => {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      if (Date.now() < settleUntil || win.isDestroyed()) return;
      const nb = win.getBounds();
      keepBounds(nb);
      // dragged to another monitor: that monitor is now the widget's home
      const d = Placement.displayOf(screen.getAllDisplays(), nb);
      if (d && d.id !== cfg.display) { cfg.display = d.id; saveCfg(); broadcast('settings', publicSettings()); }
    }, 400);
  };
  const saveUnlessFull = () => { if (!fullFrom) saveBounds(); };   // the full-screen size is never the saved spot
  win.on('moved', saveUnlessFull);
  win.on('resized', saveUnlessFull);
  // "Show desktop" (Win+D) and similar may hide the window; bring it back quietly.
  win.on('minimize', () => { win.restore(); win.showInactive(); sendToBottom(); });
  win.on('hide', () => setTimeout(() => { if (!win.isDestroyed()) { win.showInactive(); sendToBottom(); } }, 300));

  guardNav(win);
}

// ---------- Big mode: full-screen PLAY on the primary monitor ----------
let prevFg = 0;
function showBig() {
  if (!cfg.modes.play) return;
  const b = screen.getPrimaryDisplay().bounds;
  if (!bigWin || bigWin.isDestroyed()) {
    bigWin = new BrowserWindow({
      ...b, frame: false, show: false, backgroundColor: '#06070a', skipTaskbar: false, resizable: false,
      title: 'MoreDesk · Play', icon: path.join(__dirname, 'assets', 'icon.png'),
      webPreferences: WEB_PREFS,
    });
    bigWin.loadFile(path.join(__dirname, 'big.html'));
    guardNav(bigWin);
    bigWin.once('ready-to-show', () => reveal(b));
    bigWin.on('closed', () => { bigWin = null; });
    return;
  }
  reveal(b);
}
// on top of everything while open: otherwise a visible but covered window would take "close" instead of "show"
function reveal(b) {
  bigWin.setBounds(b); bigWin.setAlwaysOnTop(true, 'screen-saver'); bigWin.show(); bigWin.moveTop(); bigWin.focus();
  const fg = forceForeground(bigWin);
  if (fg) prevFg = fg;
}
// bring the widget in front of everything (first run, or the user launched MoreDesk again to find it)
function raiseWidget(openSettings) {
  if (!win || win.isDestroyed()) return;
  raised = true;
  win.show(); win.moveTop(); forceForeground(win);
  if (openSettings) win.webContents.send('open-settings');
}
function lowerWidget() { raised = false; sendToBottom(); }
// Windows won't hand focus to a background process (the hotkey is caught by a hook, not by our window).
// Classic workaround: attach our input to the foreground thread for a moment, then SetForegroundWindow is allowed.
// Returns the window that had the focus (0 if none or unknown).
function forceForeground(w) {
  if (!pin?.AttachThreadInput) return 0;
  try {
    const me = hwndOf(w), fg = pin.GetForegroundWindow();
    if (!fg || fg === me) return 0;
    const a = pin.GetWindowThreadProcessId(fg, null), b = pin.GetWindowThreadProcessId(me, null);
    if (a && b && a !== b) pin.AttachThreadInput(a, b, true);
    pin.BringWindowToTop(me); pin.SetForegroundWindow(me);
    if (a && b && a !== b) pin.AttachThreadInput(a, b, false);
    w.focus();
    return fg;
  } catch (e) { console.error('foreground', e); return 0; }
}
const hideBig = () => {
  if (!bigWin || bigWin.isDestroyed() || !bigWin.isVisible()) return;
  bigWin.setAlwaysOnTop(false); bigWin.hide();
  // give focus back to the window that had it (otherwise the keyboard "hangs" on the hidden one)
  try { if (prevFg && pin?.SetForegroundWindow) pin.SetForegroundWindow(prevFg); } catch {}
  prevFg = 0;
};
const toggleBig = () => (bigWin && !bigWin.isDestroyed() && bigWin.isVisible()) ? hideBig() : showBig();

// ---------- Big mode hotkey ----------
// Windows reserves almost every Win+letter (RegisterHotKey fails with 1409), so Win+G uses a low-level keyboard hook
// in a worker thread (winhook.js). Other choices go through Electron's globalShortcut.
let hookWorker = null, hotkeyActive = null, quitting = false;
function stopHook() { if (hookWorker) { hookWorker.removeAllListeners('exit'); hookWorker.terminate(); hookWorker = null; } }
function startWinHook(restarts = 0) {
  try {
    const { Worker } = require('worker_threads');
    hookWorker = new Worker(path.join(__dirname, 'winhook.js'));
    // the hook is "active" only once the worker reports it installed; settings then show the real state
    const setActive = v => { if (hotkeyActive !== v) { hotkeyActive = v; broadcast('settings', publicSettings()); } };
    hookWorker.on('message', m => {
      if (m === 'win-g') toggleBig();
      else if (m === 'ready') setActive('win+g');
      else if (m === 'fail') setActive(null);
    });
    hookWorker.on('error', e => console.error('win+g hook error', e));
    hookWorker.on('exit', () => { hookWorker = null; if (!quitting && restarts < 3) setTimeout(() => startWinHook(restarts + 1), 2000); });
    return true;
  } catch (e) { console.error('win+g hook unavailable', e); return false; }
}
function registerHotkey() {
  globalShortcut.unregisterAll(); stopHook(); hotkeyActive = null;
  const k = cfg.hotkey;
  if (k === 'off' || !cfg.modes.play) return;
  if (k === 'win+g') { startWinHook(); return; }
  const acc = k === 'ctrl+alt+g' ? 'Control+Alt+G' : k;
  try { if (globalShortcut.register(acc, toggleBig)) hotkeyActive = k; } catch {}
}

function openUrl(url) { if (isExternalAllowed(url)) shell.openExternal(url); }

// ---------- Data ----------
// modes: the data loads while any of them is on (patch notes feed both GAME and PLAY)
const SOURCES = {
  news: { modes: ['game'], ttl: 10 * 60e3, load: sources.news },
  releases: { modes: ['game'], ttl: 3 * 3600e3, load: sources.releases },
  store: { modes: ['game'], ttl: 2 * 3600e3, load: sources.store },
  mygames: { modes: ['game', 'play'], ttl: 60 * 60e3, load: sources.mygames },
  devnews: { modes: ['dev'], ttl: 10 * 60e3, load: dev.devnews },
  repos: { modes: ['dev'], ttl: 2 * 3600e3, load: dev.repos },
  showhn: { modes: ['dev'], ttl: 60 * 60e3, load: dev.showhn },
  devreleases: { modes: ['dev'], ttl: 6 * 3600e3, load: dev.releases },
  steamlib: { modes: ['play'], ttl: 5 * 60e3,                                              // local Steam files
    load: () => require('./steamlib').loadLibrary({ steam: steam?.path, user: account()?.accountId, other: tr('play.other') }) },
};
const running = {};

async function refresh(key, force) {
  const src = SOURCES[key];
  if (!src.modes.some(m => cfg.modes[m])) return;
  const c = cache[key];
  if (!force && c && Date.now() - c.at < src.ttl) return;
  if (running[key]) return running[key];
  running[key] = (async () => {
    try {
      const data = await src.load();
      const same = c && JSON.stringify(c.data) === JSON.stringify(data);
      cache[key] = { at: Date.now(), data };
      // unchanged (the usual case): no disk write, and the windows only hear the new time, nothing to re-render
      if (same) broadcast('data', key, { at: cache[key].at, same: true });
      else { writeJson(CACHE_FILE, cache); broadcast('data', key, cache[key]); }
    } catch (e) {
      console.error(key, e);
      broadcast('data-error', key, String(e.message || e));
    } finally { delete running[key]; }
  })();
  return running[key];
}
const broadcast = (...a) => { for (const w of [win, bigWin]) if (w && !w.isDestroyed()) w.webContents.send(...a); };
const refreshAll = force => Promise.all(Object.keys(SOURCES).map(k => refresh(k, force)));

// ---------- Steam: running game and downloads (PLAY), every 5 s, read-only ----------
let steamState = { running: null, ids: [], downloads: [] }, steamJson = '', runSince = {}, firstPoll = true, mainId = null;
async function pollSteam() {
  if (!steam || !cfg.modes.play) { if (scene) { scene = null; sceneJson = 'null'; broadcast('scene', null); } return; }
  let s;
  try { s = await require('./steamstate').readState({ steam: steam.path }); } catch { return; }
  const prevIds = Object.keys(runSince).map(Number), since = {};
  for (const id of s.ids) {
    if (!runSince[id]) {
      let at = Date.now();
      // the app started in the middle of a game: take the launch time from Steam if it is recent
      if (firstPoll) try {
        const lc = require('./steamlib').readLocalConfig(localconfig())[id];
        if (lc && lc.last && Date.now() / 1000 - lc.last < 86400) at = lc.last * 1000;
      } catch {}
      runSince[id] = at;
    }
    since[id] = runSince[id];
  }
  runSince = since; firstPoll = false;
  // background games (companions) do not count as playing: no scene, no pause of the launcher, no reminders
  mainId = pickMain(s.ids, { background: cfg.background, prev: mainId, prevIds, last: s.running?.id || 0 });
  s.running = mainId ? { id: mainId, since: runSince[mainId] } : null;
  const tm = playTimer.tick({ now: Date.now(), running: !!s.running, since: s.running?.since, limitMin: cfg.playLimit, nudges: cfg.nudges });
  for (const kind of [tm.event, ...tm.nudges]) if (kind) queueToast(kind, tm.playedMs);
  s.timer = tm.leftMs == null ? null : { leftMin: Math.ceil(tm.leftMs / 60e3) };
  const j = JSON.stringify(s);
  if (j !== steamJson) { steamJson = j; steamState = s; broadcast('steamstate', s); }
  pollScene(s.running);
}

// ---------- Second screen: the widget becomes the running game's scene, then its credits (scene.js) ----------
const { pickMain, createSessions } = require('./session');
const sessions = createSessions(), readAchievements = require('./achievements').createReader();
const NOTES_FILE = path.join(app.getPath('userData'), 'notes.json');
let notes = readJson(NOTES_FILE, {}), scene = null, sceneJson = 'null';
const looks = new Map();
// the art's accent and how to show the logo on dark; the paths come from our own library scan
function lookOf(g) {
  const key = `${g.hero}|${g.logo}`;
  if (looks.has(key)) return looks.get(key);
  const A = require('./accent'), px = (u, width) => {
    const im = u && u.startsWith('file:///') ? nativeImage.createFromPath(require('url').fileURLToPath(u)) : null;
    if (!im || im.isEmpty()) return null;
    const sm = im.resize({ width, quality: 'good' }), z = sm.getSize();
    return [sm.toBitmap(), z.width, z.height];
  };
  const look = { acc: null, tone: '' };
  try { const p = px(g.hero || g.header, 64); if (p) look.acc = A.pickSceneAccent(...p); } catch {}
  try { const p = px(g.logo, 80); if (p) look.tone = A.logoTone(...p); } catch {}
  looks.set(key, look);
  return look;
}
function pollScene(run) {
  const s = sessions.tick({ now: Date.now(), running: run, background: cfg.background });
  let v = null;
  if (s && cfg.scene) {
    const g = cache.steamlib?.data?.games?.find(x => x.id === s.id) || { id: s.id, name: null };
    const ach = account() ? readAchievements({ steam: steam.path, user: account().accountId, app: s.id, since: s.since, lang: cfg.steam.l }) : null;
    v = { ...s, name: g.name, hero: g.hero || g.header || null, logo: g.logo || null, ...lookOf(g), ach, note: notes[s.id]?.text || '' };
  }
  const j = JSON.stringify(v);
  if (j === sceneJson) return;
  sceneJson = j; scene = v;
  if (win && !win.isDestroyed()) win.webContents.send('scene', v);
}
const endScene = () => { sessions.dismiss(); pollScene(steamState.running); };
ipcMain.on('scene-close', endScene);
ipcMain.on('scene-note', (_e, id, text) => {
  if (!Number.isInteger(id) || typeof text !== 'string') return;
  const v = text.trim().slice(0, 200);
  if (v) notes[id] = { text: v, at: Date.now() };
  writeJson(NOTES_FILE, notes);
  endScene();
});

// ---------- Reminders over the game (PLAY): break, water, stretch. They only remind, the game is never touched ----------
const { createPlayTimer, pickPhrase } = require('./playtimer');
const playTimer = createPlayTimer(), TOAST_MS = 12000;
// per kind: title key, phrase key prefix and how many phrases there are
const TOASTS = {
  warn: { title: 'timer.warnTitle', body: 'timer.warn' },
  up: { title: 'timer.upTitle', phrases: 'timer.up.', n: 10 },
  water: { title: 'nudge.waterTitle', phrases: 'nudge.water.', n: 5 },
  stretch: { title: 'nudge.stretchTitle', phrases: 'nudge.stretch.', n: 5 },
};
let toastWin = null, toastT = null;
const lastPhrase = {}, toastQueue = [];
// reminders that come together are shown one after another, never on top of each other
function queueToast(kind, playedMs) {
  if (toastWin && !toastWin.isDestroyed()) toastQueue.push([kind, playedMs]);
  else showToast(kind, playedMs);
}
const fmtDur = ms => { I18N.setLang(cfg.lang); return I18N.duration(ms); };
function showToast(kind, playedMs) {
  const k = TOASTS[kind] || TOASTS.up;
  if (k.phrases) lastPhrase[kind] = pickPhrase(k.n, lastPhrase[kind] ?? -1);
  const query = {
    kind, ms: String(TOAST_MS),
    title: tr(k.title),
    body: k.phrases ? tr(k.phrases + lastPhrase[kind]) : tr(k.body),
    foot: tr('timer.played', { t: fmtDur(playedMs) }),
  };
  // the game is where the mouse is; top centre of that monitor
  const wa = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea, W = 540, H = 150;
  clearTimeout(toastT);
  if (toastWin && !toastWin.isDestroyed()) toastWin.destroy();
  const tw = toastWin = new BrowserWindow({
    x: Math.round(wa.x + (wa.width - W) / 2), y: wa.y + 10, width: W, height: H,
    frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, resizable: false, movable: false,
    focusable: false, skipTaskbar: true, alwaysOnTop: true, show: false, title: 'MoreDesk',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  tw.setAlwaysOnTop(true, 'screen-saver');            // above borderless-fullscreen games
  tw.setIgnoreMouseEvents(true);                      // clicks go to the game, focus stays there
  tw.loadFile(path.join(__dirname, 'toast.html'), { query });
  tw.once('ready-to-show', () => { if (!tw.isDestroyed()) tw.showInactive(); });
  toastT = setTimeout(() => {
    if (!tw.isDestroyed()) tw.destroy();
    if (toastWin === tw) toastWin = null;
    const next = toastQueue.shift();
    if (next) setTimeout(() => queueToast(...next), 600);
  }, TOAST_MS + 300);
  return tw;
}

// ---------- Settings ----------
const publicSettings = () => ({
  settings: cfg,
  steam: steam ? { path: steam.path, users: steam.users.map(u => ({ accountId: u.accountId, name: u.name, persona: u.persona })), account: account()?.accountId || null } : null,
  feeds: { game: sources.FEEDS.map(f => ({ id: f.id, name: f.name, lang: f.lang })), dev: dev.FEEDS.map(f => ({ id: f.id, name: f.name, lang: f.lang })) },
  displays: screen.getAllDisplays().map((d, i) => ({ id: d.id, n: i + 1, w: d.size.width, h: d.size.height, primary: d.id === screen.getPrimaryDisplay().id, active: d.id === targetDisplay().id })),
  hotkeyActive, version: app.getVersion(), packaged: app.isPackaged,
});
function applyAutostart() {
  if (!app.isPackaged) return;                          // a dev run must not register itself
  // the portable exe runs from a temp copy; autostart must point at the file the user keeps
  try { app.setLoginItemSettings({ openAtLogin: !!cfg.autostart, path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath }); } catch {}
}
async function setSettings(patch) {
  const before = cfg;
  cfg = Settings.merge(before, patch);
  saveCfg();
  const changed = k => JSON.stringify(before[k]) !== JSON.stringify(cfg[k]);
  if (changed('autostart')) applyAutostart();
  if (changed('hotkey') || changed('modes')) registerHotkey();
  if (changed('display')) { const b = defaultBounds(); win.setBounds(shown(b)); keepBounds(b); }
  if (changed('lang') || changed('steam') || changed('sources')) {
    applySourceContext();
    const keys = changed('lang') || changed('steam') ? Object.keys(SOURCES) : ['news', 'devnews'];
    for (const k of keys) delete cache[k];
    keys.forEach(k => refresh(k, true));
  } else if (changed('modes')) refreshAll(false);
  if (changed('adultTrailers') || changed('trailers')) trailerCache.clear();
  if (changed('background') || changed('scene') || changed('modes')) pollSteam();
  broadcast('settings', publicSettings());
  return publicSettings();
}

ipcMain.handle('init', () => ({ cache, steamState, scene, ...publicSettings() }));
ipcMain.handle('settings-set', (_e, patch) => setSettings(patch && typeof patch === 'object' ? patch : {}));
// "Steam is on another drive": let the user point at the folder; it must contain steamapps
ipcMain.handle('steam-pick', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'], title: 'Steam' });
  const dir = r.canceled ? null : r.filePaths[0];
  if (dir && !fs.existsSync(path.join(dir, 'steamapps'))) return { ...publicSettings(), pickError: true };
  if (!dir) return publicSettings();
  cfg.steam.path = dir; saveCfg();
  return rescanSteam();
});
ipcMain.handle('steam-rescan', rescanSteam);
async function rescanSteam() {
  await findSteam();
  delete cache.steamlib;
  refresh('steamlib', true); refresh('mygames', true);
  broadcast('settings', publicSettings());
  return publicSettings();
}
ipcMain.on('refresh', (_e, force) => refreshAll(!!force));
ipcMain.on('open', (_e, url) => openUrl(url));
ipcMain.on('prefs', (_e, p) => {
  if (p && p.prefs && typeof p.prefs === 'object') { cfg.prefs = p.prefs; saveCfg(); }
});
// ---------- Fill the screen: the whole widget over its monitor, taskbar included ----------
let fullFrom = null;   // bounds to go back to while full screen
function setFull(on) {
  if (!win || win.isDestroyed() || !!on === !!fullFrom) return;
  if (on) {
    fullFrom = win.getBounds();
    raised = true;                                    // no dropping under other windows meanwhile
    win.setAlwaysOnTop(true, 'screen-saver');         // above the taskbar
    win.setBounds(screen.getDisplayMatching(fullFrom).bounds);
    win.show(); win.moveTop(); forceForeground(win);
  } else {
    const b = fullFrom; fullFrom = null;
    win.setAlwaysOnTop(false);
    win.setBounds(b);
    raised = false; sendToBottom();
  }
  win.webContents.send('full', !!fullFrom);
}
ipcMain.on('full', (_e, on) => setFull(on));
ipcMain.on('collapse', (_e, collapsed) => {
  setFull(false);
  cfg.collapsed = !!collapsed;
  const nb = win.getBounds();
  if (collapsed) { cfg.bounds = { ...nb }; win.setBounds({ ...nb, height: COLLAPSED_H }); }
  else win.setBounds({ ...nb, height: cfg.bounds?.height || defaultBounds().height });
  saveCfg();
  sendToBottom();
});
ipcMain.on('reset-position', () => { cfg.bounds = defaultBounds(); win.setBounds(shown(cfg.bounds)); saveCfg(); });
// full width of the monitor the widget is on (same margins as the default); height and vertical position stay
ipcMain.on('fit-width', () => {
  setFull(false);
  const b = win.getBounds(), wa = screen.getDisplayMatching(b).workArea, m = 16;
  const nb = { x: wa.x + m, y: b.y, width: wa.width - 2 * m, height: b.height };
  win.setBounds(nb); keepBounds(nb); sendToBottom();
});
ipcMain.on('quit', () => app.quit());
ipcMain.on('big-close', hideBig);
// Trailer for the PLAY background (public Steam API), cached in memory while the app runs.
const trailerCache = new Map();
ipcMain.handle('trailer', async (_e, id) => {
  const t = await require('./trailer').getTrailer(id, { cache: trailerCache, adult: cfg.adultTrailers, cc: cfg.steam.cc, quality: cfg.trailers });
  return t && { ...t, maxHeight: cfg.trailers };   // the player caps HLS to this height
});
// PLAY accent color from the game's art. Only images from Steam's own art cache; cached in memory.
const accentCache = new Map();
ipcMain.handle('accent', (_e, urls) => {
  if (!steam) return null;
  const artDir = path.join(steam.path, 'appcache', 'librarycache').toLowerCase();
  const key = JSON.stringify(urls);
  if (accentCache.has(key)) return accentCache.get(key);
  let res = null;
  for (const u of [].concat(urls || [])) {
    try {
      if (typeof u !== 'string' || !u.startsWith('file:///')) continue;
      const p = path.normalize(require('url').fileURLToPath(u));
      if (!inDir(p.toLowerCase(), artDir)) continue;
      const im = nativeImage.createFromPath(p); if (im.isEmpty()) continue;
      const sm = im.resize({ width: 64, quality: 'good' }), sz = sm.getSize();
      res = require('./accent').pickAccent(sm.toBitmap(), sz.width, sz.height);
      if (res) break;
    } catch {}
  }
  accentCache.set(key, res);
  return res;
});
let resizeSaveT;
ipcMain.on('resize', (_e, w, h) => {
  if (cfg.collapsed || fullFrom) return;
  const b = win.getBounds();
  win.setBounds({ x: b.x, y: b.y, width: Math.max(560, Math.round(w)), height: Math.max(300, Math.round(h)) });
  clearTimeout(resizeSaveT);
  resizeSaveT = setTimeout(() => { if (!win.isDestroyed()) keepBounds(win.getBounds()); }, 400);
});

// ---------- Updates (installed builds only) ----------
function setupUpdates() {
  if (!app.isPackaged || PORTABLE) return;   // the portable build updates by hand
  try {
    const { autoUpdater } = require('electron-updater');
    autoUpdater.autoInstallOnAppQuit = true;
    // offline or no release yet is normal for a widget: one short line, not a full HTTP dump
    autoUpdater.logger = null;
    autoUpdater.on('error', e => console.warn('update check failed:', String(e?.message || e).split('\n')[0]));
    const check = () => autoUpdater.checkForUpdates().catch(() => {});
    autoUpdater.on('update-downloaded', i => broadcast('update-ready', i.version));
    check(); setInterval(check, 3600e3);   // hourly: a widget runs for days, a new release should not wait that long
  } catch (e) { console.error('updater', e); }
}
ipcMain.on('update-install', () => { try { require('electron-updater').autoUpdater.quitAndInstall(); } catch {} });

app.whenReady().then(async () => {
  cfg = Settings.load(SETTINGS_FILE, { locale: app.getLocale(), country: app.getLocaleCountryCode(), portable: PORTABLE });
  await findSteam();
  createWindow();
  applyAutostart();
  refreshAll(false);
  setInterval(() => refreshAll(false), 5 * 60e3);
  pollSteam(); setInterval(pollSteam, 5000);
  registerHotkey();
  setupUpdates();
  if (process.argv.includes('--big')) showBig();
  // monitor plugged in/out, resolution or taskbar changed: go back to the widget's own spot when it exists
  let relayT;
  const relayout = () => {
    setFull(false);
    settleUntil = Date.now() + 3000;
    clearTimeout(relayT);
    relayT = setTimeout(() => {
      if (!win || win.isDestroyed()) return;
      const b = placeWidget();
      win.setBounds(shown(b));
      settleUntil = Date.now() + 1500; sendToBottom();
    }, 800);
  };
  for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(ev, relayout);
});
app.on('second-instance', (_e, argv) => { if (argv.includes('--big')) showBig(); else raiseWidget(true); });
ipcMain.on('lower', lowerWidget);
app.on('will-quit', () => { quitting = true; globalShortcut.unregisterAll(); stopHook(); });
app.on('window-all-closed', () => app.quit());
