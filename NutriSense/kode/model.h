#ifndef MODEL_H
#define MODEL_H

#include "sensors.h"

// Estimasi vitamin C (mg/100g) dari fitur sensor menggunakan kalibrasi
// tersimpan (format v2). Mendukung model "linear" (koefisien) dan "bpnn"
// (ensemble MLP, forward pass lokal di ESP32).
// Return false kalau belum ada kalibrasi valid.
bool predictVitaminC(const SensorReading &r, float *outVitC);

// Estimasi vitamin C (mg/100g) pakai Random Forest yang di-bake langsung
// ke firmware (rf_model.h + rf_scaling.h). Bekerja offline & instan tanpa
// perlu kalibrasi tersimpan di LittleFS. Selalu return true.
bool predictVitaminC_RF(const SensorReading &r, float *outVitC);

// Kembalikan "linear" / "bpnn" / "" (belum ada kalibrasi).
const char *getCalibrationModelType();

#endif
