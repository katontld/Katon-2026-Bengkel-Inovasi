#ifndef CONFIG_H
#define CONFIG_H

// ================== WiFi ==================
// Kalau STA gagal connect, ESP32 otomatis nyalain Access Point sendiri.
// Catatan: mode AP sekarang cuma buat konfigurasi/ad-hoc; data tetap dikirim
// ke cloud via HTTPS (butuh koneksi internet).
#define WIFI_SSID         "DIHAPUS"
#define WIFI_PASSWORD     "DIHAPUS"
#define WIFI_TIMEOUT_MS   10000
#define AP_SSID           "NutriSense-Mango"
#define AP_PASSWORD       "DIHAPUS"

// IP static Access Point. Laptop connect ke "NutriSense-Mango" lalu buka
// 192.168.4.1 di browser untuk pilih WiFi yang mau disambungkan.
#define AP_IP_OCTETS      192,168,4,1
#define AP_GATEWAY_OCTETS 192,168,4,1
#define AP_SUBNET_OCTETS  255,255,255,0

// File penyimpanan kredensial WiFi pilihan pengguna.
#define WIFI_CONFIG_FILE  "/wifi_config.json"

// ================== Pin Mapping ==================
// PENTING: GPIO34 itu input-only, TIDAK punya internal pull-up/pull-down.
// Wiring tombol: satu kaki ke GPIO34, satu kaki ke GND, DAN pasang
// resistor eksternal 10K dari GPIO34 ke 3.3V (pull-up eksternal).
#define BUTTON_PIN        34
#define BUTTON_ACTIVE_LOW true   // karena pull-up eksternal, tombol tekan = LOW

// Set ke `true` kalau tombol fisik + resistor pull-up sudah terpasang.
#define BUTTON_ENABLED    1

// Mode test: aktifkan untuk ujicoba tombol tanpa sensor.
// Cukup pencet tombol, lihat serial monitor, tidak perlu sensor terpasang.
#define TEST_MODE         1

#define I2C_SDA           21
#define I2C_SCL           22

// ================== OLED ==================
#define OLED_ADDR         0x3C
#define OLED_WIDTH        128
#define OLED_HEIGHT       64
#define OLED_RESET_PIN    -1

// ================== Firmware ==================
// Versi ini dikirim ke endpoint nutrisense-firmware buat cek OTA.
#define FIRMWARE_VERSION   "1.0.0"

// ================== Storage ==================
#define SAMPLES_FILE      "/samples.json"
#define CALIB_FILE        "/calibration.json"
#define SYNC_QUEUE_FILE   "/sync_queue.json"
#define DEVICE_ID_FILE    "/device_id.txt"
#define MANGGA_ID_FILE    "/mangga_id.txt"
#define MAX_SAMPLES       80

// ================== Cloud (InsForge) ==================
// Endpoint edge function ingest. Ganti kalau project pindah.
#define CLOUD_INGEST_URL  "DIHAPUS"
// Endpoint measurements (data pengukuran ke tabel nutrisense_measurements).
#define CLOUD_MEASUREMENTS_URL "DIHAPUS"
// Endpoint command (polling perintah dari dashboard). Ganti kalau pindah.
#define CLOUD_COMMAND_URL "DIHAPUS"
// Endpoint device state (active mangga).
#define CLOUD_DEVICE_STATE_URL "DIHAPUS"
// Token device — HARUS sama dengan secret NUTRISENSE_DEVICE_TOKEN di InsForge.
// Untuk produksi sebaiknya di-provisioning per device, bukan hardcode di sketch.
#define DEVICE_TOKEN      "DIHAPUS"
// Interval sinkronisasi + polling kalibrasi & command (ms).
// 10 detik supaya wizard kalibrasi dari dashboard responsif.
#define SYNC_INTERVAL_MS  10000
// Batas maksimal antrian offline (FIFO). Sampel terlama dibuang kalau penuh.
#define SYNC_QUEUE_MAX    500
// CA certificate (PEM) untuk TLS ke cloud. Diisi saat implementasi nyata.
// Kalau kosong, dipakai setInsecure() (HANYA untuk development).
#define CLOUD_CA_CERT     ""

// ================== Cloud buffer capacity (ArduinoJson) ==================
// Antrian offline: 500 sampel x ~150 byte JSON tiap sampel
#define JSON_QUEUE_CAPACITY  75000
// Body POST: max 500 sampel
#define JSON_BODY_CAPACITY   75000
// Response ingest: kalibrasi v2 — linear (koefisien 12 + intercept + mape)
// atau BPNN (layers, activations, scaling, 3-5 net bobot). ArduinoJson butuh
// ~2x ukuran JSON untuk internal node, jadi kalibrasi 8-10 KB perlu 32-40 KB.
#define JSON_RESP_CAPACITY   40960

// ================== Kalibrasi BPNN (forward pass di ESP32) ==================
// Batas struktur NN — trainer memakai hidden (8,8) ensemble 5, jadi batas di
// sini cukup untuk model yang dihasilkan. Jangan ubah hidden trainer tanpa
// menyesuaikan kapasitas JSON di bawah.
#define MAX_NN_LAYERS    4     // input + 2 hidden + output
#define MAX_NN_HIDDEN    8     // neuron per hidden layer (trainer: 8)
#define MAX_NN_NETS      5     // ensemble size
// Dokumen JSON kalibrasi (v2) — linear atau modelData BPNN.
// Ensemble 5x (8,8) bobot 4 desimal: JSON ~8-9 KB, node ArduinoJson ~37 KB.
#define JSON_CALIB_CAPACITY   40960

// ================== Feature Order ==================
// URUTAN INI HARUS SAMA PERSIS antara firmware & dashboard & edge function.
// index: 0=R 1=S 2=T 3=U 4=V 5=W (AS7263 NIR channels)
//        6=colorR 7=colorG 8=colorB 9=colorC (TCS34725)
//        10=temperature 11=humidity (AHT20)
#define NUM_FEATURES      12

// Jumlah pengukuran yang diambil & dirata-rata tiap kali /ukur atau tombol
// ditekan. Naikkan kalau mau lebih presisi (trade-off: makin lama per sampel).
#define NUM_AVERAGE_READINGS  3

// ID mangga aktif (0 = global / tidak ada). Dipakai untuk men-tag sampel &
// mengambil kalibrasi scoped ke mangga tsb saat sync.
#define MANGGA_NONE           0

// Batas maksimal jumlah sampel sekali perintah kalibrasi dari dashboard.
#define MAX_COMMAND_COUNT     50

#endif
