/*
  NutriSense Mango
  -----------------
  Deteksi vitamin C mangga non-destruktif pakai AS7263 (NIR utama),
  TCS34725 (warna kulit) & AHT20 (suhu/RH) sebagai fitur tambahan.

  - Tombol di GPIO34 (D34) buat trigger pengukuran.
    GPIO34 itu INPUT-ONLY, WAJIB pull-up eksternal 10K ke 3.3V,
    tombol menghubungkan pin ke GND saat ditekan (active LOW).
  - Data sampel disimpan di LittleFS (samples.json), persist walau mati listrik.
  - Dashboard kalibrasi di-hosting sendiri oleh ESP32 (buka IP-nya di browser),
    perhitungan regresi 100% JavaScript di browser, TANPA Python/server eksternal.
  - Setelah dikalibrasi, device baca sensor -> estimasi vitamin C langsung
    tampil di OLED, device jalan standalone tanpa laptop.

  === Library yang perlu diinstall (Library Manager Arduino IDE) ===
  - SparkFun AS726X Arduino Library
  - Adafruit TCS34725
  - Adafruit AHTX0 (otomatis install Adafruit Unified Sensor sbg dependency)
  - Adafruit SSD1306 + Adafruit GFX Library
  - ArduinoJson (versi 6.x)
  - ESPAsyncWebServer + AsyncTCP (dependency-nya, versi ESP32)
  - ESP32 board package (buat LittleFS, WiFi bawaan)
*/

#include "config.h"
#include "sensors.h"
#include "display.h"
#include "storage.h"
#include "model.h"
#include "cloud_sync.h"
#include "serial_console.h"

#if BUTTON_ENABLED
static bool buttonPrevState = HIGH;  // idle = HIGH (pull-up eksternal)
static unsigned long lastDebounce = 0;
static const unsigned long DEBOUNCE_MS = 250;
static bool measuring = false;  // Flag: sedang dalam sesi pengukuran
#endif

// Non-static: dipanggil dari sini (tombol D34) ATAU dari serial_console.cpp
// lewat command "/ukur" - berguna selama OLED/tombol fisik belum terpasang.
bool doMeasurementCycle() {
  Serial.printf("[MEASURE] Membaca sensor (%dx, diambil rata-rata)...\n", NUM_AVERAGE_READINGS);
  appendDeviceLog("[MEASURE] Mulai membaca sensor.");

  // Tampilkan loading untuk setiap pembacaan
  for (int i = 1; i <= NUM_AVERAGE_READINGS; i++) {
    showMeasuringProgress(i, NUM_AVERAGE_READINGS);
    delay(300);  // Jeda biar user lihat progress
  }

  // Re-init I2C sebelum baca (pastikan sensor response)
  reinitSensors();

  // Baca rata-rata dari beberapa pembacaan (penting untuk RF model)
  SensorReading r = readAllSensorsAveraged(NUM_AVERAGE_READINGS);

  // Ambil pembacaan individu untuk logging
  SensorReading rSingle = readAllSensors();
  printSensorReading(rSingle);

  if (!r.valid) {
    showError("Sensor error!", "Cek koneksi I2C");
    Serial.println("[MEASURE] Salah satu sensor gagal dibaca. Cek wiring I2C.");
    appendDeviceLog("[MEASURE] Sensor gagal dibaca.");
    delay(3000);  // Tampilkan error 3 detik
    return false;
  }

  int id = saveSample(r);
  Serial.printf("[MEASURE] Sampel #%d tersimpan.\n", id);
  appendDeviceLog("[MEASURE] Sampel #" + String(id) + " tersimpan.");

  appendDeviceLog(
    "[SENSOR] R:" + String(r.nir[0], 1) + " S:" + String(r.nir[1], 1) +
    " T:" + String(r.nir[2], 1) + " U:" + String(r.nir[3], 1) +
    " V:" + String(r.nir[4], 1) + " W:" + String(r.nir[5], 1));
  appendDeviceLog(
    "[SENSOR] RGB:" + String((int)r.colorR) + "," + String((int)r.colorG) + "," +
    String((int)r.colorB) + " C:" + String((int)r.colorC) +
    " Suhu:" + String(r.temperature, 1) + "C RH:" + String(r.humidity, 1) + "%");

  // Kirim ke cloud (antrian dulu kalau offline, otomatis sync kalau online)
  enqueueSample(r);
  appendDeviceLog("[CLOUD] Sampel diantrikan.");

  float vitC = 0;
  bool valid = false;
  bool calibrated = predictVitaminC(r, &vitC);

  if (calibrated) {
    // prediksi dari linear/bpnn berhasil
    valid = true;
    Serial.printf("[MEASURE] Estimasi Vitamin C: %.2f mg/100g\n", vitC);
    appendDeviceLog("[MEASURE] Estimasi Vitamin C: " + String(vitC, 2) + " mg/100g");
  } else {
    // Random Forest on-device
    if (predictVitaminC_RF(r, &vitC)) {
      valid = true;
      Serial.printf("[MEASURE] Estimasi RF (on-device): %.2f mg/100g\n", vitC);
      appendDeviceLog("[MEASURE] Estimasi RF: " + String(vitC, 2) + " mg/100g");
      calibrated = true;
    } else {
      // Sensor reading di luar range training → tidak bisa diprediksi
      Serial.println("[MEASURE] Prediksi gagal: data sensor di luar range.");
      appendDeviceLog("[MEASURE] Prediksi gagal: data di luar range.");
    }
  }

  // Kirim data pengukuran ke tabel nutrisense_measurements
  sendMeasurement(r, vitC, valid);

  if (valid) {
    showResult(r, vitC, calibrated);
  } else {
    showError("Data tidak valid!", "Di luar sample buah mangga");
    delay(3000);
  }
  return valid;
}

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("\n=== NutriSense Mango booting ===");
#if TEST_MODE
  Serial.println("*** MODE TEST AKTIF - Tanpa sensor ***");
  Serial.println("Pencet tombol untuk ujicoba.");
#endif

  pinMode(BUTTON_PIN, INPUT);  // input-only pin, pull-up harus eksternal (hardware)
  Serial.printf("[SETUP] Button pin: GPIO%d\n", BUTTON_PIN);

  if (!initDisplay()) {
    Serial.println("[SETUP] OLED gagal init, lanjut tanpa display.");
  } else {
    showMessage("NutriSense Mango", "Booting...");
  }

  if (!initSensors()) {
    Serial.println("[SETUP] Ada sensor yang gagal init, cek wiring I2C.");
  }

  if (!initStorage()) {
    showMessage("Storage error!", "LittleFS gagal mount");
    Serial.println("[SETUP] LittleFS gagal, data tidak akan tersimpan.");
  }

  initWiFiAndServer();

  // Setelah radio WiFi aktif, beberapa board ESP32 kena power glitch sehingga
  // probe sensor pertama kali bisa gagal. Probe ulang di sini supaya /ukur
  // dan command dari dashboard tidak langsung dianggap sensor error.
  if (!reinitSensors()) {
    Serial.println("[SETUP] Sensor masih gagal setelah WiFi aktif, cek wiring I2C.");
  }

  initCloudSync();
  initSerialConsole();

  // RF model sudah di-embed, tidak perlu sync kalibrasi dari cloud
  Serial.println("[SETUP] Model RF embedded. Tidak perlu sync kalibrasi.");

  // Debug: cek status kalibrasi
  Serial.printf("[SETUP] Calibration: YES (RF embedded)\n");
  Serial.printf("[SETUP] Cloud online: %s\n", isCloudOnline() ? "YES" : "NO");
  Serial.printf("[SETUP] AP mode: %s\n", isApMode() ? "YES" : "NO");

  if (isApMode()) {
    // AP mode: showAPInfo sudah dipanggil di initWiFiAndServer()
    Serial.println("[SETUP] Device dalam AP mode. Buka http://192.168.4.1 untuk konfigurasi WiFi.");
  } else {
    showMessage("Siap!", "IP: " + getDeviceIP());
    Serial.println("=== Setup selesai, device siap dipakai ===");
    Serial.println("Data sensor dikirim ke cloud (InsForge).");
    Serial.println("Buka dashboard di: DIHAPUS");
  }
  delay(2000);
}

void loop() {
  handleSerialConsole();
  handleCloudSync();

#if BUTTON_ENABLED
  bool buttonState = digitalRead(BUTTON_PIN);

  // Deteksi tombol ditekan (transisi HIGH -> LOW, active LOW) + debounce
  if (buttonState == LOW && buttonPrevState == HIGH &&
      millis() - lastDebounce > DEBOUNCE_MS && !measuring) {
    lastDebounce = millis();
    measuring = true;
#if TEST_MODE
    Serial.printf("[TEST] Tombol ditekan! (millis: %lu)\n", millis());
#endif
    doMeasurementCycle();
    measuring = false;
    showIdle(getSampleCount(), isCalibrated());
  }
  buttonPrevState = buttonState;
#endif

  // Refresh layar idle tiap beberapa detik biar info jumlah sampel update.
  // Kalau WiFi tersambung tapi model belum dikalibrasi → mode kalibrasi
  // (seluruh proses kalibrasi dikendalikan dari website).
  static unsigned long lastIdleRefresh = 0;
  if (millis() - lastIdleRefresh > 5000) {
    lastIdleRefresh = millis();
    bool cal = isCalibrated();
    bool cloud = isCloudOnline();
    Serial.printf("[LOOP] Cloud: %s, Calibrated: %s (RF embedded)\n", cloud ? "YES" : "NO", cal ? "YES" : "NO");
    if (cloud && !cal) {
      showCalibrationMode(getSampleCount());
    } else {
      showIdle(getSampleCount(), cal);
    }
  }
}
