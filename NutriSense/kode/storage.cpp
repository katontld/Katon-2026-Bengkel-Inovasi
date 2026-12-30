#include "storage.h"
#include <LittleFS.h>
#include <ArduinoJson.h>   // Library: "ArduinoJson" by Benoit Blanchon (v6.x)

static const size_t JSON_CAPACITY = 24576;

bool initStorage() {
  if (!LittleFS.begin(true)) {  // true = format kalau belum pernah diformat
    Serial.println("[STORAGE] Gagal mount LittleFS!");
    return false;
  }

  if (!LittleFS.exists(SAMPLES_FILE)) {
    File f = LittleFS.open(SAMPLES_FILE, "w");
    f.print("[]");
    f.close();
  }
  return true;
}

static DynamicJsonDocument loadSamplesDoc() {
  DynamicJsonDocument doc(JSON_CAPACITY);
  File f = LittleFS.open(SAMPLES_FILE, "r");
  if (f) {
    DeserializationError err = deserializeJson(doc, f);
    f.close();
    if (err) {
      Serial.print("[STORAGE] Parse samples.json gagal: ");
      Serial.println(err.c_str());
      doc.to<JsonArray>();
    }
  } else {
    doc.to<JsonArray>();
  }
  return doc;
}

static bool writeSamplesDoc(DynamicJsonDocument &doc) {
  File f = LittleFS.open(SAMPLES_FILE, "w");
  if (!f) return false;
  serializeJson(doc, f);
  f.close();
  return true;
}

int saveSample(const SensorReading &r) {
  DynamicJsonDocument doc = loadSamplesDoc();
  JsonArray arr = doc.as<JsonArray>();

  // Buang sampel paling lama kalau sudah kepenuhan
  while ((int)arr.size() >= MAX_SAMPLES) {
    arr.remove(0);
  }

  int newId = 1;
  if (arr.size() > 0) {
    newId = arr[arr.size() - 1]["id"].as<int>() + 1;
  }

  JsonObject obj = arr.createNestedObject();
  obj["id"] = newId;
  obj["ts"] = millis();

  float feats[NUM_FEATURES];
  r.toFeatureArray(feats);
  JsonArray featArr = obj.createNestedArray("f");
  for (int i = 0; i < NUM_FEATURES; i++) featArr.add(feats[i]);

  obj["vitC_actual"] = nullptr;  // null = belum diisi hasil lab

  writeSamplesDoc(doc);
  return newId;
}

String getSamplesJson() {
  File f = LittleFS.open(SAMPLES_FILE, "r");
  if (!f) return "[]";
  String content = f.readString();
  f.close();
  return content;
}

bool updateSampleLab(int id, float vitC) {
  DynamicJsonDocument doc = loadSamplesDoc();
  JsonArray arr = doc.as<JsonArray>();
  for (JsonObject obj : arr) {
    if (obj["id"].as<int>() == id) {
      obj["vitC_actual"] = vitC;
      return writeSamplesDoc(doc);
    }
  }
  return false;
}

bool deleteSample(int id) {
  DynamicJsonDocument doc = loadSamplesDoc();
  JsonArray arr = doc.as<JsonArray>();
  for (size_t i = 0; i < arr.size(); i++) {
    if (arr[i]["id"].as<int>() == id) {
      arr.remove(i);
      return writeSamplesDoc(doc);
    }
  }
  return false;
}

int getSampleCount() {
  DynamicJsonDocument doc = loadSamplesDoc();
  return doc.as<JsonArray>().size();
}

bool saveCalibration(const float *coefficients, int numCoef, float intercept, float mape) {
  DynamicJsonDocument doc(2048);
  doc["version"] = 2;
  doc["modelType"] = "linear";
  doc["intercept"] = intercept;
  doc["mape"] = mape;
  doc["calibrated_at"] = millis();
  JsonArray coefArr = doc.createNestedArray("coefficients");
  for (int i = 0; i < numCoef; i++) coefArr.add(coefficients[i]);

  File f = LittleFS.open(CALIB_FILE, "w");
  if (!f) {
    Serial.println("[STORAGE] Gagal buat file kalibrasi!");
    return false;
  }
  serializeJson(doc, f);
  f.close();
  Serial.printf("[STORAGE] Kalibrasi linear tersimpan: %s\n", CALIB_FILE);
  return true;
}

// Simpan kalibrasi apa adanya dari cloud (format v2). modelType dijamin sudah
// ada di JSON dari cloud; kalau tidak, ditambahkan manual sebagai fallback.
bool saveCalibrationV2(const String &calibrationJson, const String &modelType) {
  DynamicJsonDocument doc(JSON_CALIB_CAPACITY);
  DeserializationError err = deserializeJson(doc, calibrationJson);
  if (err) {
    Serial.print("[STORAGE] Parse kalibrasi v2 gagal: ");
    Serial.println(err.c_str());
    return false;
  }
  if (!doc.containsKey("version")) doc["version"] = 2;
  if (!doc.containsKey("modelType") && modelType.length() > 0) doc["modelType"] = modelType;

  File f = LittleFS.open(CALIB_FILE, "w");
  if (!f) {
    Serial.println("[STORAGE] Gagal buat file kalibrasi v2!");
    return false;
  }
  serializeJson(doc, f);
  f.close();
  Serial.printf("[STORAGE] Kalibrasi %s tersimpan: %s\n", modelType.c_str(), CALIB_FILE);
  return true;
}

bool loadCalibration(float *coefficients, float *intercept, float *mape) {
  if (!LittleFS.exists(CALIB_FILE)) return false;

  DynamicJsonDocument doc(JSON_CALIB_CAPACITY);
  File f = LittleFS.open(CALIB_FILE, "r");
  DeserializationError err = deserializeJson(doc, f);
  f.close();
  if (err) return false;

  // Hanya valid untuk model linear (koefisien ada). Model BPNN dibaca model.cpp.
  const char *modelType = doc["modelType"] | "linear";
  if (strcmp(modelType, "linear") != 0) return false;
  if (!doc["coefficients"].is<JsonArray>()) return false;

  *intercept = doc["intercept"].as<float>();
  *mape = doc["mape"].as<float>();
  JsonArray coefArr = doc["coefficients"].as<JsonArray>();
  if (coefArr.size() != NUM_FEATURES) return false;

  int i = 0;
  for (JsonVariant v : coefArr) coefficients[i++] = v.as<float>();
  return true;
}

bool isCalibrated() {
  // RF model sudah di-embed di firmware (rf_model.h), jadi selalu terkalibrasi.
  // Tidak perlu cek file kalibrasi dari cloud lagi.
  return true;
}

// ----- Mangga aktif -----
long getCurrentManggaId() {
  if (!LittleFS.exists(MANGGA_ID_FILE)) return MANGGA_NONE;
  File f = LittleFS.open(MANGGA_ID_FILE, "r");
  if (!f) return MANGGA_NONE;
  String s = f.readString();
  f.close();
  s.trim();
  long id = strtol(s.c_str(), nullptr, 10);
  return id > 0 ? id : MANGGA_NONE;
}

bool setCurrentManggaId(long id) {
  File f = LittleFS.open(MANGGA_ID_FILE, "w");
  if (!f) return false;
  f.print(id);
  f.close();
  return true;
}
