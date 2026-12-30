#ifndef DISPLAY_H
#define DISPLAY_H

#include "sensors.h"

bool initDisplay();
void showIdle(int sampleCount, bool calibrated);
// Mode kalibrasi: ditampilkan saat WiFi tersambung tapi model belum siap
// (sampel belum cukup) — seluruh proses kalibrasi dikendalikan dari website.
void showCalibrationMode(int sampleCount);
void showMeasuring();
void showMeasuringProgress(int step, int total);
void showError(const char *line1, const char *line2 = "");
void showResult(const SensorReading &r, float vitC, bool calibrated);
void showMessage(const String &line1, const String &line2 = "");
void showWifiConnecting(int phase, const String &ssid = "");

// Tampilan saat mencoba konek ke WiFi: ikon wifi + animasi loading berputar.
// phase 0..7 — panggil berulang tiap ~300ms biar animasi jalan.
void showWifiConnecting(int phase);

// Tampilan saat command kalibrasi dari website dieksekusi: nama mangga +
// step/total yang sinkron dengan wizard di web.
void showCalibrationStep(const String &manggaName, int step, int total);

// Tampilan saat gagal konek & device jadi Access Point: nama hotspot +
// password (untuk dipakai memilih/config WiFi), dengan ikon wifi.
void showAPInfo(const String &apSsid, const String &apPassword);

#endif
