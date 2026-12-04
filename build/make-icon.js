// Membuat ikon aplikasi (PNG 512x512) tanpa dependensi: kotak membulat teal + centang putih.
const zlib = require('zlib'); const fs = require('fs');
const N = 512, SS = 3; const buf = Buffer.alloc(N * N * 4);
const sdRound = (x, y, cx, cy, hw, hh, r) => { const dx = Math.abs(x - cx) - (hw - r), dy = Math.abs(y - cy) - (hh - r); return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r; };
const segDist = (px, py, ax, ay, bx, by) => { const vx = bx - ax, vy = by - ay; const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy))); return Math.hypot(px - (ax + t * vx), py - (ay + t * vy)); };
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  let a = 0, rr = 0, gg = 0, bb = 0;
  for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
    const px = x + (sx + 0.5) / SS, py = y + (sy + 0.5) / SS;
    if (sdRound(px, py, N / 2, N / 2, 236, 236, 108) > 0) continue;
    const g = py / N; let r = 15 + 8 * g, gr = 118 - 26 * g, b = 110 - 14 * g; // gradasi teal
    const d = Math.min(segDist(px, py, 150, 270, 224, 344), segDist(px, py, 224, 344, 372, 176));
    if (d < 25) { r = 255; gr = 255; b = 255; }
    rr += r; gg += gr; bb += b; a++;
  }
  const o = (y * N + x) * 4; const k = SS * SS;
  buf[o] = a ? rr / a : 0; buf[o + 1] = a ? gg / a : 0; buf[o + 2] = a ? bb / a : 0; buf[o + 3] = Math.round(255 * a / k);
}
const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const raw = Buffer.alloc((N * 4 + 1) * N); for (let y = 0; y < N; y++) { raw[y * (N * 4 + 1)] = 0; buf.copy(raw, y * (N * 4 + 1) + 1, y * N * 4, (y + 1) * N * 4); }
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(N, 0); ihdr.writeUInt32BE(N, 4); ihdr[8] = 8; ihdr[9] = 6;
fs.writeFileSync(__dirname + '/icon.png', Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
console.log('icon.png ditulis');
