#ifndef STORAGE_H
#define STORAGE_H

#include <Arduino.h>
#include "sensors.h"
#include "config.h"

bool initStorage();

// Simpan sampel baru dari pembacaan sensor, return ID sampel (mulai dari 1)
int saveSample(const SensorReading &r);

// Ambil isi samples.json mentah (buat dikirim langsung ke dashboard)
String getSamplesJson();

// Update nilai vitamin C hasil lab (titrasi) untuk sampel tertentu
bool updateSampleLab(int id, float vitC);

// Hapus satu sampel
bool deleteSample(int id);

int getSampleCount();

// ----- Kalibrasi v2 -----
// Simpan hasil kalibrasi (intercept + koefisien per fitur) dari dashboard.
// Legacy linear — tetap dipakai device lama / kalibrasi linear.
bool saveCalibration(const float *coefficients, int numCoef, float intercept, float mape);

// Muat kalibrasi tersimpan. Return false kalau belum pernah dikalibrasi.
bool loadCalibration(float *coefficients, float *intercept, float *mape);

// Simpan kalibrasi mentah dari cloud (format v2: linear atau BPNN).
// Dipakai cloud_sync — menulis calibration.json apa adanya (plus modelType).
bool saveCalibrationV2(const String &calibrationJson, const String &modelType);

bool isCalibrated();

// ----- Mangga aktif -----
// ID mangga aktif (0 = global). Disimpan di LittleFS biar persist walau reboot.
long getCurrentManggaId();
bool setCurrentManggaId(long id);

#endif
