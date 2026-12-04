import React, { useEffect, useState } from 'react';
import { useApp } from '../App.jsx';
import { invoke } from '../lib.js';

const Switch = ({ on, set, label }) => <button className="switch" role="switch" aria-checked={on} aria-label={label} onClick={() => set(!on)} />;
const Row = ({ title, desc, children }) => <div className="set-row"><div className="l"><b>{title}</b>{desc && <span>{desc}</span>}</div>{children}</div>;

function toAccel(e) {
  const k = e.key; if (['Control', 'Shift', 'Alt', 'Meta'].includes(k)) return null;
  const mods = []; if (e.ctrlKey) mods.push('Control'); if (e.altKey) mods.push('Alt'); if (e.shiftKey) mods.push('Shift'); if (e.metaKey) mods.push('Super');
  if (!mods.length) return null;
  let key = k === ' ' ? 'Space' : k.length === 1 ? k.toUpperCase() : k.replace('Arrow', '');
  return [...mods, key].join('+');
}

export default function Settings() {
  const { settings, setSettings, hotkeyOk, flash } = useApp();
  const [info, setInfo] = useState(null); const [rec, setRec] = useState(false); const [msg, setMsg] = useState('');
  useEffect(() => { invoke('app:info').then(setInfo); }, [settings.backupDir]);
  const set = async (k, v) => { const r = await invoke('settings:set', k, v); setSettings(r.settings); return r; };
  const label = (a) => a.replace('Control', 'Ctrl').replace(/\+/g, ' + ');
  return (
    <div className="view"><div className="view-inner">
      <div className="toolbar"><h1>Pengaturan</h1></div>

      <section className="set-sec"><h3>Tampilan</h3>
        <Row title="Tema" desc="Ikuti tema Windows atau pilih sendiri."><div className="seg">{[['system', 'Ikuti sistem'], ['light', 'Terang'], ['dark', 'Gelap']].map(([k, l]) => <button key={k} className={settings.theme === k ? 'on' : ''} onClick={() => set('theme', k)}>{l}</button>)}</div></Row>
      </section>

      <section className="set-sec"><h3>Windows</h3>
        <Row title="Jalankan saat Windows menyala" desc="Dimulai otomatis saat Anda masuk ke Windows. Tidak butuh hak Administrator."><Switch on={settings.autostart} set={(v) => set('autostart', v)} label="Jalankan saat Windows menyala" /></Row>
        {info && !info.packaged && <div className="warn">Auto-start hanya aktif pada aplikasi hasil build (.exe), bukan saat mode pengembangan.</div>}
        <Row title="Mode saat dimulai" desc="Disarankan: diam di system tray agar tidak mengganggu."><div className="seg">{[['tray', 'Di system tray'], ['window', 'Buka jendela']].map(([k, l]) => <button key={k} className={settings.startMode === k ? 'on' : ''} onClick={() => set('startMode', k)}>{l}</button>)}</div></Row>
        <Row title="Tetap berjalan di tray saat jendela ditutup" desc="Diperlukan agar pengingat tugas tetap muncul. Pilih “Keluar sepenuhnya” dari menu tray untuk menutup total."><Switch on={settings.minimizeToTray} set={(v) => set('minimizeToTray', v)} label="Minimalkan ke tray saat ditutup" /></Row>
        <Row title="Pintasan tambah tugas cepat" desc="Berfungsi di mana saja, termasuk saat aplikasi di-minimize.">
          <button className="btn" style={{ minWidth: 170 }} onClick={() => setRec(true)} onBlur={() => setRec(false)}
            onKeyDown={async (e) => { if (!rec) return; e.preventDefault(); if (e.key === 'Escape') { setRec(false); return; } const a = toAccel(e); if (a) { setRec(false); const r = await set('hotkey', a); setMsg(r.hotkeyOk ? '' : 'Kombinasi ini dipakai aplikasi lain. Coba kombinasi berbeda.'); } }}>
            {rec ? 'Tekan kombinasi tombol…' : label(settings.hotkey)}</button>
        </Row>
        {(!hotkeyOk || msg) && <div className="warn" role="alert">{msg || 'Pintasan global gagal didaftarkan karena bentrok dengan aplikasi lain. Pilih kombinasi tombol yang berbeda.'}</div>}
      </section>

      <section className="set-sec"><h3>Pengingat</h3>
        <Row title="Ingatkan sebelum tenggat" desc="Untuk tugas yang punya jam."><select className="field" value={settings.remindLead} onChange={(e) => set('remindLead', +e.target.value)}>{[[0, 'Tepat waktu'], [5, '5 menit'], [15, '15 menit'], [30, '30 menit'], [60, '1 jam']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Row>
        <Row title="Jam pengingat untuk tugas tanpa jam" desc="Tugas yang hanya punya tanggal diingatkan pada jam ini."><input type="time" className="field" value={settings.remindTime} onChange={(e) => e.target.value && set('remindTime', e.target.value)} /></Row>
      </section>

      <section className="set-sec"><h3>Backup dan data</h3>
        <Row title="Backup otomatis" desc="Menyimpan salinan database dan memutar versi lama."><Switch on={settings.backupEnabled} set={(v) => set('backupEnabled', v)} label="Backup otomatis" /></Row>
        <Row title="Seberapa sering"><div className="seg">{[['daily', 'Harian'], ['weekly', 'Mingguan']].map(([k, l]) => <button key={k} className={settings.backupFreq === k ? 'on' : ''} onClick={() => set('backupFreq', k)}>{l}</button>)}</div></Row>
        <Row title="Versi yang disimpan"><input type="number" min="1" max="60" className="field" style={{ width: 80 }} value={settings.backupKeep} onChange={(e) => set('backupKeep', Math.max(1, +e.target.value || 7))} /></Row>
        <Row title="Folder backup" desc={info ? info.backupDir : ''}>
          <button className="btn" onClick={async () => { await invoke('backup:chooseDir'); }}>Ganti…</button>
          <button className="btn" onClick={() => invoke('backup:openFolder')}>Buka</button>
        </Row>
        <Row title="Cadangkan sekarang" desc={settings.lastBackupAt ? 'Terakhir: ' + new Date(Number(settings.lastBackupAt)).toLocaleString('id-ID') : 'Belum pernah'}><button className="btn primary" onClick={async () => { const f = await invoke('backup:now'); flash('Backup dibuat'); const r = await invoke('app:info'); setInfo(r); }}>Cadangkan</button></Row>
        <Row title="Ekspor workspace" desc="ZIP berisi data (JSON), halaman dalam Markdown, dan gambar."><button className="btn" onClick={async () => { const f = await invoke('export:workspace'); if (f) flash('Diekspor ke ' + f); }}>Ekspor…</button></Row>
        <Row title="Impor workspace" desc="Dari ZIP/JSON ekspor LocalFlow."><button className="btn" onClick={async () => { const r = await invoke('import:workspace'); if (r) flash(`Diimpor: ${r.pages} halaman, ${r.tasks} tugas`); }}>Impor…</button></Row>
      </section>

      <section className="set-sec"><h3>Tentang</h3>
        <Row title={'LocalFlow ' + (info ? info.version : '')} desc="Semua data tersimpan lokal. Aplikasi ini tidak membuat koneksi internet apa pun."><span /></Row>
        {info && <div className="set-row"><div className="l"><b>Lokasi database</b><span className="mono">{info.dbPath}</span></div></div>}
      </section>
    </div></div>
  );
}
