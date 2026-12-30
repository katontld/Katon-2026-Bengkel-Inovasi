# Laporan Project: SOLVERE

Dashboard pemantauan kualitas air secara real-time untuk sistem pengolahan limbah cair laundry.

## Ringkasan
- **Tujuan:** memantau parameter kualitas air (pH, TDS, kekeruhan) dari sensor ESP32 secara langsung, dengan riwayat dan laporan.
- **Kode:** folder [`kode/`](kode/) di repo ini (salinan dari repo `katontld/solvere`).

## Fitur
- **Dashboard:** pemantauan sensor real-time lewat MQTT, grafik tren 50 titik data, kartu status sensor, tabel pembacaan terbaru, status perangkat dan sinyal WiFi.
- **Laporan historis:** filter rentang tanggal, jenis laporan (mentah, per jam, harian, bulanan), ekspor CSV, grafik tren.
- **Kalibrasi sensor (khusus developer):** kalibrasi multi-titik untuk pH, TDS, dan kekeruhan, dengan pembacaan langsung dari ESP32.
- **Pengaturan sistem (khusus developer):** ambang peringatan, nama dan interval perangkat, email peringatan.
- Dua peran akun: developer dan client.
- Dukungan pembaruan firmware OTA (lihat `OTA_SETUP.md`) dan keepalive Supabase lewat GitHub Actions.

## Teknologi
React 19 + Vite, Tailwind CSS, Recharts, MQTT.js lewat WebSocket, Supabase (PostgreSQL dan Auth), konfigurasi deploy Vercel.

## Status
- Aku hanya membaca README dan struktur repo, tidak menjalankan aplikasinya. Alamat situs live belum kucantumkan karena tidak ada di repo.
- Commit terakhir di repo sumber: 14 Jun 2026 ("Simplify monitoring status displays").
