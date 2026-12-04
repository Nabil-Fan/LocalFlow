export const db = (fn, ...a) => window.lf.db(fn, ...a);
export const invoke = (ch, ...a) => window.lf.invoke(ch, ...a);

export const pad = (n) => String(n).padStart(2, '0');
export const fmtDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayStr = () => fmtDate(new Date());
export const addDays = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); return x; };
export const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const splitDue = (due) => { if (!due) return { date: '', time: '' }; const [date, time] = due.split('T'); return { date, time: time || '' }; };
export const joinDue = (date, time) => (date ? (time ? `${date}T${time}` : date) : null);

export const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
export const DAYS_LONG = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
export const DAYS_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export const STATUSES = [{ id: 'todo', label: 'Belum' }, { id: 'in_progress', label: 'Dikerjakan' }, { id: 'done', label: 'Selesai' }, { id: 'archived', label: 'Diarsipkan' }];
export const PRIORITIES = [{ id: 'urgent', label: 'Mendesak', rank: 0 }, { id: 'high', label: 'Tinggi', rank: 1 }, { id: 'medium', label: 'Sedang', rank: 2 }, { id: 'low', label: 'Rendah', rank: 3 }];
export const prioRank = (p) => (PRIORITIES.find((x) => x.id === p) || { rank: 2 }).rank;
export const statusLabel = (s) => (STATUSES.find((x) => x.id === s) || {}).label || s;
export const isActive = (t) => t.status === 'todo' || t.status === 'in_progress';

export function dueLabel(due) {
  if (!due) return '';
  const { date, time } = splitDue(due); const d = parseDate(date); const t0 = parseDate(todayStr());
  const diff = Math.round((d - t0) / 864e5);
  let base = diff === 0 ? 'Hari ini' : diff === 1 ? 'Besok' : diff === -1 ? 'Kemarin' : `${DAYS_SHORT[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`;
  return time ? `${base} ${time}` : base;
}
export const isOverdue = (t) => isActive(t) && t.due_at && splitDue(t.due_at).date < todayStr();
export const isToday = (t) => t.due_at && splitDue(t.due_at).date === todayStr();

export function recurrenceLabel(r) {
  if (!r) return '';
  const o = typeof r === 'string' ? JSON.parse(r) : r; const n = o.interval > 1 ? ` ${o.interval}` : '';
  if (o.freq === 'daily') return o.interval > 1 ? `Setiap ${o.interval} hari` : 'Harian';
  if (o.freq === 'monthly') return o.interval > 1 ? `Setiap ${o.interval} bulan` : 'Bulanan';
  if (o.freq === 'weekly') return o.days && o.days.length ? 'Setiap ' + o.days.map((d) => DAYS_LONG[d]).join(' & ') : (o.interval > 1 ? `Setiap ${o.interval} minggu` : 'Mingguan');
  return '';
}

export function buildChildren(tasks) {
  const m = new Map();
  for (const t of tasks) if (t.parent_task_id) { if (!m.has(t.parent_task_id)) m.set(t.parent_task_id, []); m.get(t.parent_task_id).push(t); }
  return m;
}
// progres sub-tugas (semua turunan)
export function progressOf(id, children) {
  let done = 0, total = 0;
  (function walk(i) { for (const c of children.get(i) || []) { total++; if (c.status === 'done') done++; walk(c.id); } })(id);
  return { done, total };
}
export const sortTasks = (a, b) => {
  const da = a.due_at || '9999', dbb = b.due_at || '9999';
  if (da !== dbb) return da < dbb ? -1 : 1;
  if (prioRank(a.priority) !== prioRank(b.priority)) return prioRank(a.priority) - prioRank(b.priority);
  return (a.sort_order || 0) - (b.sort_order || 0);
};
export const storage = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
export const assetUrl = (name) => (name ? `lf-asset://file/${name}` : '');
