# Laporan Project: NutriSense Mango

Alat deteksi kadar vitamin C mangga tanpa merusak buah (non-destruktif), memakai sensor near-infrared dan dashboard web.

## Ringkasan
- **Tujuan:** menduga vitamin C mangga dari pengukuran sensor, tanpa perlu uji laboratorium (titrasi) pada tiap buah.
- **Dashboard:** https://ggp6m32w.insforge.site
- **Kode:** folder [`kode/`](kode/) di repo ini (salinan dari repo `katontld/nutrisense`). Password WiFi dan token device di `config.h` sengaja diganti placeholder pada salinan ini.

## Cara kerja
- Sensor AS7263 (NIR) sebagai fitur utama, TCS34725 (warna kulit) dan AHT20 (suhu/kelembapan) sebagai fitur tambahan.
- Metodenya terinspirasi jurnal pendugaan sifat kimia jeruk siam dengan spektrometer NIR portabel (Sulistyo dkk., 2021).
- Satu mangga = satu buah fisik, diukur dari beberapa sisi, dengan profil dan kalibrasi sendiri.
- Dua model kalibrasi: regresi linear (dihitung di edge function) dan BPNN ensemble 5 jaringan (dilatih di container Python).
- ESP32 menghitung prediksi sendiri dari bobot model yang diambil dari cloud, sehingga tetap jalan saat internet mati. Data yang belum terkirim diantrekan di LittleFS dan dikirim saat online.

## Arsitektur
- **Perangkat:** ESP32 (firmware di folder utama `kode/`).
- **Cloud:** edge function InsForge, database Postgres, dan container Python (FastAPI, scikit-learn) untuk pelatihan BPNN.
- **Dashboard:** Vite + React, di-hosting di Vercel.

## Berkas pendukung di repo
Skrip pelatihan model (`train_rf_model.py`), data prediksi (CSV), dan dua grafik perbandingan hasil: `nutrisense_vs_titrasi.png` dan `selisih_per_mangga.png`.

## Status
- Pada pemeriksaan ini aku hanya membaca README dan struktur repo. Akurasi model dan hasil uji tidak kuverifikasi, jadi angka error (MAPE) sebaiknya diisi dari data sebenarnya.
- Commit terakhir di repo sumber: 8 Nov 2026 (kurva spektrum NIR interaktif dan ringkasan di dashboard depan).
