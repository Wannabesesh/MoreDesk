'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desk', {
  init: () => ipcRenderer.invoke('init'),
  refresh: force => ipcRenderer.send('refresh', force),
  open: url => ipcRenderer.send('open', url),
  collapse: v => ipcRenderer.send('collapse', v),
  prefs: p => ipcRenderer.send('prefs', p),
  resetPosition: () => ipcRenderer.send('reset-position'),
  fitWidth: () => ipcRenderer.send('fit-width'),
  resize: (w, h) => ipcRenderer.send('resize', w, h),
  quit: () => ipcRenderer.send('quit'),
  bigClose: () => ipcRenderer.send('big-close'),
  accent: urls => ipcRenderer.invoke('accent', urls),
  trailer: id => ipcRenderer.invoke('trailer', id),
  onData: cb => ipcRenderer.on('data', (_e, key, val) => cb(key, val)),
  onSteamState: cb => ipcRenderer.on('steamstate', (_e, s) => cb(s)),
  onError: cb => ipcRenderer.on('data-error', (_e, key, msg) => cb(key, msg)),
  setSettings: patch => ipcRenderer.invoke('settings-set', patch),
  rescanSteam: () => ipcRenderer.invoke('steam-rescan'),
  pickSteam: () => ipcRenderer.invoke('steam-pick'),
  onSettings: cb => ipcRenderer.on('settings', (_e, s) => cb(s)),
  onUpdateReady: cb => ipcRenderer.on('update-ready', (_e, v) => cb(v)),
  installUpdate: () => ipcRenderer.send('update-install'),
  lower: () => ipcRenderer.send('lower'),
  onOpenSettings: cb => ipcRenderer.on('open-settings', () => cb()),
});
