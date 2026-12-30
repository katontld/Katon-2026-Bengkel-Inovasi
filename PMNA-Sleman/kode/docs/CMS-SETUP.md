# Menyiapkan CMS agar bisa dipakai di situs publik (Vercel + Supabase)

Di komputer sendiri (`npm run dev`) CMS langsung bekerja tanpa pengaturan apa pun.
Agar CMS bisa dipakai client dari alamat situs sebenarnya, siapkan hal berikut **sekali saja**.

## 1. Buat proyek Supabase (gratis)
1. Daftar/masuk di https://supabase.com, klik **New project** (nama bebas, mis. `pmna-cms`, pilih region terdekat).
2. Buka **SQL Editor → New query**, tempel isi `docs/supabase-setup.sql`, klik **Run**.
   (Membuat tabel `cms_kv` dan bucket foto privat `cms-media`.)
3. Buka **Project Settings → API**, catat:
   - **Project URL** → untuk `SUPABASE_URL`
   - **service_role key** (rahasia!) → untuk `SUPABASE_SERVICE_ROLE_KEY`

## 2. Buat Deploy Hook di Vercel
Project → **Settings → Git → Deploy Hooks** → buat hook (nama `cms`, branch `main`) → salin URL-nya.

## 3. Isi Environment Variables di Vercel
Project → **Settings → Environment Variables** (centang Production):

| Nama | Isi |
|---|---|
| `SUPABASE_URL` | Project URL dari langkah 1 |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key dari langkah 1 |
| `VERCEL_DEPLOY_HOOK_URL` | URL deploy hook dari langkah 2 |
| `CMS_ADMIN_EMAIL` | email login admin |
| `CMS_ADMIN_PASSWORD` | kata sandi admin (panjang & unik) |
| `CMS_SESSION_SECRET` | teks acak minimal 24 karakter |

> Jangan menaruh kunci-kunci ini di kode atau chat. Hanya di pengaturan Vercel.
> Setelah mengisi, lakukan **Redeploy** agar terbaca.

## 4. Cara kerja
- Client membuka `/admin`, login, lalu menambah/mengubah program & foto. Foto apa pun (JPEG/PNG/WebP) otomatis diubah ke **WebP**.
- Data & foto tersimpan di Supabase. Klik **Tayangkan ke situs** → Vercel membangun ulang situs (1–3 menit), mengambil isi terbaru dari Supabase.
- Situs publik tetap statis dan cepat; Supabase hanya dipakai CMS dan saat proses build.
