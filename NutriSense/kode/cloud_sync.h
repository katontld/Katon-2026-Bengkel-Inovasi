#ifndef CLOUD_SYNC_H
#define CLOUD_SYNC_H

#include "sensors.h"

// Setup WiFi (STA dengan fallback AP) + inisialisasi cloud sync.
// Panggil sekali di setup() setelah initStorage().
void initWiFiAndServer();

// IP saat ini (STA atau AP). Dipakai buat status di serial/OLED.
String getDeviceIP();

// Inisialisasi: baca/buat device ID, siapkan antrian offline.
// Panggil setelah initWiFiAndServer().
void initCloudSync();

// Antrikan sampel ke buffer offline lalu langsung coba kirim kalau online.
// Dipanggil dari doMeasurementCycle() setelah saveSample().
void enqueueSample(const SensorReading &r);

// Kirim data pengukuran ke tabel nutrisense_measurements (endpoint terpisah).
// Dipanggil setelah doMeasurementCycle() berhasil menyimpan sampel.
bool sendMeasurement(const SensorReading &r, float vitC, bool calibrated);

// Kirim semua sampel antrian ke cloud (HTTP POST ke edge function).
// Dipanggil otomatis dari handleCloudSync() & saat enqueueSample() online.
bool syncNow();

// Dipanggil tiap loop(): retry antrian + polling kalibrasi per SYNC_INTERVAL_MS.
void handleCloudSync();

// Jumlah sampel yang masih menunggu dikirim (buffer offline).
int getQueuedCount();

// True kalau WiFi connect & HTTP terakhir sukses.
bool isCloudOnline();

// True kalau device dalam mode AP (gagal connect ke WiFi).
bool isApMode();

// Versi kalibrasi yang tersimpan lokal (dipakai buat debug / serial).
unsigned long getCalibrationVersion();

// Poll command dari dashboard (misal: "ukur N sampel untuk mangga X").
// Fetch active mangga_id dari device_state (web set nama sebelum ukur).
bool fetchActiveMangga(long *outManggaId, String *outManggaName);

// Kalau ada command, set mangga aktif & eksekusi pengukuran batch (retry 3x
// kalau sensor gagal), lalu lapor hasil ke cloud.
// Return true kalau ada command yang dieksekusi.
bool pollCommand();

// Laporkan hasil eksekusi command ke cloud (type=result) supaya dashboard
// tahu status nyata (sukses / sensor gagal).
void reportCommandResult(long cmdId, bool success, const char *msg, int attempts);

// Tambahkan log ke buffer lokal yang bisa dibuka di http://192.168.4.1/logs.
void appendDeviceLog(const String &line);

#endif
