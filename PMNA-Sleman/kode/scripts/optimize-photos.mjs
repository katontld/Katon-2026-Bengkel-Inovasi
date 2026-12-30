// Mengecilkan foto dokumentasi dari folder client menjadi src/assets/galeri/<id-program>/NN.webp
// Jalankan:  node scripts/optimize-photos.mjs "<folder dokumentasi>"
// Foto baru? Tambahkan ke SUMBER di bawah, atau taruh langsung file NN.webp di folder program.
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2] ?? path.resolve('..', 'DOKUMENTASI KEPERLUAN LOMBA PMNA UNGGULAN');
const out = path.resolve('src/assets/galeri');
const B = '3. KEGIATAN BERSAMA';

// id program -> daftar file sumber (urutan = urutan tampil)
const SUMBER = {
  kokam: ['1. PM /KAJIAN RUTIN KOKAM/1.jpeg', '1. PM /KAJIAN RUTIN KOKAM/2.jpeg'],
  kaidah: ['1. PM /KAIDAH/1.jpeg', '1. PM /KAIDAH/2.jpeg', '1. PM /KAIDAH/3.jpeg'],
  olahraga: ['1. PM /DAKWAH OLAHRAGA/1.jpeg', '1. PM /DAKWAH OLAHRAGA/WhatsApp Image 2026-11-05 at 07.00.53.jpeg'],
  kamana: ['2. NA/KAMANA/1.jpeg', '2. NA/KAMANA/2.jpeg'],
  journaling: ['2. NA/JOURNALING/1.jpeg', '2. NA/JOURNALING/2.jpeg', '2. NA/JOURNALING/3.jpeg'],
  pashmina: ['2. NA/PASHMINA/1.jpeg', '2. NA/PASHMINA/2.jpeg'],
  takbir: ['IMG_9194.JPG', 'IMG_9033.JPG', 'IMG_8984.JPG', 'IMG_9229.JPG', 'U TAKBIR FEST AMM TRIDADI (239).JPG', 'U TAKBIR FEST AMM TRIDADI (241).JPG'].map((f) => `${B}/TAKBIR FEST/${f}`),
  upgrading: ['IMG_6451.JPG', 'IMG_6463.JPG', 'IMG_6398.JPG', 'IMG_6448.JPG'].map((f) => `${B}/UPGRADING X JAMBIDAN/${f}`),
  'bakti-sosial': [`${B}/BAKTI SOSIAL/1.jpeg`, `${B}/BAKTI SOSIAL/2.jpeg`],
  jatam: [`${B}/JATAM DAKWAH/2.jpeg`, `${B}/JATAM DAKWAH/1.jpeg`],
  peternakan: ['IMG_2969.JPG.jpeg', 'IMG_2946.JPG', 'IMG_3283.JPG', 'IMG_2821.JPG.jpeg'].map((f) => `${B}/WORKSHOP PETERNAKAN/${f}`),
  fasi: [`${B}/FASI/1.jpeg`, `${B}/FASI/2.jpeg`, `${B}/FASI/3.jpeg`],
  mewarnai: [
    `${B}/LOMBA MEWARNAI/LOMBA MEWARNAI MASJID AGUNG AMM TRIDADI/P1510318.JPG`,
    `${B}/LOMBA MEWARNAI/LOMBA MEWARNAI MILAD MU PCM/P1520617.JPG`,
    `${B}/LOMBA MEWARNAI/LOMBA MEWARNAI MILAD MU PCM/Dokumentasi Panitia Milad MU PCM.jpeg`,
    `${B}/LOMBA MEWARNAI/LOMBA MEWARNAI MASJID AGUNG AMM TRIDADI/IMG_4569.JPG`,
    `${B}/LOMBA MEWARNAI/LOMBA MEWARNAI MASJID AGUNG AMM TRIDADI/IMG_4524.JPG`,
    `${B}/LOMBA MEWARNAI/LOMBA MEWARNAI MASJID AGUNG AMM TRIDADI/IMG_4120.JPG`,
    `${B}/LOMBA MEWARNAI/LOMBA MEWARNAI MILAD MU PCM/P1520517.JPG`,
  ],
  'amm-mengajar': ['AMM MENGAJAR (7).jpg', 'IMG_2142.JPG', 'IMG_9359.JPG', 'IMG_9321.JPG', 'IMG_2103.JPG', 'AMM MENGAJAR (3).jpg'].map((f) => `${B}/AMM MENGAJAR/${f}`),
};
// takbir: file U TAKBIR pada SUMBER sudah memakai awalan folder yang benar di atas; sisanya relatif ke B/TAKBIR FEST

const MAX = 1800;
let n = 0, before = 0, after = 0;
fs.mkdirSync(out, { recursive: true });

for (const [id, files] of Object.entries(SUMBER)) {
  const dir = path.join(out, id);
  fs.mkdirSync(dir, { recursive: true });
  let i = 0;
  for (const rel of files) {
    const src = path.join(root, rel);
    if (!fs.existsSync(src)) { console.warn('TIDAK ADA:', rel); continue; }
    i += 1;
    const dst = path.join(dir, `${String(i).padStart(2, '0')}.webp`);
    await sharp(src).rotate().resize(MAX, MAX, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toFile(dst);
    before += fs.statSync(src).size; after += fs.statSync(dst).size; n += 1;
  }
}
console.log(`${n} foto: ${(before / 1e6).toFixed(0)} MB -> ${(after / 1e6).toFixed(0)} MB`);
