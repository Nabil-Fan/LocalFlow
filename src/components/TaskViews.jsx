import React, { useMemo, useState } from 'react';
import { useApp } from '../App.jsx';
import { DAYS_LONG, DAYS_SHORT, MONTHS, PRIORITIES, STATUSES, addDays, db, dueLabel, fmtDate, isActive, isOverdue, isToday, parseDate, prioRank, progressOf, recurrenceLabel, sortTasks, splitDue, todayStr } from '../lib.js';
import { IcCheck, IcClock, IcRepeat, IcPlus, IcLeft, IcRight, IcDoc } from '../icons.jsx';

export function Check({ task, onToggle }) {
  const done = task.status === 'done';
  return (
    <button className={`chk p-${task.priority} ${done ? 'done' : ''}`} role="checkbox" aria-checked={done} aria-label={done ? 'Tandai belum selesai' : 'Tandai selesai'} onClick={(e) => { e.stopPropagation(); onToggle(task); }}>
      <IcCheck />
    </button>
  );
}

export function TaskRow({ task }) {
  const { toggleDone, openTask, children, pages } = useApp();
  const prog = progressOf(task.id, children);
  const overdue = isOverdue(task); const today = isToday(task) && isActive(task);
  const page = task.page_id ? pages.find((p) => p.id === task.page_id) : null;
  return (
    <div className={'row' + (task.status === 'done' ? ' is-done' : '')}>
      <Check task={task} onToggle={toggleDone} />
      <button className="row-main" onClick={() => openTask(task.id)}>
        <span className="row-title">{task.title}</span>
        <span className="row-meta">
          {task.due_at && <span className={'badge' + (overdue ? ' overdue' : today ? ' today' : '')}><IcClock />{dueLabel(task.due_at)}</span>}
          {task.recurrence && <span className="badge" title={recurrenceLabel(task.recurrence)}><IcRepeat />{recurrenceLabel(task.recurrence)}</span>}
          {prog.total > 0 && <span className="badge prog">{prog.done}/{prog.total} selesai</span>}
          {page && <span className="badge"><IcDoc />{page.title || 'Tanpa judul'}</span>}
          {task.tags.map((t) => <span className="tag" key={t}>{t}</span>)}
        </span>
      </button>
      <span className={`pdot ${task.priority}`} title={(PRIORITIES.find((p) => p.id === task.priority) || {}).label} />
    </div>
  );
}

const Rows = ({ list }) => <div className="rows">{list.map((t) => <TaskRow key={t.id} task={t} />)}</div>;

function Capture({ status }) {
  const { reloadTasks, flash } = useApp();
  const [v, setV] = useState('');
  return (
    <>
      <div className="capture">
        <IcPlus width="18" height="18" style={{ color: 'var(--acc)' }} />
        <input aria-label="Tambah tugas" placeholder="Tambah tugas…" value={v} onChange={(e) => setV(e.target.value)}
          onKeyDown={async (e) => { if (e.key === 'Enter' && v.trim()) { const t = await db('taskQuickAdd', v); setV(''); await reloadTasks(); if (t) flash('Ditambahkan: ' + t.title); } }} />
      </div>
      <p className="hint">Contoh: <em>kirim laporan besok 14:30 !t #kuliah</em> — !t tinggi, !u mendesak, #tag, besok / jumat / jam 14:30</p>
    </>
  );
}

export function TodayView() {
  const { tasks } = useApp();
  const now = new Date(); const t0 = todayStr();
  const top = tasks.filter((t) => !t.parent_task_id);
  const overdue = top.filter(isOverdue).sort(sortTasks);
  const today = top.filter((t) => isActive(t) && isToday(t)).sort(sortTasks);
  const inbox = top.filter((t) => isActive(t) && !t.due_at).sort((a, b) => prioRank(a.priority) - prioRank(b.priority) || a.created_at - b.created_at);
  const startDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const doneToday = top.filter((t) => t.status === 'done' && t.completed_at >= startDay).sort((a, b) => b.completed_at - a.completed_at);
  const totalToday = today.length + doneToday.length + overdue.length;
  const pct = totalToday ? Math.round((doneToday.length / totalToday) * 100) : 0;
  return (
    <div className="view"><div className="view-inner">
      <div className="today-head">
        <div className="today-num">{now.getDate()}</div>
        <div className="today-meta">
          <h1>{DAYS_LONG[now.getDay()]}, {MONTHS[now.getMonth()]} {now.getFullYear()}</h1>
          <p>{overdue.length + today.length === 0 ? 'Tidak ada tugas yang menunggu hari ini.' : `${overdue.length + today.length} tugas menunggu${overdue.length ? `, ${overdue.length} terlambat` : ''}.`}</p>
          <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin="0" aria-valuemax="100" aria-label="Progres hari ini"><i style={{ width: pct + '%' }} /></div>
        </div>
      </div>
      <Capture />
      {overdue.length > 0 && <section className="sec"><h2 className="sec-h danger">Terlambat <span className="n">{overdue.length}</span></h2><Rows list={overdue} /></section>}
      <section className="sec"><h2 className="sec-h">Hari ini <span className="n">{today.length}</span></h2>
        {today.length ? <Rows list={today} /> : <div className="empty">Belum ada tugas bertenggat hari ini. Ketik di kolom atas, mis. “rapat hari ini 15:00”.</div>}</section>
      <section className="sec"><h2 className="sec-h">Kotak masuk <span className="n">{inbox.length}</span></h2>
        {inbox.length ? <Rows list={inbox} /> : <div className="empty">Kotak masuk kosong. Tugas tanpa tanggal akan muncul di sini.</div>}</section>
      {doneToday.length > 0 && <details className="sec"><summary className="sec-h">Selesai hari ini <span className="n">{doneToday.length}</span></summary><Rows list={doneToday} /></details>}
    </div></div>
  );
}

export function ListView() {
  const { tasks } = useApp();
  const [group, setGroup] = useState('date'); const [show, setShow] = useState('active'); const [q, setQ] = useState('');
  const groups = useMemo(() => {
    let list = tasks.filter((t) => !t.parent_task_id);
    if (show === 'active') list = list.filter(isActive); else if (show === 'done') list = list.filter((t) => t.status === 'done');
    if (q.trim()) { const s = q.toLowerCase(); list = list.filter((t) => t.title.toLowerCase().includes(s) || t.tags.some((g) => g.toLowerCase().includes(s))); }
    list = [...list].sort(sortTasks);
    const m = new Map(); const put = (k, t) => { if (!m.has(k)) m.set(k, []); m.get(k).push(t); };
    const t0 = todayStr(); const wk = fmtDate(addDays(new Date(), 7));
    for (const t of list) {
      if (group === 'date') { const d = t.due_at ? splitDue(t.due_at).date : ''; put(!d ? '5|Tanpa tanggal' : d < t0 ? '0|Terlambat' : d === t0 ? '1|Hari ini' : d <= wk ? '2|7 hari ke depan' : '3|Nanti', t); }
      else if (group === 'priority') put(prioRank(t.priority) + '|' + PRIORITIES.find((p) => p.id === t.priority).label, t);
      else if (group === 'status') put(STATUSES.findIndex((s) => s.id === t.status) + '|' + STATUSES.find((s) => s.id === t.status).label, t);
      else if (t.tags.length) t.tags.forEach((g) => put('1|' + g, t)); else put('9|Tanpa tag', t);
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'id', { numeric: true })).map(([k, v]) => [k.split('|')[1], v]);
  }, [tasks, group, show, q]);
  return (
    <div className="view"><div className="view-inner">
      <div className="toolbar">
        <h1>Semua tugas</h1>
        <div className="seg" role="group" aria-label="Kelompokkan">{[['date', 'Tanggal'], ['priority', 'Prioritas'], ['tag', 'Tag'], ['status', 'Status']].map(([k, l]) => <button key={k} className={group === k ? 'on' : ''} onClick={() => setGroup(k)}>{l}</button>)}</div>
        <div className="seg" role="group" aria-label="Tampilkan">{[['active', 'Aktif'], ['all', 'Semua'], ['done', 'Selesai']].map(([k, l]) => <button key={k} className={show === k ? 'on' : ''} onClick={() => setShow(k)}>{l}</button>)}</div>
        <input className="field grow" style={{ minWidth: 160 }} placeholder="Saring tugas…" aria-label="Saring tugas" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {groups.length === 0 && <div className="empty">Tidak ada tugas yang cocok.</div>}
      {groups.map(([name, list]) => <section className="sec" key={name}><h2 className={'sec-h' + (name === 'Terlambat' ? ' danger' : '')}>{name} <span className="n">{list.length}</span></h2><Rows list={list} /></section>)}
    </div></div>
  );
}

export function KanbanView() {
  const { tasks, updateTask, openTask, reloadTasks } = useApp();
  const [over, setOver] = useState(null); const [dragId, setDragId] = useState(null);
  const cols = STATUSES.filter((s) => s.id !== 'archived');
  const top = tasks.filter((t) => !t.parent_task_id);
  return (
    <div className="view view-wide">
      <div className="toolbar"><h1>Papan</h1><span className="hint" style={{ margin: 0 }}>Seret kartu antar kolom untuk mengubah status.</span></div>
      <div className="kanban">
        {cols.map((c) => {
          let list = top.filter((t) => t.status === c.id);
          list = c.id === 'done' ? list.sort((a, b) => (b.completed_at || 0) - (a.completed_at || 0)).slice(0, 60) : list.sort(sortTasks);
          return (
            <section key={c.id} className={'col' + (over === c.id ? ' over' : '')}
              onDragOver={(e) => { e.preventDefault(); setOver(c.id); }} onDragLeave={() => setOver((o) => (o === c.id ? null : o))}
              onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData('text/plain') || dragId; const t = tasks.find((x) => x.id === id); if (t && t.status !== c.id) updateTask(id, { status: c.id }); setDragId(null); }}>
              <h2 className="col-h">{c.label} <span className="n">{list.length}</span></h2>
              <div className="col-body">
                {list.map((t) => {
                  return (
                    <article key={t.id} className={'card' + (dragId === t.id ? ' drag' : '')} draggable tabIndex={0}
                      onDragStart={(e) => { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move'; setDragId(t.id); }} onDragEnd={() => setDragId(null)}
                      onClick={() => openTask(t.id)} onKeyDown={(e) => { if (e.key === 'Enter') openTask(t.id); }}>
                      <div className="card-t"><span className={`pdot ${t.priority}`} /><span>{t.title}</span></div>
                      <div className="row-meta">
                        {t.due_at && <span className={'badge' + (isOverdue(t) ? ' overdue' : isToday(t) ? ' today' : '')}><IcClock />{dueLabel(t.due_at)}</span>}
                        {t.tags.map((g) => <span className="tag" key={g}>{g}</span>)}
                      </div>
                    </article>
                  );
                })}
              </div>
              <input className="col-add" placeholder="+ Tambah di sini" aria-label={'Tambah tugas ke ' + c.label}
                onKeyDown={async (e) => { if (e.key === 'Enter' && e.currentTarget.value.trim()) { const v = e.currentTarget.value; e.currentTarget.value = ''; const q = await db('taskQuickAdd', v); if (q && c.id !== 'todo') await db('taskUpdate', q.id, { status: c.id }); await reloadTasks(); } }} />
            </section>
          );
        })}
      </div>
    </div>
  );
}

export function CalendarView() {
  const { tasks, openTask, newTask } = useApp();
  const [mode, setMode] = useState('month'); const [anchor, setAnchor] = useState(() => new Date());
  const days = useMemo(() => {
    if (mode === 'week') { const s = addDays(anchor, -anchor.getDay()); return Array.from({ length: 7 }, (_, i) => addDays(s, i)); }
    const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1); const s = addDays(first, -first.getDay());
    const rows = Math.ceil((first.getDay() + new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate()) / 7);
    return Array.from({ length: rows * 7 }, (_, i) => addDays(s, i));
  }, [anchor, mode]);
  const byDay = useMemo(() => { const m = new Map(); for (const t of tasks) { if (!t.due_at || t.status === 'archived') continue; const d = splitDue(t.due_at).date; if (!m.has(d)) m.set(d, []); m.get(d).push(t); } for (const l of m.values()) l.sort(sortTasks); return m; }, [tasks]);
  const shift = (n) => setAnchor((a) => (mode === 'week' ? addDays(a, 7 * n) : new Date(a.getFullYear(), a.getMonth() + n, 1)));
  const t0 = todayStr(); const max = mode === 'week' ? 30 : 3;
  const title = mode === 'week' ? `${days[0].getDate()} ${MONTHS[days[0].getMonth()].slice(0, 3)} – ${days[6].getDate()} ${MONTHS[days[6].getMonth()].slice(0, 3)} ${days[6].getFullYear()}` : `${MONTHS[anchor.getMonth()]} ${anchor.getFullYear()}`;
  return (
    <div className="view view-wide">
      <div className="toolbar">
        <h1>{title}</h1>
        <button className="icon-btn" aria-label="Sebelumnya" onClick={() => shift(-1)}><IcLeft /></button>
        <button className="btn" onClick={() => setAnchor(new Date())}>Hari ini</button>
        <button className="icon-btn" aria-label="Berikutnya" onClick={() => shift(1)}><IcRight /></button>
        <div className="grow" />
        <div className="seg">{[['month', 'Bulan'], ['week', 'Minggu']].map(([k, l]) => <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{l}</button>)}</div>
      </div>
      <div className="cal">
        <div className="cal-head">{DAYS_SHORT.map((d) => <div key={d}>{d}</div>)}</div>
        <div className={'cal-grid ' + mode}>
          {days.map((d) => {
            const k = fmtDate(d); const list = byDay.get(k) || [];
            return (
              <div key={k} className={'cell' + (k === t0 ? ' is-today' : '') + (mode === 'month' && d.getMonth() !== anchor.getMonth() ? ' out' : '')} onClick={() => newTask({ due_at: k })}>
                <div className="cell-d">{d.getDate()}</div>
                {list.slice(0, max).map((t) => <button key={t.id} className={`chip ${t.priority}${t.status === 'done' ? ' done' : ''}`} title={t.title} onClick={(e) => { e.stopPropagation(); openTask(t.id); }}>{splitDue(t.due_at).time ? splitDue(t.due_at).time + ' ' : ''}{t.title}</button>)}
                {list.length > max && <div className="more">+{list.length - max} lagi</div>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
