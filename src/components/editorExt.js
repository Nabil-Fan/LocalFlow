import { Node, Extension, mergeAttributes } from '@tiptap/core';
import { TaskItem } from '@tiptap/extension-list';
import Suggestion from '@tiptap/suggestion';
import { invoke, assetUrl } from '../lib.js';

// Tugas terlacak: taskItem dengan taskId -> muncul di dashboard.
export const TrackedTaskItem = TaskItem.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      taskId: { default: null, keepOnSplit: false, parseHTML: (el) => el.getAttribute('data-task-id'), renderHTML: (a) => (a.taskId ? { 'data-task-id': a.taskId } : {}) },
    };
  },
});

export const Callout = Node.create({
  name: 'callout', group: 'block', content: 'block+', defining: true,
  addAttributes() { return { icon: { default: '💡', parseHTML: (el) => el.getAttribute('data-icon') || '💡', renderHTML: (a) => ({ 'data-icon': a.icon }) } }; },
  parseHTML() { return [{ tag: 'div[data-callout]' }]; },
  renderHTML({ HTMLAttributes }) { return ['div', mergeAttributes({ 'data-callout': '' }, HTMLAttributes), ['div', 0]]; },
});

const ITEMS = [
  { t: 'Teks', d: 'Paragraf biasa', k: 'teks paragraf text p', ic: 'T', run: (e) => e.chain().focus().setParagraph().run() },
  { t: 'Judul 1', d: 'Judul besar', k: 'judul heading h1', ic: 'H1', run: (e) => e.chain().focus().setHeading({ level: 1 }).run() },
  { t: 'Judul 2', d: 'Judul sedang', k: 'judul heading h2', ic: 'H2', run: (e) => e.chain().focus().setHeading({ level: 2 }).run() },
  { t: 'Judul 3', d: 'Judul kecil', k: 'judul heading h3', ic: 'H3', run: (e) => e.chain().focus().setHeading({ level: 3 }).run() },
  { t: 'Daftar poin', d: 'Daftar dengan titik', k: 'daftar poin bullet list ul', ic: '•', run: (e) => e.chain().focus().toggleBulletList().run() },
  { t: 'Daftar nomor', d: 'Daftar berurutan', k: 'daftar nomor numbered ordered ol', ic: '1.', run: (e) => e.chain().focus().toggleOrderedList().run() },
  { t: 'Daftar centang', d: 'Kotak centang biasa', k: 'centang todo checkbox task', ic: '☐', run: (e) => e.chain().focus().toggleTaskList().run() },
  { t: 'Tugas terlacak', d: 'Centang yang muncul di dashboard', k: 'tugas terlacak tracked task todo', ic: '✓', run: (e) => e.chain().focus().insertContent({ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false, taskId: crypto.randomUUID() }, content: [{ type: 'paragraph' }] }] }).run() },
  { t: 'Toggle', d: 'Blok yang bisa dilipat', k: 'toggle lipat details collapse', ic: '▸', run: (e) => e.chain().focus().setDetails().run() },
  { t: 'Callout', d: 'Kotak sorotan', k: 'callout sorotan info catatan', ic: '💡', run: (e) => e.chain().focus().insertContent({ type: 'callout', attrs: { icon: '💡' }, content: [{ type: 'paragraph' }] }).run() },
  { t: 'Kode', d: 'Blok kode dengan sorotan sintaks', k: 'kode code block', ic: '</>', run: (e) => e.chain().focus().toggleCodeBlock().run() },
  { t: 'Kutipan', d: 'Kutipan teks', k: 'kutipan quote blockquote', ic: '”', run: (e) => e.chain().focus().toggleBlockquote().run() },
  { t: 'Pemisah', d: 'Garis pemisah', k: 'pemisah divider garis hr', ic: '—', run: (e) => e.chain().focus().setHorizontalRule().run() },
  { t: 'Tabel', d: 'Tabel 3×3', k: 'tabel table', ic: '▦', run: (e) => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
  { t: 'Gambar', d: 'Dari komputer (disalin ke folder aset lokal)', k: 'gambar image foto', ic: '🖼', run: async (e) => { const n = await invoke('asset:pick'); if (n) e.chain().focus().setImage({ src: assetUrl(n) }).run(); } },
];

// Menu "/" dibuat dengan DOM biasa agar ringan.
export const SlashCommand = Extension.create({
  name: 'slashCommand',
  addProseMirrorPlugins() {
    return [Suggestion({
      editor: this.editor, char: '/', startOfLine: false, allowSpaces: false,
      items: ({ query }) => { const q = query.toLowerCase().trim(); return ITEMS.filter((i) => !q || i.t.toLowerCase().includes(q) || i.k.includes(q)); },
      command: ({ editor, range, props }) => { editor.chain().focus().deleteRange(range).run(); props.run(editor); },
      render: () => {
        let el, items = [], idx = 0, cmd = null;
        const draw = () => {
          el.innerHTML = '';
          if (!items.length) { const n = document.createElement('div'); n.className = 'none'; n.textContent = 'Tidak ada blok yang cocok'; el.appendChild(n); return; }
          items.forEach((it, i) => {
            const b = document.createElement('button'); b.type = 'button'; b.className = i === idx ? 'on' : '';
            b.innerHTML = `<span class="ic"></span><span><span class="n"></span><span class="d"></span></span>`;
            b.querySelector('.ic').textContent = it.ic; b.querySelector('.n').textContent = it.t; b.querySelector('.d').textContent = it.d;
            b.addEventListener('mousedown', (ev) => { ev.preventDefault(); cmd && cmd(it); });
            b.addEventListener('mousemove', () => { if (idx !== i) { idx = i; draw(); } });
            el.appendChild(b);
          });
          const on = el.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
        };
        const place = (p) => { const r = p.clientRect && p.clientRect(); if (!r) return; const h = el.offsetHeight || 300; const top = r.bottom + 6 + h > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6; el.style.left = Math.min(r.left, innerWidth - 296) + 'px'; el.style.top = top + 'px'; };
        return {
          onStart: (p) => { el = document.createElement('div'); el.className = 'slash'; el.setAttribute('role', 'listbox'); document.body.appendChild(el); items = p.items; idx = 0; cmd = p.command; draw(); place(p); },
          onUpdate: (p) => { items = p.items; cmd = p.command; if (idx >= items.length) idx = 0; draw(); place(p); },
          onKeyDown: ({ event }) => {
            if (event.key === 'ArrowDown') { idx = (idx + 1) % Math.max(1, items.length); draw(); return true; }
            if (event.key === 'ArrowUp') { idx = (idx - 1 + items.length) % Math.max(1, items.length); draw(); return true; }
            if (event.key === 'Enter') { if (items[idx]) cmd(items[idx]); return true; }
            if (event.key === 'Escape') { el && el.remove(); el = null; return false; }
            return false;
          },
          onExit: () => { if (el) el.remove(); el = null; },
        };
      },
    })];
  },
});
