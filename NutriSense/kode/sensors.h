#ifndef SENSORS_H
#define SENSORS_H

#include <Arduino.h>
#include "config.h"

struct SensorReading {
  float nir[6];       // R, S, T, U, V, W (AS7263)
  float colorR, colorG, colorB, colorC;  // TCS34725
  float temperature, humidity;           // AHT20
  bool valid;

  // Susun jadi array fitur dengan urutan konsisten (lihat config.h)
  void toFeatureArray(float* out) const {
    out[0] = nir[0]; out[1] = nir[1]; out[2] = nir[2];
    out[3] = nir[3]; out[4] = nir[4]; out[5] = nir[5];
    out[6] = colorR; out[7] = colorG; out[8] = colorB; out[9] = colorC;
    out[10] = temperature; out[11] = humidity;
  }
};

bool initSensors();

// Ulangi inisialisasi sensor tanpa memulai ulang I2C dari nol.
// Berguna setelah WiFi diinisialisasi, karena pada beberapa board power glitch
// saat radio aktif bisa bikin sensor pertama kali gagal di-probe.
bool reinitSensors();

SensorReading readAllSensors();

// Ambil beberapa kali pengukuran berturut-turut lalu dirata-rata, biar noise
// sensor lebih kecil (std deviation turun ~sqrt(numReadings) kali).
SensorReading readAllSensorsAveraged(int numReadings);

void printSensorReading(const SensorReading &r);


#endif
