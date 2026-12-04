import React, { useMemo, useState } from 'react';
import { useApp } from '../App.jsx';
import { db, storage } from '../lib.js';
import { IcToday, IcList, IcBoard, IcCal, IcPlus, IcChevron, IcStar, IcTrash, IcSettings, IcDoc } from '../icons.jsx';

const MAX_DEPTH = 5;

function Row({ page, depth, kids, expanded, toggle, dragId, setDragId }) {
  const { view, go, newPage, reloadPages, pages } = useApp();
  const [drop, setDrop] = useState(false);
  const active = view.kind === 'page' && view.id === page.id;
  const open = expanded.has(page.id);
  const isDesc = (id, anc) => { let p = pages.find((x) => x.id === id); while (p && p.parent_id) { if (p.parent_id === anc) return true; p = pages.find((x) => x.id === p.parent_id); } return false; };
  return (
    <>
      <div className={'tree-row' + (active ? ' active' : '') + (drop ? ' drop' : '')} style={{ paddingLeft: 4 + depth * 14 }} draggable
        onDragStart={(e) => { e.dataTransfer.setData('text/lf-page', page.id); setDragId(page.id); }} onDragEnd={() => setDragId(null)}
        onDragOver={(e) => { if (dragId && dragId !== page.id && !isDesc(page.id, dragId) && depth < MAX_DEPTH - 1) { e.preventDefault(); setDrop(true); } }} onDragLeave={() => setDrop(false)}
        onDrop={async (e) => { e.preventDefault(); setDrop(false); const id = e.dataTransfer.getData('text/lf-page'); if (id && id !== page.id) { await db('pageUpdate', id, { parent_id: page.id }); toggle(page.id, true); await reloadPages(); } setDragId(null); }}>
        <button className={'tree-tog' + (open ? ' open' : '')} aria-label={open ? 'Ciutkan' : 'Bentangkan'} style={{ visibility: kids.length ? 'visible' : 'hidden' }} onClick={() => toggle(page.id)}><IcChevron /></button>
        <button className="tree-label" onClick={() => go({ kind: 'page', id: page.id })} title={page.title || 'Tanpa judul'}>
          <span className="tree-ic">{page.icon || <IcDoc width="15" height="15" style={{ color: 'var(--mute)' }} />}</span>
          <span className="t">{page.title || 'Tanpa judul'}</span>
        </button>
        <span className="tree-acts">
          <button className="icon-btn" aria-label={page.is_favorite ? 'Hapus dari favorit' : 'Jadikan favorit'} onClick={async () => { await db('pageUpdate', page.id, { is_favorite: page.is_favorite ? 0 : 1 }); reloadPages(); }}><IcStar style={page.is_favorite ? { fill: 'var(--high)', color: 'var(--high)' } : null} /></button>
          {depth < MAX_DEPTH - 1 && <button className="icon-btn" aria-label="Tambah sub-halaman" onClick={async () => { toggle(page.id, true); await newPage(page.id); }}><IcPlus /></button>}
          <button className="icon-btn" aria-label="Hapus halaman" onClick={async () => { if (confirm(`Hapus “${page.title || 'Tanpa judul'}” beserta sub-halaman dan tugas terlacak di dalamnya?`)) { await db('pageDelete', page.id); await reloadPages(); } }}><IcTrash /></button>
        </span>
      </div>
      {open && kids.map((k) => <Branch key={k.id} page={k} depth={depth + 1} expanded={expanded} toggle={toggle} dragId={dragId} setDragId={setDragId} />)}
    </>
  );
}
function Branch(props) {
  const { pages } = useApp();
  const kids = pages.filter((p) => p.parent_id === props.page.id && !p.is_archived);
  return <Row {...props} kids={kids} />;
}

export default function Sidebar({ todayCount }) {
  const { view, go, pages, newTask, newPage, reloadPages } = useApp();
  const [expanded, setExpanded] = useState(() => new Set(storage.get('expanded', [])));
  const [dragId, setDragId] = useState(null); const [rootDrop, setRootDrop] = useState(false);
  const toggle = (id, force) => setExpanded((s) => { const n = new Set(s); if (force === true) n.add(id); else if (n.has(id)) n.delete(id); else n.add(id); storage.set('expanded', [...n]); return n; });
  const roots = useMemo(() => pages.filter((p) => !p.parent_id && !p.is_archived), [pages]);
  const favs = useMemo(() => pages.filter((p) => p.is_favorite && !p.is_archived), [pages]);
  const nav = [['today', 'Hari ini', IcToday], ['list', 'Semua tugas', IcList], ['board', 'Papan', IcBoard], ['calendar', 'Kalender', IcCal]];
  return (
    <aside className="side" aria-label="Navigasi">
      <button className="side-new" onClick={() => newTask()}><IcPlus width="16" height="16" /> Tugas baru <kbd>Ctrl N</kbd></button>
      <div className="side-scroll">
        {nav.map(([k, l, Ic]) => (
          <button key={k} className={'nav-item' + (view.kind === k ? ' active' : '')} onClick={() => go({ kind: k })}><Ic /> {l}{k === 'today' && todayCount > 0 && <span className="count">{todayCount}</span>}</button>
        ))}
        {favs.length > 0 && <>
          <div className="side-h">Favorit</div>
          {favs.map((p) => <button key={p.id} className={'nav-item' + (view.kind === 'page' && view.id === p.id ? ' active' : '')} onClick={() => go({ kind: 'page', id: p.id })}><span style={{ width: 16, textAlign: 'center' }}>{p.icon || <IcDoc />}</span><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.title || 'Tanpa judul'}</span></button>)}
        </>}
        <div className="side-h">Halaman <button className="icon-btn" aria-label="Halaman baru (Ctrl+Shift+N)" title="Halaman baru (Ctrl+Shift+N)" onClick={() => newPage(null)}><IcPlus /></button></div>
        <div onDragOver={(e) => { if (dragId) { e.preventDefault(); setRootDrop(true); } }} onDragLeave={() => setRootDrop(false)}
          onDrop={async (e) => { e.preventDefault(); setRootDrop(false); const id = e.dataTransfer.getData('text/lf-page'); if (id) { await db('pageUpdate', id, { parent_id: null }); await reloadPages(); } setDragId(null); }}
          style={{ minHeight: 40, borderRadius: 8, outline: rootDrop ? '2px solid var(--acc)' : 'none' }}>
          {roots.length === 0 && <div className="hint" style={{ margin: '4px 10px' }}>Belum ada halaman. Klik + untuk membuat.</div>}
          {roots.map((p) => <Branch key={p.id} page={p} depth={0} expanded={expanded} toggle={toggle} dragId={dragId} setDragId={setDragId} />)}
        </div>
      </div>
      <div className="side-foot"><button className={'nav-item' + (view.kind === 'settings' ? ' active' : '')} onClick={() => go({ kind: 'settings' })}><IcSettings /> Pengaturan</button></div>
    </aside>
  );
}
