# NutriSense Mango

Deteksi vitamin C mangga non-destruktif pakai AS7263 (NIR, fitur utama),
TCS34725 (warna kulit), dan AHT20 (suhu/RH) sebagai fitur tambahan.
Terinspirasi dari metodologi jurnal *Portable Near Infrared Spectrometer
dengan Sensor AS7263 untuk Pendugaan Sifat Kimia Jeruk Siam* (Sulistyo dkk., 2021).

Fitur utama:
- **Kalibrasi per mangga** — satu mangga = satu buah fisik, diukur beberapa
  sisi, punya profil (nama), kumpulan sampel, dan kalibrasi sendiri.
- **Dua model kalibrasi**: regresi **Linear** (instan, dihitung edge function)
  dan **BPNN ensemble** (MLP 5-net, sesuai jurnal, training di container
  Python InsForge Compute).
- **ESP32 inferensi lokal** — device baca bobot NN dari cloud, hitung forward
  pass sendiri, tetap standalone walau internet mati.

## Arsitektur Cloud (Vercel + InsForge)

ESP32 adalah **edge device**: kirim data sensor ke cloud via **HTTPS REST**
(edge function InsForge), dengan **LittleFS sebagai buffer offline** (antrian
kirim + cache kalibrasi). Dashboard web di-hosting di **Vercel**, database
Postgres di **InsForge**. Training BPNN jalan di **InsForge Compute**
(Fly.io, container Python stateless — data lewat body request, tidak pegang
kredensial DB).

```
┌────────────┐   POST /train  { X: number[][], y: number[] }   ┌────────────────────┐
│ Dashboard  │ ──┐  (user JWT)                                  │  Python trainer    │
│ (Vercel)   │  │ ┌───────────────────────┐  X-Train-Token      │  (InsForge Compute)│
└────────────┘  │ │ edge function         │ ─────────────────▶ │  FastAPI + sklearn │
                ├▶│ nutrisense-calibrate  │  { mape, modelData }└────────────────────┘
┌────────────┐  │ │ (linear / bpnn)       │◀────────────────────┘
│   ESP32    │  │ └──────────┬────────────┘
│ (device)   │ ─┘            │ admin client
└────────────┘        ┌──────▼──────────┐
                      │   Postgres      │
                      │ mangga/ samples │
                      │ calibration     │
                      └─────────────────┘
```

- **Dashboard live**: DIHAPUS
- **Kalibrasi linear** dihitung server-side di edge function
  `nutrisense-calibrate` (normal equation / Gauss-Jordan).
- **Kalibrasi BPNN** di-forward ke container trainer; hasil (bobot tiap net +
  parameter scaling) disimpan ke `calibration.model_data`.
- **Offline tetap jalan**: kalau internet mati, sampel masuk antrian LittleFS
  dan terkirim otomatis begitu online. Prediksi vitamin C jalan pakai
  kalibrasi cache lokal — termasuk BPNN.

## Struktur Repo

| Path | Isi |
|---|---|
| `*.ino, sensors/, display/, model/, storage/` | Firmware ESP32 |
| `cloud_sync.h/.cpp` | WiFi + buffer offline + sync HTTPS + polling kalibrasi |
| `cloud/functions/*.ts` | Edge function InsForge (ingest + calibrate) |
| `cloud/trainer/` | Container Python BPNN trainer (InsForge Compute / Fly.io) |
| `migrations/*.sql` | Skema Postgres (mangga, samples, calibration, RLS) |
| `dashboard/` | Frontend Vite + React (deploy ke Vercel) |

## Wiring

| Komponen        | Pin ESP32          | Catatan                                      |
|------------------|--------------------|-----------------------------------------------|
| AS7263           | SDA 21 / SCL 22    | I2C, addr default 0x49                        |
| TCS34725         | SDA 21 / SCL 22    | I2C, addr default 0x29 (bus sama)             |
| AHT20            | SDA 21 / SCL 22    | I2C, addr default 0x38 (bus sama)             |
| OLED SSD1306     | SDA 21 / SCL 22    | I2C, addr default 0x3C (bus sama)             |
| Tombol ukur      | GPIO34 (D34)       | **Input-only, WAJIB pull-up eksternal 10K ke 3.3V**. Tombol menghubungkan pin ke GND saat ditekan. |

## Library Firmware (Arduino Library Manager)

- `SparkFun AS726X Arduino Library`
- `Adafruit TCS34725`
- `Adafruit AHTX0` (otomatis narik `Adafruit Unified Sensor`)
- `Adafruit SSD1306` + `Adafruit GFX Library`
- `ArduinoJson` (v6.x)
- Board package **ESP32 by Espressif Systems** (WiFi, LittleFS, HTTPClient,
  WiFiClientSecure semuanya bawaan core)

## Setup Awal (Firmware)

1. Buka `config.h`, isi `WIFI_SSID` dan `WIFI_PASSWORD`.
2. Pastikan `CLOUD_INGEST_URL`, `DEVICE_TOKEN` cocok dengan project InsForge
   kamu (lihat bagian backend di bawah).
3. Flash sketch ke ESP32 WROOM-32 lewat Arduino IDE.
4. Buka Serial Monitor (115200 baud) buat lihat status sync & IP.

Kalau WiFi gagal connect dalam 10 detik, ESP32 bikin Access Point sendiri
(`NutriSense-Mango` / (password diisi di config.h)) — device tetap bisa dipakai lokal,
tapi data baru tidak terkirim ke cloud sampai koneksi pulih (masuk antrian).

## Serial Console

| Command       | Fungsi                                                        |
|---------------|-----------------------------------------------------------------|
| `/ukur`       | Trigger pengukuran manual (pengganti tekan tombol D34)          |
| `/mangga`     | Tampilkan ID mangga aktif                                       |
| `/mangga <id>`| Set mangga aktif (0 = global/tidak ada)                        |
| `/kalibrasi`  | Tampilkan status & tipe model kalibrasi tersimpan               |
| `/data`       | Dump semua sampel tersimpan lokal (format JSON)                  |
| `/status`     | Status WiFi, cloud sync, antrian, jumlah sampel, mangga aktif   |
| `/sync`       | Paksa kirim antrian offline ke cloud                             |
| `/help`       | Tampilkan daftar command ini lagi                                |

`BUTTON_ENABLED` di `config.h` sengaja `0` sementara (GPIO34 butuh pull-up
eksternal). Ubah jadi `1` begitu tombol + resistor 10K terpasang.

## Backend (InsForge)

Project: `nutrisense-mango` (region `ap-southeast`). Semua via
`npx @insforge/cli` (CLI).

```bash
# Migration skema (mangga + kolom kalibrasi v2)
npx @insforge/cli db migrations up --all

# Secrets edge function
npx @insforge/cli secrets add INSFORGE_BASE_URL   <oss_host>
npx @insforge/cli secrets add INSFORGE_API_KEY    <api_key>
npx @insforge/cli secrets add NUTRISENSE_DEVICE_TOKEN <token>
npx @insforge/cli secrets add NUTRISENSE_USER_ID  <user_id pemilik device>

# Deploy edge functions
npx @insforge/cli functions deploy nutrisense-ingest    --file cloud/functions/nutrisense-ingest.ts
npx @insforge/cli functions deploy nutrisense-calibrate --file cloud/functions/nutrisense-calibrate.ts
npx @insforge/cli functions deploy nutrisense-command   --file cloud/functions/nutrisense-command.ts

# Secrets trainer (dipakai edge function calibrate saat modelType=bpnn)
npx @insforge/cli secrets add TRAINER_URL  <endpoint fly.dev trainer>
npx @insforge/cli secrets add TRAIN_SERVICE_TOKEN <token sama dengan env trainer>

# Deploy trainer BPNN (butuh flyctl: curl -L https://fly.io/install.sh | sh)
npx @insforge/cli compute deploy cloud/trainer --name nutrisense-trainer \
  --port 8000 --cpu shared-1x --memory 512 \
  --env '{"TRAIN_SERVICE_TOKEN":"<token>"}'

# Cek
npx @insforge/cli functions list
npx @insforge/cli compute list
npx @insforge/cli db query "SELECT count(*) FROM samples;"
```

`NUTRISENSE_USER_ID` adalah ID user (dari `auth.users`) yang "memiliki" data
device. Untuk produksi multi-user/device, rencana lanjutannya: daftarkan
device per user, token device di-provisioning per unit.

### Trainer BPNN (`cloud/trainer/`)

- `POST /train` — auth via header `X-Train-Token`. Body: `{ X, y }` (array
  2D fitur + array label). Stateless: tidak ada kredensial DB di container.
- StandardScaler pada X dan y, ensemble 5x `MLPRegressor` hidden `(8,8)`
  relu, seed beda tiap net. Bobot dibulatkan 4 desimal supaya JSON kecil.
- Response: `{ mape, sampleCount, modelData: { layers, activations, scaling,
  nets } }` — `nets` berisi `w`/`b` tiap net yang dipakai ESP32 forward pass.
- Deploy: `npx @insforge/cli compute deploy cloud/trainer ...` (lihat di atas).

## Dashboard (Vercel)

```bash
cd dashboard
npm install
cp .env.example .env   # isi VITE_INSFORGE_URL & VITE_INSFORGE_ANON_KEY

# Env persistent deployment
npx @insforge/cli deployments env set VITE_INSFORGE_URL ...
npx @insforge/cli deployments env set VITE_INSFORGE_ANON_KEY ...

# Build & deploy
npm run build
npx @insforge/cli deployments deploy dashboard
```

Halaman:
- **Beranda (`/`)** — statistik global, tabel semua sampel dengan filter chip
  per mangga, input Vit C Lab, kalibrasi linear global.
- **Mangga (`/mangga`)** — daftar profil mangga: buat/hapus, jumlah sampel &
  berlabel, status kalibrasi (model + MAPE).
- **Detail mangga (`/mangga/:id`)** — stat cards mangga, tabel sampel milik
  mangga tsb, pilih model **Linear** atau **BPNN Ensemble**, tombol
  "Hitung & Kirim Kalibrasi", progress target sampel berlabel.

## Alur Pemakaian

1. **Buat mangga**: dashboard → **Mangga** → buat "Mangga A".
2. **Kumpulkan sampel** — dua cara:
   - **Manual di device**: ketik `/mangga 1` (id Mangga A), lalu ukur beberapa
     sisi buah tsb (`/ukur` beberapa kali) → sampel ter-tag ke Mangga A.
   - **Dari website**: di halaman detail Mangga A, klik **"Mulai Kalibrasi
     (Ukur Otomatis)"** + jumlah sisi → device (yang polling command tiap
     `SYNC_INTERVAL_MS`) otomatis mengukur N kali, men-set mangga aktif ke
     Mangga A, dan mengirim datanya ke cloud.
3. **Titrasi lab**: ukur kadar vitamin C aktual tiap sampel via titrasi, isi
   di halaman detail Mangga A.
4. **Kalibrasi**: pilih model:
   - **Linear** — dihitung edge function (instan, min ~15 sampel berlabel).
   - **BPNN** — edge function kirim data ke Python trainer, bobot disimpan
     (min ~10 sampel, idealnya 40-60).
5. **Device sync** berikutnya (tiap `SYNC_INTERVAL_MS`, default 30 detik)
   mengambil kalibrasi Mangga A → prediksi lokal pakai model tsb, offline pun
   jalan.

### Kalibrasi dari Website (Command Polling)

Karena ESP32 tidak punya IP publik, dashboard tidak bisa "memanggil" device
langsung. Solusinya **command polling**:

```
dashboard ──(JWT)──▶ nutrisense-command (queue) ──▶ device_commands (pending)
ESP32 ──(X-Device-Token)──▶ nutrisense-command (poll) ──▶ { action: "ukur",
                                                             count: N, manggaId }
ESP32 set mangga aktif → doMeasurementCycle() xN → ingest → samples (mangga)
```

- Tabel `device_commands`: id, user_id, mangga_id, action, count, status
  (`pending`/`claimed`), claimed_at.
- Command yang di-claim tapi tidak selesai akan di-re-queue setelah 5 menit
  (device mati / tidak sempat eksekusi).
- Tombol "Mulai Kalibrasi" di halaman detail mangga meng-queue command;
  device mengambilnya saat polling berikutnya (max 30 detik), lalu otomatis
  mengukur & mengirim data ke mangga tsb.

## Format Kalibrasi (v2, `calibration.json` di LittleFS)

Linear:
```json
{ "version": 2, "modelType": "linear", "coefficients": [12 angka],
  "intercept": -26.1, "mape": 8.4 }
```

BPNN:
```json
{ "version": 2, "modelType": "bpnn", "mape": 5.1,
  "modelData": {
    "layers": [12, 8, 8, 1],
    "activations": ["relu", "relu", "linear"],
    "scaling": { "xMean": [12], "xStd": [12], "yMean": 25.0, "yStd": 6.0 },
    "nets": [ { "w": [[8x12],[8x8],[1x8]], "b": [[8],[8],[1]] }, ... ]
  } }
```

## Catatan Teknis

- **Urutan fitur** (harus konsisten firmware ↔ edge function ↔ dashboard ↔
  trainer): `R, S, T, U, V, W` (NIR AS7263) → `colorR, colorG, colorB,
  colorC` (TCS34725) → `temperature, humidity` (AHT20) — total 12.
- **Kalibrasi scoped**: kalau device punya mangga aktif, edge function
  mengembalikan kalibrasi mangga tsb (terbaru); tanpa mangga aktif →
  kalibrasi global (`mangga_id NULL`, kompatibel device lama).
- **TLS**: `cloud_sync.cpp` memakai `client.setInsecure()` sebagai default
  (HANYA development). Untuk produksi, isi `CLOUD_CA_CERT` di `config.h`.
- **Buffer offline**: antrian di `sync_queue.json` (max `SYNC_QUEUE_MAX`,
  default 500, FIFO). `samples.json` lokal tetap jadi histori/lab.
- **Batas BPNN di firmware**: `MAX_NN_LAYERS 4`, `MAX_NN_HIDDEN 8`,
  `MAX_NN_NETS 5` — konsisten dengan trainer hidden `(8,8)` ensemble 5.
  Kalibrasi BPNN ~8-9 KB JSON → `JSON_CALIB_CAPACITY` 40 KB (ArduinoJson
  butuh ~2x ukuran JSON untuk node internal).
- `MAX_SAMPLES` di `config.h` default 80 (histori lokal).
