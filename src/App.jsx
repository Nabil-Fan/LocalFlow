import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { db, invoke, storage, buildChildren, isActive, isToday, isOverdue, todayStr } from './lib.js';
import { IcToday, IcList, IcBoard, IcCal, IcSearch, IcSidebar, IcPlus, IcSettings } from './icons.jsx';
import Sidebar from './components/Sidebar.jsx';
import { TodayView, ListView, KanbanView, CalendarView } from './components/TaskViews.jsx';
import TaskDialog from './components/TaskDialog.jsx';
import PageEditor from './components/PageEditor.jsx';
import Palette from './components/Palette.jsx';
import Settings from './components/Settings.jsx';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export default function App() {
  const [tasks, setTasks] = useState([]);
  const [pages, setPages] = useState([]);
  const [settings, setSettings] = useState(null);
  const [view, setView] = useState(storage.get('view', { kind: 'today' })); // today|list|board|calendar|page|settings
  const [sideOpen, setSideOpen] = useState(storage.get('sideOpen', true));
  const [dialog, setDialog] = useState(null); // {id} atau {new:true, defaults}
  const [palette, setPalette] = useState(false);
  const [toast, setToast] = useState('');
  const [docTick, setDocTick] = useState({ pageId: null, n: 0 });
  const [hotkeyOk, setHotkeyOk] = useState(true);
  const loadedPages = useRef(false);

  const reloadTasks = useCallback(async () => setTasks(await db('tasksList')), []);
  const reloadPages = useCallback(async () => setPages(await db('pagesList')), []);
  const flash = useCallback((m) => { setToast(m); setTimeout(() => setToast(''), 2200); }, []);

  useEffect(() => {
    (async () => { setSettings(await db('settingsGetAll')); await Promise.all([reloadTasks(), reloadPages()]); loadedPages.current = true; })();
    const offs = [
      window.lf.on('data-changed', (p) => { if (!p || p.tasks) reloadTasks(); if (!p || p.pages) reloadPages(); if (p && p.docPageId) setDocTick((d) => ({ pageId: p.docPageId, n: d.n + 1 })); }),
      window.lf.on('navigate', (p) => { if (p.kind === 'task') setDialog({ id: p.id }); if (p.kind === 'page') setView({ kind: 'page', id: p.id }); }),
      window.lf.on('hotkey-status', setHotkeyOk),
      window.lf.on('settings-changed', setSettings),
    ];
    return () => offs.forEach((o) => o());
  }, [reloadTasks, reloadPages]);

  useEffect(() => { storage.set('view', view); }, [view]);
  useEffect(() => { storage.set('sideOpen', sideOpen); }, [sideOpen]);
  useEffect(() => {
    if (!settings) return;
    const apply = () => {
      const dark = settings.theme === 'dark' || (settings.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    };
    apply(); const mq = matchMedia('(prefers-color-scheme: dark)'); mq.addEventListener('change', apply); return () => mq.removeEventListener('change', apply);
  }, [settings && settings.theme]);
  useEffect(() => { const h = (e) => setDialog({ id: e.detail }); window.addEventListener('lf-open-task', h); return () => window.removeEventListener('lf-open-task', h); }, []);

  // Jika halaman yang dibuka sudah dihapus, kembali ke Hari ini.
  useEffect(() => { if (view.kind === 'page' && loadedPages.current && pages.length && !pages.some((p) => p.id === view.id)) setView({ kind: 'today' }); }, [pages, view]);

  const children = useMemo(() => buildChildren(tasks), [tasks]);

  const updateTask = useCallback(async (id, patch) => {
    setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, ...patch } : t)));
    const r = await db('taskUpdate', id, patch); await reloadTasks(); return r;
  }, [reloadTasks]);
  const createTask = useCallback(async (t) => { const r = await db('taskCreate', t); await reloadTasks(); return r; }, [reloadTasks]);
  const deleteTask = useCallback(async (id) => { await db('taskDelete', id); await reloadTasks(); }, [reloadTasks]);
  const toggleDone = useCallback((t) => updateTask(t.id, { status: t.status === 'done' ? 'todo' : 'done' }), [updateTask]);
  const newPage = useCallback(async (parent_id = null) => { const p = await db('pageCreate', { parent_id, title: '' }); await reloadPages(); setView({ kind: 'page', id: p.id }); return p; }, [reloadPages]);
  const go = useCallback((v) => setView(v), []);

  useEffect(() => {
    const onKey = (e) => {
      const ctrl = e.ctrlKey || e.metaKey; const k = e.key.toLowerCase();
      if (ctrl && k === 'k') { e.preventDefault(); setPalette(true); }
      else if (ctrl && e.shiftKey && k === 'n') { e.preventDefault(); newPage(null); }
      else if (ctrl && k === 'n') { e.preventDefault(); setDialog({ new: true }); }
      else if (ctrl && k === ',') { e.preventDefault(); setView({ kind: 'settings' }); }
      else if (ctrl && k === '\\') { e.preventDefault(); setSideOpen((v) => !v); }
      else if (ctrl && ['1', '2', '3', '4'].includes(k)) { e.preventDefault(); setView({ kind: ['today', 'list', 'board', 'calendar'][+k - 1] }); }
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [newPage]);

  const todayCount = useMemo(() => tasks.filter((t) => !t.parent_task_id && isActive(t) && (isToday(t) || isOverdue(t))).length, [tasks]);

  if (!settings) return <div className="app" />;
  const value = { tasks, pages, children, settings, setSettings, hotkeyOk, updateTask, createTask, deleteTask, toggleDone, reloadTasks, reloadPages, openTask: (id) => setDialog({ id }), newTask: (defaults) => setDialog({ new: true, defaults }), go, view, newPage, flash, docTick };

  let main;
  if (view.kind === 'today') main = <TodayView />;
  else if (view.kind === 'list') main = <ListView />;
  else if (view.kind === 'board') main = <KanbanView />;
  else if (view.kind === 'calendar') main = <CalendarView />;
  else if (view.kind === 'settings') main = <Settings />;
  else if (view.kind === 'page') main = <PageEditor key={view.id} pageId={view.id} />;

  return (
    <Ctx.Provider value={value}>
      <div className={'app' + (sideOpen ? '' : ' no-side')}>
        <header className="titlebar">
          <button className="icon-btn" title="Tampilkan/sembunyikan sidebar (Ctrl+\)" aria-label="Sidebar" onClick={() => setSideOpen((v) => !v)}><IcSidebar /></button>
          <div className="tb-brand">LocalFlow</div>
          <div className="tb-spacer" />
          <button className="tb-search" onClick={() => setPalette(true)} aria-label="Cari"><IcSearch width="14" height="14" /> Cari atau jalankan perintah <kbd>Ctrl K</kbd></button>
          <div className="tb-spacer" />
        </header>
        <Sidebar todayCount={todayCount} />
        <main className="main">{main}</main>
      </div>
      {dialog && <TaskDialog key={dialog.id || 'new'} spec={dialog} onClose={() => setDialog(null)} />}
      {palette && <Palette onClose={() => setPalette(false)} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </Ctx.Provider>
  );
}
