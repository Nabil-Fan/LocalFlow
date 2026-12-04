'use strict';
// Lapisan data LocalFlow: SQLite lokal (node:sqlite bawaan Electron), mode WAL + FTS5.
const { DatabaseSync } = require('node:sqlite');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const uuid = () => crypto.randomUUID();
const now = () => Date.now();

let db = null;
let dbPath = '';

const DEFAULT_SETTINGS = {
  theme: 'system', // system | light | dark
  autostart: false,
  startMode: 'tray', // tray | window
  minimizeToTray: true,
  hotkey: 'Control+Shift+Space',
  backupEnabled: true,
  backupDir: '',
  backupFreq: 'daily', // daily | weekly
  backupKeep: 7,
  remindLead: 0, // menit sebelum tenggat
  remindTime: '09:00', // jam pengingat untuk tugas tanpa jam
  lastBackupAt: 0,
};

function open(file) {
  dbPath = file;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  db.exec(`
  CREATE TABLE IF NOT EXISTS pages(
    id TEXT PRIMARY KEY, parent_id TEXT, title TEXT NOT NULL DEFAULT '', icon TEXT DEFAULT '',
    cover_path TEXT DEFAULT '', is_favorite INTEGER DEFAULT 0, is_archived INTEGER DEFAULT 0,
    sort_order REAL DEFAULT 0, doc TEXT DEFAULT '', created_at INTEGER, updated_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_pages_parent ON pages(parent_id);
  CREATE TABLE IF NOT EXISTS tasks(
    id TEXT PRIMARY KEY, page_id TEXT, inline INTEGER DEFAULT 0, parent_task_id TEXT,
    title TEXT NOT NULL DEFAULT '', description TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'todo', priority TEXT NOT NULL DEFAULT 'medium',
    due_at TEXT, reminder_at INTEGER, notified INTEGER DEFAULT 0, recurrence TEXT,
    completed_at INTEGER, sort_order REAL DEFAULT 0, created_at INTEGER, updated_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_tasks_parent ON tasks(parent_task_id);
  CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(due_at);
  CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
  CREATE TABLE IF NOT EXISTS tags(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE COLLATE NOCASE);
  CREATE TABLE IF NOT EXISTS task_tags(task_id TEXT, tag_id INTEGER, PRIMARY KEY(task_id, tag_id));
  CREATE TABLE IF NOT EXISTS app_settings(key TEXT PRIMARY KEY, value TEXT);
  CREATE VIRTUAL TABLE IF NOT EXISTS search USING fts5(title, body, tokenize='unicode61 remove_diacritics 2');
  CREATE TABLE IF NOT EXISTS fts_map(key TEXT PRIMARY KEY, rid INTEGER);
  `);
  const row = db.prepare('SELECT COUNT(*) c FROM pages').get();
  if (row.c === 0 && !getRaw('seeded')) seedWelcome();
  return db;
}

function getRaw(k) { const r = db.prepare('SELECT value FROM app_settings WHERE key=?').get(k); return r ? r.value : undefined; }
function setRaw(k, v) { db.prepare('INSERT INTO app_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, v); }

let txDepth = 0;
function tx(fn) {
  // Reentrant: transaksi terluar = BEGIN, yang bersarang = SAVEPOINT.
  const name = 'sp' + txDepth;
  db.exec(txDepth === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${name}`);
  txDepth++;
  try {
    const r = fn(); txDepth--;
    db.exec(txDepth === 0 ? 'COMMIT' : `RELEASE ${name}`);
    return r;
  } catch (e) {
    txDepth--;
    try { db.exec(txDepth === 0 ? 'ROLLBACK' : `ROLLBACK TO ${name}; RELEASE ${name}`); } catch {}
    throw e;
  }
}

/* ---------- Pengaturan ---------- */
function settingsGetAll() {
  const out = { ...DEFAULT_SETTINGS };
  for (const r of db.prepare('SELECT key,value FROM app_settings').all()) {
    if (r.key in DEFAULT_SETTINGS) { try { out[r.key] = JSON.parse(r.value); } catch {} }
  }
  return out;
}
function settingsSet(key, value) { if (key in DEFAULT_SETTINGS) setRaw(key, JSON.stringify(value)); return settingsGetAll(); }

/* ---------- Pencarian (FTS5) ---------- */
function ftsUpsert(kind, id, title, body) {
  const key = kind + ':' + id;
  const ex = db.prepare('SELECT rid FROM fts_map WHERE key=?').get(key);
  if (ex) db.prepare('UPDATE search SET title=?, body=? WHERE rowid=?').run(title || '', body || '', ex.rid);
  else {
    const r = db.prepare('INSERT INTO search(title, body) VALUES(?,?)').run(title || '', body || '');
    db.prepare('INSERT INTO fts_map(key,rid) VALUES(?,?)').run(key, Number(r.lastInsertRowid));
  }
}
function ftsDelete(kind, id) {
  const key = kind + ':' + id;
  const ex = db.prepare('SELECT rid FROM fts_map WHERE key=?').get(key);
  if (ex) { db.prepare('DELETE FROM search WHERE rowid=?').run(ex.rid); db.prepare('DELETE FROM fts_map WHERE key=?').run(key); }
}
function docText(node, out = []) {
  if (!node) return out;
  if (node.type === 'text' && node.text) out.push(node.text);
  if (node.content) { for (const c of node.content) docText(c, out); out.push(' '); }
  return out;
}
function search(q) {
  q = String(q || '').trim();
  if (!q) return [];
  const toks = q.split(/\s+/).map((t) => t.replace(/["*^():{}\-+]/g, '')).filter(Boolean);
  if (!toks.length) return [];
  const match = toks.map((t) => `"${t}"*`).join(' ');
  let rows = [];
  try {
    rows = db.prepare(`SELECT s.rowid rid, s.title, snippet(search, 1, '[', ']', '…', 8) snip, i.key
      FROM search s JOIN fts_map i ON i.rid = s.rowid WHERE search MATCH ? ORDER BY bm25(search, 4.0, 1.0) LIMIT 30`).all(match);
  } catch { return []; }
  return rows.map((r) => {
    const [kind, ...rest] = r.key.split(':');
    return { kind, id: rest.join(':'), title: r.title, snippet: r.snip };
  });
}

/* ---------- Halaman ---------- */
const PAGE_META = 'id,parent_id,title,icon,cover_path,is_favorite,is_archived,sort_order,created_at,updated_at';
function pagesList() { return db.prepare(`SELECT ${PAGE_META} FROM pages ORDER BY sort_order, created_at`).all(); }
function pageGet(id) { return db.prepare('SELECT * FROM pages WHERE id=?').get(id) || null; }
function pageCreate({ parent_id = null, title = '', icon = '' } = {}) {
  const id = uuid(); const t = now();
  const max = db.prepare('SELECT COALESCE(MAX(sort_order),0) m FROM pages WHERE parent_id IS ?').get(parent_id).m;
  db.prepare('INSERT INTO pages(id,parent_id,title,icon,sort_order,doc,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(id, parent_id, title, icon, max + 1, '', t, t);
  ftsUpsert('page', id, title, '');
  return pageGet(id);
}
function pageUpdate(id, patch) {
  const allowed = ['title', 'icon', 'cover_path', 'is_favorite', 'is_archived', 'parent_id', 'sort_order'];
  const sets = []; const vals = [];
  for (const k of allowed) if (k in patch) { sets.push(`${k}=?`); vals.push(patch[k]); }
  if (!sets.length) return pageGet(id);
  if ('parent_id' in patch && patch.parent_id) {
    // cegah siklus
    let p = patch.parent_id; while (p) { if (p === id) throw new Error('Halaman tidak bisa dipindah ke dalam dirinya sendiri'); p = (db.prepare('SELECT parent_id FROM pages WHERE id=?').get(p) || {}).parent_id; }
  }
  sets.push('updated_at=?'); vals.push(now()); vals.push(id);
  db.prepare(`UPDATE pages SET ${sets.join(',')} WHERE id=?`).run(...vals);
  const p = pageGet(id);
  if (p && 'title' in patch) ftsUpsert('page', id, p.title, docText(safeParse(p.doc)).join(' '));
  return p;
}
function safeParse(s) { try { return s ? JSON.parse(s) : null; } catch { return null; } }

function collectTracked(node, out = []) {
  if (!node) return out;
  if (node.type === 'taskItem' && node.attrs && node.attrs.taskId) {
    const textParts = [];
    for (const c of node.content || []) if (c.type !== 'taskList') docText(c, textParts);
    out.push({ id: node.attrs.taskId, checked: !!node.attrs.checked, title: textParts.join(' ').replace(/\s+/g, ' ').trim() });
  }
  if (node.content) for (const c of node.content) collectTracked(c, out);
  return out;
}

// Simpan dokumen halaman + sinkronkan tugas terlacak (inline) ke tabel tasks.
function pageSaveDoc(id, docJson) {
  let changedTasks = false;
  tx(() => {
    const doc = safeParse(docJson);
    db.prepare('UPDATE pages SET doc=?, updated_at=? WHERE id=?').run(docJson, now(), id);
    const p = pageGet(id);
    if (p) ftsUpsert('page', id, p.title, docText(doc).join(' ').replace(/\s+/g, ' '));
    const tracked = collectTracked(doc);
    const ids = new Set(tracked.map((t) => t.id));
    for (const t of tracked) {
      const ex = db.prepare('SELECT * FROM tasks WHERE id=?').get(t.id);
      if (!ex) {
        const ts = now();
        db.prepare(`INSERT INTO tasks(id,page_id,inline,title,status,priority,completed_at,created_at,updated_at) VALUES(?,?,1,?,?,?,?,?,?)`)
          .run(t.id, id, t.title || 'Tugas tanpa judul', t.checked ? 'done' : 'todo', 'medium', t.checked ? ts : null, ts, ts);
        ftsUpsert('task', t.id, t.title, '');
        changedTasks = true;
      } else {
        const newStatus = t.checked ? 'done' : (ex.status === 'done' || ex.status === 'archived' ? 'todo' : ex.status);
        if (ex.title !== t.title || ex.status !== newStatus || ex.page_id !== id) {
          db.prepare('UPDATE tasks SET title=?, status=?, page_id=?, completed_at=?, updated_at=? WHERE id=?')
            .run(t.title || ex.title, newStatus, id, newStatus === 'done' ? (ex.completed_at || now()) : null, now(), t.id);
          ftsUpsert('task', t.id, t.title || ex.title, '');
          changedTasks = true;
        }
      }
    }
    for (const r of db.prepare('SELECT id FROM tasks WHERE page_id=? AND inline=1').all(id)) {
      if (!ids.has(r.id)) { deleteTaskRow(r.id); changedTasks = true; }
    }
  });
  return { changedTasks };
}

// Ubah status centang di dokumen halaman ketika tugas terlacak diubah dari dashboard.
function setInlineChecked(taskId, pageId, checked) {
  const p = pageGet(pageId); if (!p) return false;
  const doc = safeParse(p.doc); if (!doc) return false;
  let hit = false;
  (function walk(n) { if (n.type === 'taskItem' && n.attrs && n.attrs.taskId === taskId) { n.attrs.checked = checked; hit = true; } (n.content || []).forEach(walk); })(doc);
  if (hit) { db.prepare('UPDATE pages SET doc=?, updated_at=? WHERE id=?').run(JSON.stringify(doc), now(), pageId); }
  return hit;
}

function pageDelete(id) {
  const removed = [];
  tx(() => {
    const walk = (pid) => {
      for (const c of db.prepare('SELECT id FROM pages WHERE parent_id=?').all(pid)) walk(c.id);
      for (const t of db.prepare('SELECT id FROM tasks WHERE page_id=? AND inline=1').all(pid)) deleteTaskRow(t.id);
      db.prepare('DELETE FROM pages WHERE id=?').run(pid); ftsDelete('page', pid); removed.push(pid);
    };
    walk(id);
  });
  return removed;
}

/* ---------- Tugas ---------- */
function reminderFor(due_at, s) {
  if (!due_at) return null;
  let t;
  if (due_at.includes('T')) t = new Date(due_at).getTime() - (Number(s.remindLead) || 0) * 60000;
  else { const [hh, mm] = String(s.remindTime || '09:00').split(':').map(Number); const [y, m, d] = due_at.split('-').map(Number); t = new Date(y, m - 1, d, hh || 9, mm || 0).getTime(); }
  return Number.isFinite(t) ? t : null;
}

function tagsOf(taskId) {
  return db.prepare('SELECT t.name FROM tags t JOIN task_tags tt ON tt.tag_id=t.id WHERE tt.task_id=? ORDER BY t.name').all(taskId).map((r) => r.name);
}
function setTags(taskId, names) {
  db.prepare('DELETE FROM task_tags WHERE task_id=?').run(taskId);
  const seen = new Set();
  for (let n of names || []) {
    n = String(n).trim().replace(/^#/, ''); if (!n || seen.has(n.toLowerCase())) continue; seen.add(n.toLowerCase());
    db.prepare('INSERT OR IGNORE INTO tags(name) VALUES(?)').run(n);
    const tg = db.prepare('SELECT id FROM tags WHERE name=?').get(n);
    db.prepare('INSERT OR IGNORE INTO task_tags(task_id, tag_id) VALUES(?,?)').run(taskId, tg.id);
  }
}
function tasksList() {
  const rows = db.prepare('SELECT * FROM tasks ORDER BY sort_order, created_at').all();
  const tagRows = db.prepare('SELECT tt.task_id, t.name FROM task_tags tt JOIN tags t ON t.id=tt.tag_id').all();
  const map = new Map();
  for (const r of tagRows) { if (!map.has(r.task_id)) map.set(r.task_id, []); map.get(r.task_id).push(r.name); }
  for (const r of rows) r.tags = map.get(r.id) || [];
  return rows;
}
function taskGet(id) { const r = db.prepare('SELECT * FROM tasks WHERE id=?').get(id); if (r) r.tags = tagsOf(id); return r || null; }
function tagsList() { return db.prepare('SELECT name FROM tags ORDER BY name').all().map((r) => r.name); }

function taskCreate(t) {
  const id = t.id || uuid(); const ts = now(); const s = settingsGetAll();
  let parent = t.parent_task_id || null;
  if (parent) { // maksimal 2 level sub-tugas di bawah tugas utama
    const p = taskGet(parent); if (!p) parent = null;
    else if (p.parent_task_id) { const gp = taskGet(p.parent_task_id); if (gp && gp.parent_task_id) parent = p.parent_task_id; }
  }
  const max = db.prepare('SELECT COALESCE(MAX(sort_order),0) m FROM tasks').get().m;
  tx(() => {
    db.prepare(`INSERT INTO tasks(id,page_id,inline,parent_task_id,title,description,status,priority,due_at,reminder_at,notified,recurrence,completed_at,sort_order,created_at,updated_at)
      VALUES(?,?,0,?,?,?,?,?,?,?,0,?,?,?,?,?)`).run(
      id, t.page_id || null, parent, t.title || 'Tugas baru', t.description || '', t.status || 'todo', t.priority || 'medium',
      t.due_at || null, reminderFor(t.due_at, s), t.recurrence ? JSON.stringify(t.recurrence) : null,
      (t.status === 'done') ? ts : null, max + 1, ts, ts);
    setTags(id, t.tags);
    ftsUpsert('task', id, t.title || 'Tugas baru', t.description || '');
  });
  return taskGet(id);
}

function addDays(d, n) { const x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
function pad(n) { return String(n).padStart(2, '0'); }
function fmtDate(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function nextDue(due_at, rule) {
  const [datePart, timePart] = due_at.split('T');
  const [y, m, d] = datePart.split('-').map(Number);
  let base = new Date(y, m - 1, d); const iv = Math.max(1, Number(rule.interval) || 1);
  let next;
  if (rule.freq === 'daily') next = addDays(base, iv);
  else if (rule.freq === 'weekly') {
    const days = (rule.days || []).map(Number);
    if (days.length) { next = null; for (let i = 1; i <= 7; i++) { const c = addDays(base, i); if (days.includes(c.getDay())) { next = c; break; } } if (!next) next = addDays(base, 7 * iv); }
    else next = addDays(base, 7 * iv);
  } else if (rule.freq === 'monthly') {
    const tm = m - 1 + iv; const ny = y + Math.floor(tm / 12); const nm = ((tm % 12) + 12) % 12;
    const last = new Date(ny, nm + 1, 0).getDate(); next = new Date(ny, nm, Math.min(d, last));
  } else return null;
  return fmtDate(next) + (timePart ? 'T' + timePart : '');
}

/* ---------- Tangkapan cepat: "beli tinta besok 14:30 !t #kuliah" ---------- */
const DAYS = { minggu: 0, ahad: 0, sunday: 0, senin: 1, monday: 1, selasa: 2, tuesday: 2, rabu: 3, wednesday: 3, kamis: 4, thursday: 4, jumat: 5, "jum'at": 5, friday: 5, sabtu: 6, saturday: 6 };
function parseQuick(text) {
  let t = ' ' + String(text || '') + ' '; const tags = []; let priority = 'medium'; let date = null; let time = null;
  t = t.replace(/\s#([\p{L}\p{N}_-]+)/gu, (m, g) => { tags.push(g); return ' '; });
  t = t.replace(/\s!(u|urgent|mendesak|t|tinggi|high|r|rendah|low)(?=\s)/gi, (m, g) => { g = g.toLowerCase(); priority = /^(u|urgent|mendesak)$/.test(g) ? 'urgent' : /^(t|tinggi|high)$/.test(g) ? 'high' : 'low'; return ' '; });
  const today = new Date(); today.setHours(0, 0, 0, 0);
  t = t.replace(/\s(hari ini|today|besok|tomorrow|lusa)(?=\s)/i, (m, g) => { g = g.toLowerCase(); date = addDays(today, /besok|tomorrow/.test(g) ? 1 : g === 'lusa' ? 2 : 0); return ' '; });
  if (!date) t = t.replace(/\s(?:hari\s)?(senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu|ahad|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?=\s)/i, (m, g) => { const want = DAYS[g.toLowerCase()]; let n = (want - today.getDay() + 7) % 7; if (n === 0) n = 7; date = addDays(today, n); return ' '; });
  t = t.replace(/\s(?:jam|pukul|at)?\s?(\d{1,2})[:.](\d{2})(?=\s)/i, (m, h, mi) => { if (+h < 24 && +mi < 60) { time = pad(+h) + ':' + mi; return ' '; } return m; });
  if (!time) t = t.replace(/\s(?:jam|pukul)\s(\d{1,2})(?=\s)/i, (m, h) => { if (+h < 24) { time = pad(+h) + ':00'; return ' '; } return m; });
  if (time && !date) date = today;
  const title = t.replace(/\s+/g, ' ').trim();
  return { title: title || String(text || '').trim(), tags, priority, due_at: date ? fmtDate(date) + (time ? 'T' + time : '') : null };
}
function taskQuickAdd(text) { const q = parseQuick(text); if (!q.title) return null; return taskCreate(q); }

function taskUpdate(id, patch) {
  const cur = taskGet(id); if (!cur) return null;
  const s = settingsGetAll(); const ts = now();
  let created = null;
  tx(() => {
    const sets = []; const vals = [];
    const plain = ['title', 'description', 'status', 'priority', 'due_at', 'parent_task_id', 'sort_order'];
    for (const k of plain) if (k in patch) { sets.push(`${k}=?`); vals.push(patch[k] === '' && k === 'due_at' ? null : patch[k]); }
    if ('recurrence' in patch) { sets.push('recurrence=?'); vals.push(patch.recurrence ? JSON.stringify(patch.recurrence) : null); }
    if ('status' in patch) {
      sets.push('completed_at=?'); vals.push(patch.status === 'done' ? (cur.completed_at || ts) : null);
      if (patch.status !== cur.status) { sets.push('notified=?'); vals.push(patch.status === 'done' ? 1 : 0); }
    }
    if ('due_at' in patch) { sets.push('reminder_at=?'); vals.push(reminderFor(patch.due_at || null, s)); sets.push('notified=?'); vals.push(0); }
    sets.push('updated_at=?'); vals.push(ts); vals.push(id);
    db.prepare(`UPDATE tasks SET ${sets.join(',')} WHERE id=?`).run(...vals);
    if ('tags' in patch) setTags(id, patch.tags);
    const nt = taskGet(id);
    if (!cur.inline) ftsUpsert('task', id, nt.title, nt.description || '');
    // Tugas berulang: saat selesai, buat kemunculan berikutnya.
    if (patch.status === 'done' && cur.status !== 'done' && cur.recurrence && cur.due_at && !cur.inline) {
      const rule = safeParse(cur.recurrence); const nd = rule && nextDue(cur.due_at, rule);
      if (nd) {
        created = taskCreate({ title: cur.title, description: cur.description, priority: cur.priority, due_at: nd, recurrence: rule, tags: cur.tags, parent_task_id: cur.parent_task_id });
        for (const sub of db.prepare('SELECT * FROM tasks WHERE parent_task_id=?').all(id)) taskCreate({ title: sub.title, priority: sub.priority, parent_task_id: created.id });
        db.prepare('UPDATE tasks SET recurrence=NULL WHERE id=?').run(id);
      }
    }
  });
  const out = taskGet(id);
  if (out.inline && out.page_id && 'status' in patch) setInlineChecked(id, out.page_id, out.status === 'done');
  return out;
}

function deleteTaskRow(id) {
  for (const c of db.prepare('SELECT id FROM tasks WHERE parent_task_id=?').all(id)) deleteTaskRow(c.id);
  db.prepare('DELETE FROM tasks WHERE id=?').run(id);
  db.prepare('DELETE FROM task_tags WHERE task_id=?').run(id);
  ftsDelete('task', id);
}
function taskDelete(id) { tx(() => deleteTaskRow(id)); return true; }
function taskSnooze(id, minutes = 15) { db.prepare('UPDATE tasks SET reminder_at=?, notified=0, updated_at=? WHERE id=?').run(now() + minutes * 60000, now(), id); return taskGet(id); }
function dueReminders() {
  return db.prepare(`SELECT * FROM tasks WHERE status IN ('todo','in_progress') AND notified=0 AND reminder_at IS NOT NULL AND reminder_at<=?`).all(now());
}
function markNotified(id) { db.prepare('UPDATE tasks SET notified=1 WHERE id=?').run(id); }
function recomputeReminders() {
  const s = settingsGetAll();
  tx(() => { for (const t of db.prepare(`SELECT id,due_at FROM tasks WHERE due_at IS NOT NULL AND status IN ('todo','in_progress')`).all()) db.prepare('UPDATE tasks SET reminder_at=? WHERE id=?').run(reminderFor(t.due_at, s), t.id); });
}

/* ---------- Backup, ekspor, impor ---------- */
function backupTo(file) { try { fs.unlinkSync(file); } catch {} db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`); return file; }
function exportAll() {
  return {
    format: 'localflow-workspace', version: 1, exported_at: now(),
    pages: db.prepare('SELECT * FROM pages').all(), tasks: tasksList(),
    settings: settingsGetAll(),
  };
}
function importAll(data, { replace = false } = {}) {
  if (!data || data.format !== 'localflow-workspace') throw new Error('Berkas bukan ekspor LocalFlow yang valid');
  tx(() => {
    if (replace) {
      db.exec('DELETE FROM pages; DELETE FROM tasks; DELETE FROM task_tags; DELETE FROM tags; DELETE FROM search; DELETE FROM fts_map;');
    }
    for (const p of data.pages || []) {
      db.prepare(`INSERT INTO pages(id,parent_id,title,icon,cover_path,is_favorite,is_archived,sort_order,doc,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET parent_id=excluded.parent_id,title=excluded.title,icon=excluded.icon,cover_path=excluded.cover_path,is_favorite=excluded.is_favorite,is_archived=excluded.is_archived,sort_order=excluded.sort_order,doc=excluded.doc,updated_at=excluded.updated_at`)
        .run(p.id, p.parent_id ?? null, p.title ?? '', p.icon ?? '', p.cover_path ?? '', p.is_favorite ?? 0, p.is_archived ?? 0, p.sort_order ?? 0, p.doc ?? '', p.created_at ?? now(), p.updated_at ?? now());
      ftsUpsert('page', p.id, p.title, docText(safeParse(p.doc)).join(' '));
    }
    for (const t of data.tasks || []) {
      db.prepare(`INSERT INTO tasks(id,page_id,inline,parent_task_id,title,description,status,priority,due_at,reminder_at,notified,recurrence,completed_at,sort_order,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET page_id=excluded.page_id,inline=excluded.inline,parent_task_id=excluded.parent_task_id,title=excluded.title,description=excluded.description,status=excluded.status,priority=excluded.priority,due_at=excluded.due_at,reminder_at=excluded.reminder_at,notified=excluded.notified,recurrence=excluded.recurrence,completed_at=excluded.completed_at,sort_order=excluded.sort_order,updated_at=excluded.updated_at`)
        .run(t.id, t.page_id ?? null, t.inline ?? 0, t.parent_task_id ?? null, t.title ?? '', t.description ?? '', t.status ?? 'todo', t.priority ?? 'medium', t.due_at ?? null, t.reminder_at ?? null, t.notified ?? 0, t.recurrence ?? null, t.completed_at ?? null, t.sort_order ?? 0, t.created_at ?? now(), t.updated_at ?? now());
      setTags(t.id, t.tags || []);
      ftsUpsert('task', t.id, t.title, t.description || '');
    }
  });
  return { pages: (data.pages || []).length, tasks: (data.tasks || []).length };
}

function seedWelcome() {
  setRaw('seeded', '1');
  const p = pageCreate({ title: 'Selamat datang di LocalFlow', icon: '👋' });
  const para = (t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] });
  const doc = { type: 'doc', content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Mulai dari sini' }] },
    para('Semua data tersimpan di komputer ini saja. Tidak ada akun, tidak ada koneksi internet.'),
    para('Ketik / di baris kosong untuk memilih jenis blok. Ketik # lalu spasi untuk judul, - lalu spasi untuk daftar.'),
    { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Tugas di dalam catatan' }] },
    para('Pilih "Tugas terlacak" dari menu / agar centang ini muncul di dashboard Hari ini.'),
    { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false, taskId: uuid() }, content: [para('Coba tandai tugas ini selesai')] }] },
  ] };
  pageSaveDoc(p.id, JSON.stringify(doc));
  const d = new Date(); const today = fmtDate(d);
  taskCreate({ title: 'Buka Pengaturan dan aktifkan "Jalankan saat Windows menyala"', priority: 'medium', due_at: today });
  taskCreate({ title: 'Coba Ctrl + Shift + Spasi untuk tambah tugas cepat dari mana saja', priority: 'low' });
}

function close() { if (db) { try { db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); } catch {} db.close(); db = null; } }

module.exports = {
  open, close, uuid, tx, parseQuick,
  api: { settingsGetAll, settingsSet, search, pagesList, pageGet, pageCreate, pageUpdate, pageSaveDoc, pageDelete,
    tasksList, taskGet, taskCreate, taskQuickAdd, taskUpdate, taskDelete, taskSnooze, tagsList },
  internal: { dueReminders, markNotified, recomputeReminders, backupTo, exportAll, importAll, settingsGetAll, settingsSet, pageGet, pagesList, docText, safeParse, getDbPath: () => dbPath, setRaw },
};
