import { defineConfig } from 'astro/config';
import netlify from '@astrojs/netlify';
import vercel from '@astrojs/vercel';
import fs from 'node:fs';
import { NOINDEX } from './src/config.js';

// Saat NOINDEX = true, tulis file _headers untuk Netlify supaya SEMUA file
// (termasuk gambar) membawa X-Robots-Tag. Saat false, file tidak dibuat.
const noindexHeaders = {
  name: 'noindex-headers',
  hooks: {
    'astro:build:done': ({ dir }) => {
      if (!NOINDEX) return;
      fs.writeFileSync(new URL('_headers', dir), '/*\n  X-Robots-Tag: noindex, nofollow, noarchive\n');
    },
  },
};

export default defineConfig({
  // Ganti dengan alamat asli saat launching (dipakai untuk canonical & hreflang)
  site: 'https://pmnasleman.example',
  // Halaman publik tetap statis; hanya /admin dan /api/cms yang berjalan di server (prerender = false).
  // Adapter Netlify hanya dipakai saat build/deploy. Saat `npm run dev` tidak perlu (menghindari emulator Edge yang butuh Deno).
  // Foto selalu diproses saat build (sharp -> webp) supaya tidak bergantung CDN gambar milik hosting tertentu.
  adapter: process.argv.includes('dev') ? undefined : process.env.VERCEL ? vercel({ imageService: false }) : netlify({ imageCDN: false }),
  integrations: [noindexHeaders],
  // Pengecekan Origin bawaan Astro salah menolak unggahan (multipart) di balik proxy Vercel ("Cross-site POST form submissions are forbidden").
  // Perlindungan CSRF dilakukan di src/middleware.ts (Origin harus sama dengan Host / X-Forwarded-Host) untuk /admin dan /api/cms.
  security: { checkOrigin: false },
  i18n: {
    defaultLocale: 'id',
    locales: ['id', 'en'],
    routing: { prefixDefaultLocale: false }, // Indonesia di "/", Inggris di "/en/"
  },
});
