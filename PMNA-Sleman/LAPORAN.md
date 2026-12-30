# Laporan Project: Website PMNA Sleman

Situs profil bersama Pimpinan Cabang Pemuda Muhammadiyah (PCPM) dan Pimpinan Cabang Nasyiatul Aisyiyah (PCNA) Sleman, dalam bahasa Indonesia dan Inggris.

## Ringkasan
- **Tujuan:** menampilkan profil organisasi, program kerja, dan dokumentasi kegiatan dalam satu situs, serta memberi pengurus cara memperbarui isinya sendiri tanpa menyentuh kode.
- **Alamat:** `pmna-sleman.id` dan `www.pmna-sleman.id`. Saat ini situs masih berstatus draft dan belum diindeks mesin pencari (`noindex`) sampai peluncuran resmi.
- **Kode:** folder [`kode/`](kode/) di repo ini (salinan dari repo `katontld/Website-PMNA-Sleman`).

## Teknologi
- Astro 5 (halaman publik statis), dua bahasa (ID dan EN).
- Gambar diproses saat build menjadi WebP dengan sharp.
- Hosting di Vercel; data dan foto CMS di Supabase (tabel `cms_kv` dan bucket privat `cms-media`).

## Fitur situs publik
- Beranda dengan hero, bagian Tentang, struktur organisasi, dan daftar program.
- Halaman detail tiap program (tentang, makna, tujuan, dokumentasi foto). Bagian yang kosong otomatis tidak ditampilkan.
- Dwibahasa dengan alamat `/` (Indonesia) dan `/en/` (Inggris).
- Foto hero di-preload agar tampil cepat.

## Fitur CMS (`/admin`)
- Login admin dengan sesi bertanda tangan dan perlindungan CSRF.
- Tambah, ubah, dan hapus program; unggah banyak foto sekaligus (dikonversi ke WebP).
- Simpan otomatis, bar Simpan melayang di bawah, tampilan nyaman di HP.
- Atur urutan program dalam kelompok sayap (Pemuda Muhammadiyah, Nasyiatul Aisyiyah, bersama).
- Tombol **Tayangkan ke situs** yang memicu build ulang Vercel, dengan status build (membangun, selesai) dan halaman **Riwayat tayang** berisi catatan perubahan, tanggal dan jam WIB.

## Cara kerja singkat
Pengurus mengubah konten di CMS, data tersimpan di Supabase. Saat menekan Tayangkan, Vercel membangun ulang situs statis dengan mengambil data dan foto terbaru dari Supabase. Situs publik tetap cepat dan tidak bergantung pada database saat dikunjungi.

## Status dan yang belum
- Alur CMS dan tombol Tayangkan sudah terbukti jalan di produksi (build selesai, status berubah hijau).
- Halaman Riwayat dan unggah banyak foto di produksi belum diuji penuh.
- Konten masih kurang: tempat Bakti Sosial, mitra di banyak program, beberapa subjudul.
- Terjemahan Inggris masih perlu dikonfirmasi pihak organisasi.
- Pengujian di HP sungguhan belum dilakukan.
- Rencana: video di CMS, backup data, dan penggantian alamat `site` ke domain final saat peluncuran.
