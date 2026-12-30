#include "sensors.h"
#include <Wire.h>
#include <math.h>
#include <AS726X.h>            // Nama library di Library Manager: "SparkFun AS726X Arduino Library", tapi nama file header-nya "AS726X.h"
#include <Adafruit_TCS34725.h> // Library: "Adafruit TCS34725"
#include <Adafruit_AHTX0.h>    // Library: "Adafruit AHTX0"

static AS726X as7263;
static Adafruit_TCS34725 tcs = Adafruit_TCS34725(TCS34725_INTEGRATIONTIME_50MS, TCS34725_GAIN_4X);
static Adafruit_AHTX0 aht;

static bool as7263Ok = false;
static bool tcsOk = false;
static bool ahtOk = false;

bool initSensors() {
  Wire.begin(I2C_SDA, I2C_SCL);
  return reinitSensors();
}

bool reinitSensors() {
  as7263Ok = as7263.begin();
  if (!as7263Ok) Serial.println("[SENSOR] AS7263 tidak terdeteksi!");

  tcsOk = tcs.begin();
  if (!tcsOk) Serial.println("[SENSOR] TCS34725 tidak terdeteksi!");

  ahtOk = aht.begin();
  if (!ahtOk) Serial.println("[SENSOR] AHT20 tidak terdeteksi!");

  return as7263Ok && tcsOk && ahtOk;
}

SensorReading readAllSensors() {
  SensorReading r;
  r.valid = false;

  if (as7263Ok) {
    // Pakai versi WithBulb: LED nyala HANYA saat pengukuran, lalu mati lagi.
    // Ini yang direkomendasikan library-nya sendiri (hindari sensor kepanasan
    // & jaga konsistensi kondisi cahaya antar pengukuran), bukan nyala terus.
    int result = as7263.takeMeasurementsWithBulb();
    if (result != 0) {
      // Pengukuran gagal/timeout. Jangan pakai nilai lama, tandai invalid.
      for (int i = 0; i < 6; i++) r.nir[i] = NAN;
    } else {
      // 6 channel NIR AS7263: R(610nm) S(680nm) T(730nm) U(760nm) V(810nm) W(860nm)
      r.nir[0] = as7263.getCalibratedR();
      r.nir[1] = as7263.getCalibratedS();
      r.nir[2] = as7263.getCalibratedT();
      r.nir[3] = as7263.getCalibratedU();
      r.nir[4] = as7263.getCalibratedV();
      r.nir[5] = as7263.getCalibratedW();
    }
  } else {
    for (int i = 0; i < 6; i++) r.nir[i] = 0;
  }

  if (tcsOk) {
    uint16_t red, green, blue, clear;
    tcs.getRawData(&red, &green, &blue, &clear);
    r.colorR = red; r.colorG = green; r.colorB = blue; r.colorC = clear;
  } else {
    r.colorR = r.colorG = r.colorB = r.colorC = 0;
  }

  if (ahtOk) {
    sensors_event_t humEvt, tempEvt;
    aht.getEvent(&humEvt, &tempEvt);
    r.temperature = tempEvt.temperature;
    r.humidity = humEvt.relative_humidity;
  } else {
    r.temperature = 0; r.humidity = 0;
  }

  r.valid = as7263Ok && tcsOk && ahtOk;

  // AS726X bisa mengembalikan 0xFF pada register saat I2C glitch, yang
  // direkonstruksi jadi NaN. Jangan simpan bacaan rusak itu; tandai invalid.
  for (int i = 0; i < 6; i++) {
    if (isnan(r.nir[i]) || isinf(r.nir[i])) {
      r.valid = false;
      break;
    }
  }

  // AHT20 juga bisa balikin nilai sampah saat bus I2C bermasalah.
  if (isnan(r.temperature) || isinf(r.temperature) ||
      isnan(r.humidity) || isinf(r.humidity) ||
      r.temperature < -40.0f || r.temperature > 125.0f ||
      r.humidity < 0.0f || r.humidity > 100.0f) {
    r.valid = false;
  }

  return r;
}

SensorReading readAllSensorsAveraged(int numReadings) {
  if (numReadings < 1) numReadings = 1;

  SensorReading sum;
  for (int i = 0; i < 6; i++) sum.nir[i] = 0;
  sum.colorR = sum.colorG = sum.colorB = sum.colorC = 0;
  sum.temperature = sum.humidity = 0;
  int validCount = 0;

  for (int i = 0; i < numReadings; i++) {
    SensorReading r = readAllSensors();
    if (!r.valid) continue;  // skip reading yang gagal, jangan ikut dirata-rata

    for (int j = 0; j < 6; j++) sum.nir[j] += r.nir[j];
    sum.colorR += r.colorR; sum.colorG += r.colorG;
    sum.colorB += r.colorB; sum.colorC += r.colorC;
    sum.temperature += r.temperature;
    sum.humidity += r.humidity;
    validCount++;

    if (i < numReadings - 1) delay(150);  // jeda kecil antar capture, biar LED gak ditembak beruntun tanpa jeda
  }

  SensorReading avg;
  avg.valid = (validCount > 0);
  if (!avg.valid) {
    for (int j = 0; j < 6; j++) avg.nir[j] = 0;
    avg.colorR = avg.colorG = avg.colorB = avg.colorC = 0;
    avg.temperature = 0;
    avg.humidity = 0;
    return avg;
  }

  for (int j = 0; j < 6; j++) avg.nir[j] = sum.nir[j] / validCount;
  avg.colorR = sum.colorR / validCount;
  avg.colorG = sum.colorG / validCount;
  avg.colorB = sum.colorB / validCount;
  avg.colorC = sum.colorC / validCount;
  avg.temperature = sum.temperature / validCount;
  avg.humidity = sum.humidity / validCount;

  return avg;
}

void printSensorReading(const SensorReading &r) {
  Serial.println(F("---- Hasil Pembacaan Sensor ----"));
  Serial.printf("NIR   R:%.1f  S:%.1f  T:%.1f  U:%.1f  V:%.1f  W:%.1f\n",
                r.nir[0], r.nir[1], r.nir[2], r.nir[3], r.nir[4], r.nir[5]);
  Serial.printf("Warna R:%.0f  G:%.0f  B:%.0f  C:%.0f\n",
                r.colorR, r.colorG, r.colorB, r.colorC);
  Serial.printf("Suhu: %.1f C   RH: %.1f %%\n", r.temperature, r.humidity);
  Serial.println(r.valid ? F("Status: OK") : F("Status: ADA SENSOR GAGAL DIBACA"));
  Serial.println(F("--------------------------------"));
}
