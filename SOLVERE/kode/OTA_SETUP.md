# SOLVERE OTA Setup

1. Jalankan `ota_setup.sql` di Supabase SQL Editor.
   Jalankan ulang file ini jika sebelumnya pernah menjalankan versi lama, agar policy upload/edit/delete ikut dibuat.
2. Buka **Supabase > Authentication > Users > Add user**, lalu buat satu akun email/password khusus developer. Gunakan akun tersebut pada halaman **Firmware Updates** di website.
3. Compile firmware Arduino IDE melalui **Sketch > Export Compiled Binary**.
4. Setelah halaman developer tersedia, upload file `.bin`, versi, dan deskripsi melalui menu **Firmware Updates**. Website menghitung MD5 dan memperbarui `manifest.json` secara otomatis.

Prosedur manual berikut tetap dapat digunakan sebagai cadangan:

5. Upload file `.bin` ke Supabase Storage bucket `firmware`.
6. Hitung MD5 file `.bin`:

   ```bash
   md5 nama-firmware.bin
   ```

7. Salin `firmware/manifest.example.json` menjadi `manifest.json`, lalu isi versi, URL, catatan, dan MD5.
8. Upload `manifest.json` ke root bucket `firmware`.

Portal hanya menampilkan versi yang lebih tinggi dari versi firmware yang sedang terpasang. Semua versi baru ditampilkan dan pengguna dapat langsung memasang versi terbaru tanpa memasang versi perantara.

Portal ESP32 membaca manifest dari:

`DIHAPUS`

Pastikan partition scheme board ESP32 mendukung OTA. Hindari scheme `No OTA`.
