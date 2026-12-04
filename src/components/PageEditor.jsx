import React, { useCallback, useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import StarterKit from '@tiptap/starter-kit';
import { TaskList } from '@tiptap/extension-list';
import { Table, TableRow, TableHeader, TableCell } from '@tiptap/extension-table';
import { CodeBlockLowlight } from '@tiptap/extension-code-block-lowlight';
import { Details, DetailsSummary, DetailsContent } from '@tiptap/extension-details';
import { Placeholder } from '@tiptap/extensions';
import Image from '@tiptap/extension-image';
import { DragHandle } from '@tiptap/extension-drag-handle-react';
import { common, createLowlight } from 'lowlight';
import { useApp } from '../App.jsx';
import { db, invoke, assetUrl } from '../lib.js';
import { TrackedTaskItem, Callout, SlashCommand } from './editorExt.js';
import { IcGrip, IcDownload, IcTrash } from '../icons.jsx';

const lowlight = createLowlight(common);
const EMOJI = '📝 📌 📚 💡 🎯 ✅ 🗂️ 📅 🧠 💻 🛠️ 🔬 📊 🧪 🚀 🏠 💼 🎓 📖 ✏️ 🔖 ⭐ ❤️ 🔥 🌱 🧩 📎 🔒 🎮 🎵 🍀 ☕ 🌍 🧾 📈 🗓️ ⚙️ 🧭'.split(' ');

function parseDoc(s) { try { return s ? JSON.parse(s) : null; } catch { return null; } }

// Hapus ID ganda (mis. hasil salin-tempel) supaya satu centang = satu tugas.
function dedupeTaskIds(editor) {
  const seen = new Set(); const fix = [];
  editor.state.doc.descendants((node, pos) => { if (node.type.name === 'taskItem' && node.attrs.taskId) { if (seen.has(node.attrs.taskId)) fix.push(pos); else seen.add(node.attrs.taskId); } });
  if (!fix.length) return;
  const tr = editor.state.tr; fix.forEach((pos) => tr.setNodeAttribute(pos, 'taskId', null)); tr.setMeta('addToHistory', false); editor.view.dispatch(tr);
}

export default function PageEditor({ pageId }) {
  const { reloadPages, docTick, flash } = useApp();
  const [page, setPage] = useState(null); const [title, setTitle] = useState(''); const [emojiOpen, setEmojiOpen] = useState(false);
  const dirty = useRef(false); const timer = useRef(null); const titleTimer = useRef(null); const pidRef = useRef(pageId); const editorRef = useRef(null);

  const flushDoc = useCallback(async () => {
    clearTimeout(timer.current); const ed = editorRef.current;
    if (dirty.current && ed && !ed.isDestroyed) { dirty.current = false; await db('pageSaveDoc', pidRef.current, JSON.stringify(ed.getJSON())); }
  }, []);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ codeBlock: false, link: { openOnClick: false, autolink: true } }),
      TaskList, TrackedTaskItem.configure({ nested: true }),
      Table.configure({ resizable: false }), TableRow, TableHeader, TableCell,
      CodeBlockLowlight.configure({ lowlight, defaultLanguage: null }),
      Details.configure({ persist: true }), DetailsSummary, DetailsContent,
      Callout, Image.configure({ allowBase64: false }), SlashCommand,
      Placeholder.configure({ placeholder: ({ node }) => (node.type.name === 'detailsSummary' ? 'Judul toggle' : node.type.name === 'heading' ? 'Judul' : 'Ketik “/” untuk memilih blok…'), includeChildren: true }),
    ],
    content: '',
    editorProps: {
      attributes: { 'aria-label': 'Isi catatan', spellcheck: 'false' },
      handleDOMEvents: {
        click: (view, ev) => {
          const li = ev.target.closest && ev.target.closest('li[data-task-id]');
          if (li) { const box = li.getBoundingClientRect(); if (ev.clientX > box.right - 100 && ev.target.tagName !== 'INPUT') { window.dispatchEvent(new CustomEvent('lf-open-task', { detail: li.getAttribute('data-task-id') })); return true; } }
          return false;
        },
      },
    },
    onUpdate: ({ editor: ed }) => {
      dedupeTaskIds(ed); dirty.current = true; clearTimeout(timer.current);
      timer.current = setTimeout(flushDoc, 300);
    },
  });
  editorRef.current = editor;

  const load = useCallback(async () => {
    const p = await db('pageGet', pageId); if (!p) return; setPage(p); setTitle(p.title);
    if (editor && !editor.isDestroyed) { editor.commands.setContent(parseDoc(p.doc) || '', { emitUpdate: false }); dirty.current = false; }
  }, [pageId, editor]);
  useEffect(() => { if (editor) load(); }, [editor, pageId]);

  // Dashboard mengubah centang tugas terlacak -> muat ulang isi halaman jika tidak ada edit tertunda.
  useEffect(() => {
    if (docTick.pageId === pageId && !dirty.current && editor && !editor.isDestroyed) {
      db('pageGet', pageId).then((p) => { if (p && !dirty.current) { const cur = JSON.stringify(editor.getJSON()); const next = JSON.stringify(parseDoc(p.doc)); if (cur !== next) editor.commands.setContent(parseDoc(p.doc) || '', { emitUpdate: false }); } });
    }
  }, [docTick]);

  useEffect(() => {
    const f = () => { flushDoc(); };
    window.addEventListener('beforeunload', f); document.addEventListener('visibilitychange', f);
    return () => { window.removeEventListener('beforeunload', f); document.removeEventListener('visibilitychange', f); flushDoc(); };
  }, [flushDoc]);

  const saveTitle = (v) => { setTitle(v); clearTimeout(titleTimer.current); titleTimer.current = setTimeout(async () => { await db('pageUpdate', pageId, { title: v }); reloadPages(); }, 300); };
  const patchPage = async (patch) => { const p = await db('pageUpdate', pageId, patch); setPage((x) => ({ ...x, ...p })); reloadPages(); };
  const pickCover = async () => { const n = await invoke('asset:pick'); if (n) patchPage({ cover_path: n }); };

  if (!page) return <div className="page" />;
  return (
    <div className="page">
      {page.cover_path && (
        <div className="cover" style={{ backgroundImage: `url("${assetUrl(page.cover_path)}")` }}>
          <div className="cover-acts"><button className="btn" onClick={pickCover}>Ganti sampul</button><button className="btn" onClick={() => patchPage({ cover_path: '' })}>Hapus</button></div>
        </div>
      )}
      <div className={'page-in' + (page.cover_path ? ' has-cover' : '')}>
        <div className={'page-ic' + (page.cover_path ? ' cov' : '')}>
          <button aria-label="Pilih ikon halaman" onClick={() => setEmojiOpen((v) => !v)}>{page.icon || <span className="ph">Tambah ikon</span>}</button>
          {emojiOpen && (
            <div className="emoji-pop" role="dialog" aria-label="Pilih ikon">
              {EMOJI.map((e) => <button key={e} onClick={() => { patchPage({ icon: e }); setEmojiOpen(false); }}>{e}</button>)}
              <button style={{ gridColumn: 'span 8', fontSize: 13, height: 28 }} onClick={() => { patchPage({ icon: '' }); setEmojiOpen(false); }}>Hapus ikon</button>
            </div>
          )}
        </div>
        <input className="page-title" placeholder="Tanpa judul" aria-label="Judul halaman" value={title} onChange={(e) => saveTitle(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); editor && editor.commands.focus('start'); } }} />
        <div className="page-bar">
          {!page.cover_path && <button className="btn" onClick={pickCover}>Tambah sampul</button>}
          <button className="btn" onClick={async () => { await flushDoc(); const f = await invoke('export:page', pageId); if (f) flash('Diekspor ke ' + f); }}><IcDownload style={{ width: 13, height: 13, verticalAlign: -2, marginRight: 4 }} />Ekspor Markdown</button>
          <span>Tersimpan otomatis</span>
        </div>
        {editor && (
          <>
            <DragHandle editor={editor}><div className="drag-handle" title="Seret untuk memindah blok" aria-label="Pindahkan blok"><IcGrip /></div></DragHandle>
            <BubbleMenu editor={editor} shouldShow={({ state }) => !state.selection.empty && !editor.isActive('codeBlock') && !editor.isActive('image')}>
              <div className="bubble" role="toolbar" aria-label="Format teks">
                {[['bold', 'B', 'Tebal (Ctrl+B)', () => editor.chain().focus().toggleBold().run()], ['italic', 'I', 'Miring (Ctrl+I)', () => editor.chain().focus().toggleItalic().run()], ['underline', 'U', 'Garis bawah (Ctrl+U)', () => editor.chain().focus().toggleUnderline().run()], ['strike', 'S', 'Coret', () => editor.chain().focus().toggleStrike().run()], ['code', '</>', 'Kode inline', () => editor.chain().focus().toggleCode().run()]].map(([n, l, t, run]) => (
                  <button key={n} title={t} aria-label={t} className={editor.isActive(n) ? 'on' : ''} onClick={run}>{l}</button>
                ))}
                <button title="Tautan" aria-label="Tautan" className={editor.isActive('link') ? 'on' : ''} onClick={() => { if (editor.isActive('link')) { editor.chain().focus().unsetLink().run(); return; } const u = prompt('Alamat tautan (URL):'); if (u) editor.chain().focus().setLink({ href: /^[a-z]+:/i.test(u) ? u : 'https://' + u }).run(); }}>Tautan</button>
              </div>
            </BubbleMenu>
          </>
        )}
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
