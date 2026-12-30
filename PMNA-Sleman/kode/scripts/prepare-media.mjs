// Membuat thumbnail kecil foto dokumentasi ke public/cms-media/<id>/<nama>
// dipakai panel admin untuk menampilkan foto yang sudah ada sebelum diunggah ulang.
import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';

const root = 'src/assets/galeri';
const out = 'public/cms-media';
let n = 0;
try {
  for (const id of await fs.readdir(root)) {
    const dir = path.join(root, id);
    if (!(await fs.stat(dir)).isDirectory()) continue;
    await fs.mkdir(path.join(out, id), { recursive: true });
    for (const f of await fs.readdir(dir)) {
      if (!/\.(jpe?g|webp)$/i.test(f)) continue;
      const dst = path.join(out, id, f);
      try { await fs.access(dst); continue; } catch { /* buat baru */ }
      await sharp(path.join(dir, f)).resize(560, 560, { fit: 'inside' }).webp({ quality: 70 }).toFile(dst);
      n++;
    }
  }
  console.log(`[prepare-media] ${n} thumbnail baru`);
} catch (e) { console.warn('[prepare-media] dilewati:', e?.message ?? e); }
