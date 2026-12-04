'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const INVOKE = new Set(['db', 'settings:set', 'app:info', 'asset:pick', 'backup:now', 'backup:openFolder', 'backup:chooseDir',
  'export:page', 'export:workspace', 'import:workspace', 'quick:add', 'quick:close', 'reminder:action', 'reminder:ready', 'nav:open', 'quick:ready']);
const ON = new Set(['data-changed', 'navigate', 'hotkey-status', 'settings-changed', 'quick-reset', 'reminder-show', 'toast']);
contextBridge.exposeInMainWorld('lf', {
  db: (fn, ...args) => ipcRenderer.invoke('db', fn, ...args),
  invoke: (ch, ...args) => { if (!INVOKE.has(ch)) throw new Error('channel ditolak: ' + ch); return ipcRenderer.invoke(ch, ...args); },
  on: (ch, cb) => { if (!ON.has(ch)) throw new Error('channel ditolak: ' + ch); const h = (_e, ...a) => cb(...a); ipcRenderer.on(ch, h); return () => ipcRenderer.removeListener(ch, h); },
});
