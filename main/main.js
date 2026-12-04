'use strict';
const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, Notification, nativeTheme, dialog, shell, protocol, net, nativeImage, screen, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const DB = require('./db');
const { docToMarkdown } = require('./markdown');

protocol.registerSchemesAsPrivileged([{ scheme: 'lf-asset', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

// Mode portabel: data disimpan di folder LocalFlowData di samping .exe portable.
if (process.env.PORTABLE_EXECUTABLE_DIR) { try { app.setPath('userData', path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'LocalFlowData')); } catch {} }
const startHidden = process.argv.includes('--hidden');
let win = null, tray = null, quickWin = null, reminderWin = null;
let quitting = false, hotkeyOk = true;
const reminderQueue = [];
const ICON = path.join(__dirname, '..', 'build', 'icon.png');
let assetsDir = '';

if (!app.requestSingleInstanceLock()) { app.quit(); }
else app.on('second-instance', () => showMain());

/* ---------- Util ---------- */
const S = () => DB.internal.settingsGetAll();
const send = (wc, ch, ...a) => { if (wc && !wc.isDestroyed()) wc.send(ch, ...a); };
const broadcast = (ch, ...a) => BrowserWindow.getAllWindows().forEach((w) => send(w.webContents, ch, ...a));
const safeName = (n) => path.basename(String(n || '')).replace(/[^\w.\-]+/g, '_');
const stamp = (d = new Date()) => d.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const isDark = () => nativeTheme.shouldUseDarkColors;
const barColors = () => (isDark() ? { color: '#14171c', symbolColor: '#e6e9ef' } : { color: '#f3f4f6', symbolColor: '#1a1f2b' });

/* ---------- Jendela utama ---------- */
function createMain() {
  const bc = barColors();
  win = new BrowserWindow({
    width: 1240, height: 800, minWidth: 920, minHeight: 560, show: false, title: 'LocalFlow', icon: ICON,
    backgroundColor: bc.color, titleBarStyle: 'hidden', titleBarOverlay: { color: bc.color, symbolColor: bc.symbolColor, height: 40 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  win.once('ready-to-show', () => { if (!startHidden) win.show(); });
  win.on('close', (e) => {
    if (!quitting && S().minimizeToTray) { e.preventDefault(); win.hide(); }
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  win.webContents.on('did-finish-load', () => send(win.webContents, 'hotkey-status', hotkeyOk));
}
function showMain() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
}
function openInMain(payload) { showMain(); send(win.webContents, 'navigate', payload); }

function applyTheme() {
  const s = S(); nativeTheme.themeSource = s.theme;
  const bc = barColors();
  if (win && !win.isDestroyed()) { try { win.setTitleBarOverlay({ color: bc.color, symbolColor: bc.symbolColor, height: 40 }); win.setBackgroundColor(bc.color); } catch {} }
}
nativeTheme.on('updated', () => applyTheme());

/* ---------- Tray ---------- */
function createTray() {
  const img = nativeImage.createFromPath(ICON).resize({ width: 32, height: 32 });
  tray = new Tray(img);
  tray.setToolTip('LocalFlow');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Buka LocalFlow', click: showMain },
    { label: 'Tambah tugas cepat', click: showQuick },
    { type: 'separator' },
    { label: 'Keluar sepenuhnya', click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on('click', showMain);
}

/* ---------- Quick-capture ---------- */
function createQuick() {
  quickWin = new BrowserWindow({
    width: 620, height: 96, show: false, frame: false, transparent: true, resizable: false, skipTaskbar: true, alwaysOnTop: true,
    hasShadow: false, fullscreenable: false, minimizable: false, maximizable: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  quickWin.loadFile(path.join(__dirname, 'quick.html'));
  quickWin.on('blur', () => { if (quickWin && quickWin.isVisible()) quickWin.hide(); });
  quickWin.on('closed', () => { quickWin = null; });
}
function showQuick() {
  if (!quickWin) createQuick();
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const { x, y, width, height } = d.workArea; const [w, h] = quickWin.getSize();
  quickWin.setPosition(Math.round(x + (width - w) / 2), Math.round(y + height * 0.24));
  quickWin.show(); quickWin.focus();
  send(quickWin.webContents, 'quick-reset');
}

/* ---------- Hotkey global ---------- */
function registerHotkey() {
  globalShortcut.unregisterAll();
  const accel = S().hotkey;
  try { hotkeyOk = !!accel && globalShortcut.register(accel, () => { if (quickWin && quickWin.isVisible()) quickWin.hide(); else showQuick(); }); }
  catch { hotkeyOk = false; }
  broadcast('hotkey-status', hotkeyOk);
  return hotkeyOk;
}

/* ---------- Auto-start Windows (HKCU\...\Run, tanpa UAC) ---------- */
function applyAutostart() {
  if (!app.isPackaged || process.platform !== 'win32') return;
  const s = S();
  app.setLoginItemSettings({ openAtLogin: !!s.autostart, path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath, args: s.startMode === 'tray' ? ['--hidden'] : [] });
}

/* ---------- Pengingat ---------- */
function fmtDue(t) { if (!t.due_at) return ''; const [d, tm] = t.due_at.split('T'); const [y, m, dd] = d.split('-'); return `${dd}/${m}/${y}` + (tm ? ' ' + tm : ''); }
function checkReminders() {
  let due; try { due = DB.internal.dueReminders(); } catch { return; }
  if (!due.length) return;
  for (const t of due) DB.internal.markNotified(t.id);
  if (due.length > 3) { toast('LocalFlow', `${due.length} tugas perlu perhatian`, { kind: 'task', id: due[0].id }); return; }
  for (const t of due) {
    toast('Pengingat tugas', t.title, { kind: 'task', id: t.id });
    reminderQueue.push({ id: t.id, title: t.title, due: fmtDue(t) });
  }
  pumpReminders();
}
function toast(title, body, nav) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: ICON, silent: false });
  n.on('click', () => openInMain(nav)); n.show();
}
function pumpReminders() {
  if (reminderWin || !reminderQueue.length) return;
  const item = reminderQueue.shift();
  const wa = screen.getPrimaryDisplay().workArea;
  reminderWin = new BrowserWindow({
    width: 400, height: 140, x: wa.x + wa.width - 412, y: wa.y + wa.height - 152, show: false, frame: false, transparent: true,
    resizable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, focusable: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  reminderWin.loadFile(path.join(__dirname, 'reminder.html'));
  reminderWin.__item = item;
  reminderWin.on('closed', () => { reminderWin = null; setTimeout(pumpReminders, 400); });
}

/* ---------- Backup ---------- */
function backupDir() { const d = S().backupDir; return d && d.trim() ? d : path.join(app.getPath('userData'), 'backups'); }
function runBackup() {
  const dir = backupDir(); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `localflow-${stamp()}.db`);
  DB.internal.backupTo(file);
  const keep = Math.max(1, Number(S().backupKeep) || 7);
  const all = fs.readdirSync(dir).filter((f) => /^localflow-\d{8}-\d{6}\.db$/.test(f)).sort();
  for (const old of all.slice(0, Math.max(0, all.length - keep))) { try { fs.unlinkSync(path.join(dir, old)); } catch {} }
  DB.internal.setRaw('lastBackupAt', JSON.stringify(Date.now()));
  return file;
}
function maybeBackup() {
  const s = S(); if (!s.backupEnabled) return;
  const every = s.backupFreq === 'weekly' ? 7 * 864e5 : 864e5;
  if (Date.now() - (Number(s.lastBackupAt) || 0) >= every) { try { runBackup(); } catch (e) { console.error('backup gagal', e); } }
}

/* ---------- Aset lokal ---------- */
function registerAssetProtocol() {
  protocol.handle('lf-asset', (req) => {
    const name = safeName(decodeURIComponent(new URL(req.url).pathname));
    const f = path.join(assetsDir, name);
    if (!f.startsWith(assetsDir) || !fs.existsSync(f)) return new Response('tidak ditemukan', { status: 404 });
    return net.fetch(pathToFileURL(f).toString());
  });
}

/* ---------- Ekspor / impor ---------- */
async function exportWorkspace() {
  const archiver = require('archiver');
  const r = await dialog.showSaveDialog(win, { title: 'Ekspor workspace', defaultPath: `LocalFlow-${stamp().slice(0, 8)}.zip`, filters: [{ name: 'ZIP', extensions: ['zip'] }] });
  if (r.canceled || !r.filePath) return null;
  await new Promise((resolve, reject) => {
    const out = fs.createWriteStream(r.filePath); const ar = archiver('zip', { zlib: { level: 9 } });
    out.on('close', resolve); ar.on('error', reject); ar.pipe(out);
    const data = DB.internal.exportAll();
    ar.append(JSON.stringify(data, null, 2), { name: 'workspace.json' });
    const used = new Set();
    for (const p of data.pages) {
      let base = safeName(p.title || 'tanpa-judul') || 'halaman'; let n = base, i = 2; while (used.has(n)) n = `${base}-${i++}`; used.add(n);
      ar.append(docToMarkdown(DB.internal.safeParse(p.doc), p.title, p.icon), { name: `markdown/${n}.md` });
    }
    if (fs.existsSync(assetsDir)) ar.directory(assetsDir, 'assets');
    ar.finalize();
  });
  return r.filePath;
}
async function importWorkspace() {
  const AdmZip = require('adm-zip');
  const r = await dialog.showOpenDialog(win, { title: 'Impor workspace', properties: ['openFile'], filters: [{ name: 'Ekspor LocalFlow', extensions: ['zip', 'json'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  const f = r.filePaths[0]; let data;
  if (f.toLowerCase().endsWith('.json')) data = JSON.parse(fs.readFileSync(f, 'utf8'));
  else {
    const zip = new AdmZip(f); const e = zip.getEntry('workspace.json'); if (!e) throw new Error('workspace.json tidak ada di dalam ZIP');
    data = JSON.parse(e.getData().toString('utf8'));
    fs.mkdirSync(assetsDir, { recursive: true });
    for (const en of zip.getEntries()) if (en.entryName.startsWith('assets/') && !en.isDirectory) fs.writeFileSync(path.join(assetsDir, safeName(en.entryName)), en.getData());
  }
  const c = await dialog.showMessageBox(win, { type: 'question', buttons: ['Gabungkan', 'Ganti semua', 'Batal'], defaultId: 0, cancelId: 2, title: 'Impor workspace',
    message: 'Gabungkan dengan data sekarang, atau ganti semuanya?', detail: 'Gabungkan menimpa item dengan ID yang sama dan menambah yang baru. Ganti semua menghapus data sekarang lebih dulu (backup otomatis dibuat sebelumnya).' });
  if (c.response === 2) return null;
  if (c.response === 1) { try { runBackup(); } catch {} }
  const res = DB.internal.importAll(data, { replace: c.response === 1 });
  broadcast('data-changed', { tasks: true, pages: true });
  return res;
}

/* ---------- IPC ---------- */
const MUTATES_TASKS = /^task/; 
ipcMain.handle('db', (e, fn, ...args) => {
  const f = DB.api[fn]; if (typeof f !== 'function') throw new Error('fungsi tidak dikenal: ' + fn);
  const res = f(...args);
  if (MUTATES_TASKS.test(fn) && fn !== 'taskGet' && fn !== 'tasksList') {
    const t = res && typeof res === 'object' && res.page_id ? res : null;
    broadcast('data-changed', { tasks: true, docPageId: t && t.inline ? t.page_id : null });
  } else if (fn === 'pageSaveDoc' && res && res.changedTasks) broadcast('data-changed', { tasks: true });
  else if (/^page(Create|Update|Delete)$/.test(fn)) broadcast('data-changed', { pages: true, from: e.sender.id });
  return res;
});

ipcMain.handle('settings:set', (e, key, value) => {
  const s = DB.api.settingsSet(key, value);
  if (key === 'theme') applyTheme();
  if (key === 'autostart' || key === 'startMode') applyAutostart();
  if (key === 'hotkey') registerHotkey();
  if (key === 'remindLead' || key === 'remindTime') DB.internal.recomputeReminders();
  if (key === 'backupEnabled' && value) maybeBackup();
  broadcast('settings-changed', s);
  return { settings: s, hotkeyOk, backupDir: backupDir() };
});
ipcMain.handle('app:info', () => ({ version: app.getVersion(), dbPath: DB.internal.getDbPath(), userData: app.getPath('userData'), hotkeyOk, backupDir: backupDir(), packaged: app.isPackaged, portable: !!process.env.PORTABLE_EXECUTABLE_FILE, assetsDir }));
ipcMain.handle('asset:pick', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Pilih gambar', properties: ['openFile'], filters: [{ name: 'Gambar', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  fs.mkdirSync(assetsDir, { recursive: true });
  const ext = path.extname(r.filePaths[0]).toLowerCase(); const name = DB.uuid() + ext;
  fs.copyFileSync(r.filePaths[0], path.join(assetsDir, name));
  return name;
});
ipcMain.handle('backup:now', () => runBackup());
ipcMain.handle('backup:openFolder', () => { const d = backupDir(); fs.mkdirSync(d, { recursive: true }); return shell.openPath(d); });
ipcMain.handle('backup:chooseDir', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Pilih folder backup', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  DB.api.settingsSet('backupDir', r.filePaths[0]); broadcast('settings-changed', S()); return r.filePaths[0];
});
ipcMain.handle('export:page', async (e, id) => {
  const p = DB.internal.pageGet(id); if (!p) return null;
  const r = await dialog.showSaveDialog(win, { title: 'Ekspor halaman', defaultPath: (safeName(p.title) || 'halaman') + '.md', filters: [{ name: 'Markdown', extensions: ['md'] }] });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, docToMarkdown(DB.internal.safeParse(p.doc), p.title, p.icon), 'utf8'); return r.filePath;
});
ipcMain.handle('export:workspace', () => exportWorkspace());
ipcMain.handle('import:workspace', async () => { try { return await importWorkspace(); } catch (err) { dialog.showErrorBox('Impor gagal', String(err.message || err)); return null; } });
ipcMain.handle('quick:add', (e, text) => { const t = DB.api.taskQuickAdd(text); broadcast('data-changed', { tasks: true }); return t ? t.title : ''; });
ipcMain.handle('quick:close', () => { if (quickWin) quickWin.hide(); });
ipcMain.handle('quick:ready', () => {});
ipcMain.handle('reminder:ready', (e) => { const w = BrowserWindow.fromWebContents(e.sender); if (w && w.__item) { send(e.sender, 'reminder-show', w.__item); w.showInactive(); } });
ipcMain.handle('reminder:action', (e, id, action) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (id && action === 'done') { DB.api.taskUpdate(id, { status: 'done' }); broadcast('data-changed', { tasks: true, docPageId: (DB.api.taskGet(id) || {}).page_id }); }
  if (id && action === 'snooze') { DB.api.taskSnooze(id, 15); broadcast('data-changed', { tasks: true }); }
  if (id && action === 'open') openInMain({ kind: 'task', id });
  if (w && !w.isDestroyed()) w.close();
});
ipcMain.handle('nav:open', (e, payload) => openInMain(payload));

/* ---------- Siklus hidup ---------- */
app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => { globalShortcut.unregisterAll(); DB.close(); });
app.on('window-all-closed', () => { /* tetap hidup di tray */ });

app.setAppUserModelId('id.localflow.app');
app.whenReady().then(() => {
  if (!app.hasSingleInstanceLock()) return;
  assetsDir = path.join(app.getPath('userData'), 'assets'); fs.mkdirSync(assetsDir, { recursive: true });
  DB.open(path.join(app.getPath('userData'), 'localflow.db'));
  // Zero network: blokir semua permintaan keluar selain berkas lokal.
  session.defaultSession.webRequest.onBeforeRequest((d, cb) => cb({ cancel: /^(https?|wss?|ftp):/i.test(d.url) }));
  session.defaultSession.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  registerAssetProtocol();
  applyTheme(); createMain(); createTray(); registerHotkey(); applyAutostart();
  maybeBackup(); setInterval(maybeBackup, 30 * 60 * 1000);
  setTimeout(checkReminders, 3000); setInterval(checkReminders, 20000);
});
