# CMS PMNA Sleman

Panel admin buatan sendiri di **`/admin`** untuk mengelola program (Sayap, Kategori, Judul, Subjudul, Deskripsi, Dokumentasi foto) dalam dua bahasa.

## Cara pakai di komputer lokal (sekarang)
```bash
npm run dev      # lalu buka http://localhost:4321/admin
```
- Login **dilewati** (bypass) selama `CMS_BYPASS_IN_DEV = true` di `src/config.js`. Bypass hanya hidup di `npm run dev`.
- Perubahan langsung tersimpan ke file (`src/data/cms/programs.json` dan `src/assets/galeri/<program>/`) dan **langsung tampil** di situs lokal.
- Mau mencoba login di lokal: jalankan dengan `CMS_FORCE_LOGIN=1` plus tiga variabel di bawah.

## Cara kerja
| Lapisan | Lokal (dev) | Produksi (Netlify) |
|---|---|---|
| Isi program | `src/data/cms/programs.json` | Netlify Blobs (`pmna-cms`) |
| Foto | `src/assets/galeri/<id>/` | Netlify Blobs |
| Situs publik | membaca file langsung | **dibangun ulang** saat "Tayangkan ke situs" ditekan |

Saat build di Netlify, `scripts/pull-cms.mjs` menarik isi terbaru dari Blobs ke file, lalu Astro membangun situs statis. Panel admin dan API berjalan sebagai fungsi server; halaman publik tetap statis (cepat).

## Login di produksi
Isi tiga variabel lingkungan di Netlify (Site configuration → Environment variables):

| Variabel | Isi |
|---|---|
| `CMS_ADMIN_EMAIL` | email admin |
| `CMS_ADMIN_PASSWORD` | password admin (panjang & unik) |
| `CMS_SESSION_SECRET` | acak minimal 24 karakter, mis. `openssl rand -hex 32` |
| `CMS_BUILD_HOOK_URL` | URL build hook Netlify (agar tombol "Tayangkan" bisa membangun ulang) |

- **Bypass tidak aktif di produksi.** Jika tiga variabel pertama belum diisi, halaman login menampilkan pesan dan tidak ada yang bisa masuk (aman secara bawaan).
- Bypass di produksi hanya menyala jika `CMS_BYPASS_AUTH=1` diisi dengan sengaja. Jangan lakukan untuk situs yang sudah dibagikan.
- Sesi: cookie `HttpOnly`, `SameSite=Strict`, `Secure`, ditandatangani HMAC-SHA256, berlaku 8 jam. Permintaan yang mengubah data juga memeriksa asal (Origin).

## Syarat agar tombol "Tayangkan ke situs" bekerja
Build hook membangun ulang dari **repo Git**, jadi situs Netlify harus terhubung ke repo (mis. GitHub) dan memakai build command `npm run build`. Situs yang dikirim lewat seret-folder / `netlify deploy` manual tidak bisa dibangun ulang dari hook.

## Deploy manual (tanpa repo)
```bash
npx netlify-cli deploy --build --prod
```
(`--build` diperlukan karena ada fungsi server; seret folder `dist` ke Netlify Drop **tidak** membawa panel admin.)

## Menambah/mengubah isi
Semua lewat panel `/admin`. Foto dikecilkan otomatis di browser (maks 1800 px, JPEG). Tidak ada foto = kartu program memakai ikon.
