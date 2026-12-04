import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../App.jsx';
import { db } from '../lib.js';
import { IcSearch } from '../icons.jsx';

const hl = (s) => String(s || '').split(/(\[[^\]]*\])/).map((p, i) => (p.startsWith('[') && p.endsWith(']') ? <mark key={i}>{p.slice(1, -1)}</mark> : p));

export default function Palette({ onClose }) {
  const { go, newTask, newPage, reloadTasks, openTask, flash, pages, tasks } = useApp();
  const [q, setQ] = useState(''); const [res, setRes] = useState([]); const [i, setI] = useState(0); const ref = useRef(null);
  useEffect(() => { ref.current && ref.current.focus(); }, []);
  useEffect(() => { let on = true; const t = setTimeout(async () => { const r = q.trim() ? await db('search', q) : []; if (on) setRes(r); }, 50); return () => { on = false; clearTimeout(t); }; }, [q]);

  const items = useMemo(() => {
    const cmds = [
      { id: 'c-today', label: 'Buka Hari ini', hint: 'Ctrl 1', run: () => go({ kind: 'today' }) },
      { id: 'c-list', label: 'Buka Semua tugas', hint: 'Ctrl 2', run: () => go({ kind: 'list' }) },
      { id: 'c-board', label: 'Buka Papan', hint: 'Ctrl 3', run: () => go({ kind: 'board' }) },
      { id: 'c-cal', label: 'Buka Kalender', hint: 'Ctrl 4', run: () => go({ kind: 'calendar' }) },
      { id: 'c-newtask', label: 'Tugas baru', hint: 'Ctrl N', run: () => newTask() },
      { id: 'c-newpage', label: 'Halaman baru', hint: 'Ctrl Shift N', run: () => newPage(null) },
      { id: 'c-set', label: 'Buka Pengaturan', hint: 'Ctrl ,', run: () => go({ kind: 'settings' }) },
    ].filter((c) => !q.trim() || c.label.toLowerCase().includes(q.trim().toLowerCase()));
    const out = [];
    if (q.trim()) out.push({ id: 'add', group: 'Buat', label: `Tambah tugas: ${q.trim()}`, hint: 'Enter', run: async () => { const t = await db('taskQuickAdd', q); await reloadTasks(); flash('Ditambahkan: ' + (t ? t.title : '')); } });
    res.forEach((r) => out.push({ id: r.kind + r.id, group: r.kind === 'page' ? 'Halaman' : 'Tugas', label: r.title || 'Tanpa judul', sub: r.snippet, icon: r.kind === 'page' ? (pages.find((p) => p.id === r.id) || {}).icon : '', run: () => (r.kind === 'page' ? go({ kind: 'page', id: r.id }) : openTask(r.id)) }));
    cmds.forEach((c) => out.push({ ...c, group: 'Perintah' }));
    return out;
  }, [q, res, pages]);
  useEffect(() => setI(0), [q, res.length]);
  const run = async (it) => { onClose(); if (it) await it.run(); };
  const onKey = (e) => {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(items.length - 1, x + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); run(items[i]); }
  };
  useEffect(() => { const el = document.querySelector('.pal-i.on'); if (el) el.scrollIntoView({ block: 'nearest' }); }, [i]);
  let last = '';
  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="pal" role="dialog" aria-modal="true" aria-label="Palet perintah" onKeyDown={onKey}>
        <input ref={ref} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari halaman, tugas, atau ketik perintah…" aria-label="Cari" />
        <div className="pal-list" role="listbox">
          {items.map((it, idx) => {
            const g = it.group !== last ? <div className="pal-g" key={'g' + it.group}>{it.group}</div> : null; last = it.group;
            return (
              <React.Fragment key={it.id}>{g}
                <button role="option" aria-selected={idx === i} className={'pal-i' + (idx === i ? ' on' : '')} onMouseMove={() => setI(idx)} onClick={() => run(it)}>
                  {it.icon ? <span>{it.icon}</span> : it.group === 'Perintah' || it.group === 'Buat' ? <IcSearch width="15" height="15" style={{ color: 'var(--faint)' }} /> : null}
                  <span style={{ minWidth: 0 }}><span>{it.label}</span>{it.sub ? <span className="s" style={{ display: 'block' }}>{hl(it.sub)}</span> : null}</span>
                  {it.hint && <span className="k">{it.hint}</span>}
                </button>
              </React.Fragment>
            );
          })}
          {q.trim() && res.length === 0 && <div className="pal-g">Tidak ada halaman atau tugas yang cocok</div>}
        </div>
      </div>
    </div>
  );
}
