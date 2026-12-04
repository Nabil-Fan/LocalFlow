# LocalFlow

karna gw malas langganan notion, jadi gw buat app sendiri

Aplikasi desktop Windows: To-Do List + catatan berbasis blok (ala Notion), 100% offline.

## Memakai
- `LocalFlow-Setup-1.0.0.exe` : installer per-pengguna (tanpa Administrator). Windows akan menampilkan peringatan SmartScreen karena belum ditandatangani: klik "More info" lalu "Run anyway".
- `LocalFlow-1.0.0-portable.exe` : satu file. Pertama kali dijalankan diekstrak ke `%LOCALAPPDATA%\LocalFlow-Portable\1.0.0`; data disimpan di folder `LocalFlowData` di samping file .exe.

Pintasan: Ctrl+Shift+Spasi (tambah cepat, global), Ctrl+K (cari/perintah), Ctrl+N (tugas baru), Ctrl+Shift+N (halaman baru), Ctrl+1..4 (tampilan), Ctrl+, (pengaturan), Ctrl+\ (sidebar).

## Membangun ulang
```
npm install --ignore-scripts
npm run build:ui
npx electron-builder --win --x64 --dir      # menghasilkan release/win-unpacked
# lalu (Windows) : makensis installer/installer.nsi  dan  installer/portable.nsi
```
Catatan: `electron-builder --win nsis` di Windows akan membuat installer sendiri; skrip NSIS di `installer/` dibuat agar bisa dibangun tanpa wine.
