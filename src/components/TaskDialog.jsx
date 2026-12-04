import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../App.jsx';
import { DAYS_SHORT, PRIORITIES, STATUSES, db, joinDue, splitDue } from '../lib.js';
import { IcX, IcTrash } from '../icons.jsx';
import { Check } from './TaskViews.jsx';

function Subtasks({ parentId, level, tasks, children }) {
  const { toggleDone, createTask, updateTask, deleteTask } = useApp();
  const [adding, setAdding] = useState(null);
  const list = children.get(parentId) || [];
  return (
    <>
      {list.map((s) => (
        <React.Fragment key={s.id}>
          <div className={'sub' + (level > 1 ? ' l2' : '')}>
            <Check task={s} onToggle={toggleDone} />
            <input className="edit" defaultValue={s.title} aria-label="Judul sub-tugas" style={s.status === 'done' ? { textDecoration: 'line-through', color: 'var(--faint)' } : null}
              onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== s.title) updateTask(s.id, { title: v }); }}
              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
            {level < 2 && <button className="icon-btn" title="Tambah sub-tugas di bawah ini" aria-label="Tambah sub-tugas" onClick={() => setAdding(adding === s.id ? null : s.id)}>+</button>}
            <button className="icon-btn" aria-label="Hapus sub-tugas" onClick={() => deleteTask(s.id)}><IcTrash /></button>
          </div>
          {level < 2 && <Subtasks parentId={s.id} level={2} tasks={tasks} children={children} />}
          {adding === s.id && (
            <div className="sub l2"><input className="field grow" autoFocus placeholder="Sub-tugas…" onKeyDown={async (e) => { if (e.key === 'Enter' && e.currentTarget.value.trim()) { await createTask({ title: e.currentTarget.value.trim(), parent_task_id: s.id }); e.currentTarget.value = ''; } if (e.key === 'Escape') setAdding(null); }} /></div>
          )}
        </React.Fragment>
      ))}
    </>
  );
}

export default function TaskDialog({ spec, onClose }) {
  const { tasks, children, pages, updateTask, createTask, deleteTask, go } = useApp();
  const existing = useMemo(() => (spec.id ? tasks.find((t) => t.id === spec.id) : null), [spec.id]); // draft diambil sekali
  const d0 = splitDue((existing && existing.due_at) || (spec.defaults && spec.defaults.due_at) || '');
  const rule0 = existing && existing.recurrence ? JSON.parse(existing.recurrence) : null;
  const [f, setF] = useState({
    title: existing ? existing.title : '', description: existing ? existing.description || '' : '', status: existing ? existing.status : 'todo',
    priority: existing ? existing.priority : 'medium', date: d0.date, time: d0.time, tags: existing ? existing.tags : [],
    freq: rule0 ? rule0.freq : '', interval: rule0 ? rule0.interval || 1 : 1, days: rule0 ? rule0.days || [] : [],
  });
  const [tagIn, setTagIn] = useState(''); const [subIn, setSubIn] = useState(''); const [saving, setSaving] = useState(false);
  const allTags = useMemo(() => [...new Set(tasks.flatMap((t) => t.tags))], [tasks]);
  const titleRef = useRef(null);
  useEffect(() => { if (!existing && titleRef.current) titleRef.current.focus(); }, []);
  if (spec.id && !existing) return null;
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const inline = existing && existing.inline;
  const page = inline ? pages.find((p) => p.id === existing.page_id) : null;

  const addTag = (raw) => { const v = raw.trim().replace(/^#/, ''); if (v && !f.tags.some((x) => x.toLowerCase() === v.toLowerCase())) set('tags', [...f.tags, v]); setTagIn(''); };
  const save = async () => {
    if (saving) return; if (!f.title.trim() && !inline) { titleRef.current && titleRef.current.focus(); return; }
    setSaving(true);
    const tagsFinal = tagIn.trim() ? [...f.tags, tagIn.trim().replace(/^#/, '')] : f.tags;
    const patch = { description: f.description, status: f.status, priority: f.priority, due_at: joinDue(f.date, f.date ? f.time : ''), tags: tagsFinal,
      recurrence: f.freq && f.date && !inline ? { freq: f.freq, interval: Math.max(1, +f.interval || 1), days: f.freq === 'weekly' ? f.days : [] } : null };
    if (!inline) patch.title = f.title.trim();
    if (existing) await updateTask(existing.id, patch); else await createTask({ ...patch, title: f.title.trim() });
    onClose();
  };
  const del = async () => { if (existing && confirm('Hapus tugas ini beserta sub-tugasnya?')) { await deleteTask(existing.id); onClose(); } };
  const onKey = (e) => { if (e.key === 'Escape') onClose(); if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); save(); } };

  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={onKey}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={existing ? 'Edit tugas' : 'Tugas baru'}>
        <div className="modal-h"><h2>{existing ? 'Edit tugas' : 'Tugas baru'}</h2><button className="icon-btn" aria-label="Tutup" onClick={onClose}><IcX /></button></div>
        <div className="modal-b">
          {inline ? (
            <div><div style={{ fontSize: 18, fontWeight: 650 }}>{existing.title}</div>
              <button className="note-link" onClick={() => { if (page) { go({ kind: 'page', id: page.id }); onClose(); } }}>Judul diedit di catatan{page ? `: ${page.title || 'Tanpa judul'}` : ''}</button></div>
          ) : <input ref={titleRef} className="title-in" placeholder="Judul tugas" aria-label="Judul tugas" value={f.title} onChange={(e) => set('title', e.target.value)} />}
          <div className="grid3">
            <label className="f">Tenggat<input type="date" className="field" value={f.date} onChange={(e) => set('date', e.target.value)} /></label>
            <label className="f">Jam<input type="time" className="field" value={f.time} disabled={!f.date} onChange={(e) => set('time', e.target.value)} /></label>
            <label className="f">Prioritas<select className="field" value={f.priority} onChange={(e) => set('priority', e.target.value)}>{PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
          </div>
          <div className="grid2">
            <label className="f">Status<select className="field" value={f.status} onChange={(e) => set('status', e.target.value)}>{STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
            <label className="f">Pengulangan
              <select className="field" value={f.freq} disabled={!f.date || inline} onChange={(e) => set('freq', e.target.value)}>
                <option value="">Tidak berulang</option><option value="daily">Harian</option><option value="weekly">Mingguan</option><option value="monthly">Bulanan</option>
              </select>
            </label>
          </div>
          {!f.date && !inline && <div className="hint" style={{ margin: '-6px 0 0' }}>Atur tenggat untuk mengaktifkan pengingat dan pengulangan.</div>}
          {f.freq && (
            <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
              <label className="f" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>Setiap<input type="number" min="1" max="99" className="field" style={{ width: 64 }} value={f.interval} onChange={(e) => set('interval', e.target.value)} />{f.freq === 'daily' ? 'hari' : f.freq === 'weekly' ? 'minggu' : 'bulan'}</label>
              {f.freq === 'weekly' && <div className="wd" role="group" aria-label="Hari">{[1, 2, 3, 4, 5, 6, 0].map((d) => <button key={d} type="button" className={f.days.includes(d) ? 'on' : ''} aria-pressed={f.days.includes(d)} onClick={() => set('days', f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d])}>{DAYS_SHORT[d]}</button>)}</div>}
            </div>
          )}
          <div className="f">Tag
            <div className="chips">
              {f.tags.map((t) => <span className="tag" key={t}>{t}<button aria-label={'Hapus tag ' + t} onClick={() => set('tags', f.tags.filter((x) => x !== t))}>×</button></span>)}
              <input list="alltags" aria-label="Tambah tag" placeholder={f.tags.length ? '' : 'Ketik tag lalu Enter'} value={tagIn} onChange={(e) => setTagIn(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); e.stopPropagation(); addTag(tagIn); } else if (e.key === 'Backspace' && !tagIn && f.tags.length) set('tags', f.tags.slice(0, -1)); }} />
              <datalist id="alltags">{allTags.map((t) => <option key={t} value={t} />)}</datalist>
            </div>
          </div>
          <label className="f">Catatan<textarea className="field" value={f.description} placeholder="Detail, tautan, atau konteks…" onChange={(e) => set('description', e.target.value)} /></label>
          {existing && (
            <div className="f">Sub-tugas
              <div><Subtasks parentId={existing.id} level={1} tasks={tasks} children={children} />
                <div className="sub-add" style={{ marginTop: 6 }}><input className="field grow" placeholder="Tambah sub-tugas lalu Enter" aria-label="Tambah sub-tugas" value={subIn} onChange={(e) => setSubIn(e.target.value)}
                  onKeyDown={async (e) => { if (e.key === 'Enter' && subIn.trim()) { e.preventDefault(); e.stopPropagation(); await createTask({ title: subIn.trim(), parent_task_id: existing.id }); setSubIn(''); } }} /></div></div>
            </div>
          )}
        </div>
        <div className="modal-f">
          {existing && <button className="btn danger" onClick={del}>Hapus</button>}
          <div className="grow" />
          <button className="btn" onClick={onClose}>Batal</button>
          <button className="btn primary" onClick={save}>Simpan <kbd style={{ marginLeft: 6, background: 'transparent', color: 'inherit', borderColor: 'rgba(255,255,255,.4)' }}>Ctrl ↵</kbd></button>
        </div>
      </div>
    </div>
  );
}
