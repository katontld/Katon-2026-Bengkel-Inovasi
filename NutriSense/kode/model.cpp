#include "model.h"
#include "storage.h"
#include "config.h"
#include <Arduino.h>
#include <LittleFS.h>
#include <ArduinoJson.h>

#include "rf_model.h"
#include "rf_scaling.h"

// ---------- Helper kecil ----------
static float relu(float x) {
  return x > 0 ? x : 0.0f;
}

// matVec: y[n] = W[n][m] * x[m] + b[n]
static void matVec(const JsonArray &W, const float *x, int m, const JsonArray &b, float *y) {
  int n = b.size();
  for (int i = 0; i < n; i++) {
    JsonArray row = W[i];
    float acc = b[i].as<float>();
    for (int k = 0; k < m; k++) acc += row[k].as<float>() * x[k];
    y[i] = acc;
  }
}

const char *getCalibrationModelType() {
  if (!LittleFS.exists(CALIB_FILE)) return "";
  DynamicJsonDocument doc(JSON_CALIB_CAPACITY);
  File f = LittleFS.open(CALIB_FILE, "r");
  if (!f) return "";
  DeserializationError err = deserializeJson(doc, f);
  f.close();
  if (err) return "";
  const char *mt = doc["modelType"] | "linear";
  return mt;
}

bool predictVitaminC_RF(const SensorReading &r, float *outVitC) {
  // Urutan fitur terpilih sesuai rf_scaling.h:
  // nir_s, nir_t, nir_u, nir_v, nir_w, temperature
  double raw[RF_N_FEATURES] = {
    r.nir[1], r.nir[2], r.nir[3], r.nir[4], r.nir[5], r.temperature
  };

  // Cek apakah reading valid (di luar range training = sensor error / tidak ditempel)
  // Range training: NIR ~100-1500, temp ~15-35
  if (r.nir[1] < 50 || r.nir[2] < 50 || r.nir[3] < 50 ||
      r.nir[4] < 50 || r.nir[5] < 50) {
    Serial.println("[MODEL] Sensor reading terlalu rendah (<50). Kemungkinan sensor tidak terbaca.");
    return false;
  }
  if (r.nir[1] > 2000 || r.nir[2] > 2000 || r.nir[3] > 2000 ||
      r.nir[4] > 2000 || r.nir[5] > 2000) {
    Serial.println("[MODEL] Sensor reading terlalu tinggi (>2000). Kemungkinan saturasi.");
    return false;
  }

  // Coba baca scaling dari file kalibrasi dulu
  double mean[RF_N_FEATURES];
  double std[RF_N_FEATURES];
  bool hasCustomScaling = false;

  if (LittleFS.exists(CALIB_FILE)) {
    DynamicJsonDocument doc(JSON_CALIB_CAPACITY);
    File f = LittleFS.open(CALIB_FILE, "r");
    if (f) {
      DeserializationError err = deserializeJson(doc, f);
      f.close();
      if (!err) {
        // Coba di root dulu, atau di dalam modelData
        JsonObject md = doc["modelData"].as<JsonObject>();
        JsonArray mArr = md.containsKey("rfMean") ? md["rfMean"].as<JsonArray>() : doc["rfMean"].as<JsonArray>();
        JsonArray sArr = md.containsKey("rfStd") ? md["rfStd"].as<JsonArray>() : doc["rfStd"].as<JsonArray>();
        if (mArr.size() == RF_N_FEATURES && sArr.size() == RF_N_FEATURES) {
          for (int i = 0; i < RF_N_FEATURES; i++) {
            mean[i] = mArr[i].as<double>();
            std[i] = sArr[i].as<double>();
          }
          hasCustomScaling = true;
          Serial.println("[MODEL] Pakai scaling dari kalibrasi cloud.");
        }
      }
    }
  }

  // Kalau nggak ada custom scaling, pakai default dari rf_scaling.h
  if (!hasCustomScaling) {
    for (int i = 0; i < RF_N_FEATURES; i++) {
      mean[i] = RF_MEAN[i];
      std[i] = RF_STD[i];
    }
  }

  double scaled[RF_N_FEATURES];
  for (int i = 0; i < RF_N_FEATURES; i++) {
    scaled[i] = (raw[i] - mean[i]) / std[i];
  }

  *outVitC = (float)score(scaled);
  return true;
}

bool predictVitaminC(const SensorReading &r, float *outVitC) {
  if (!LittleFS.exists(CALIB_FILE)) return false;

  DynamicJsonDocument doc(JSON_CALIB_CAPACITY);
  File f = LittleFS.open(CALIB_FILE, "r");
  DeserializationError err = deserializeJson(doc, f);
  f.close();
  if (err) return false;

  const char *modelType = doc["modelType"] | "linear";

  float feats[NUM_FEATURES];
  r.toFeatureArray(feats);

  // ---------- Linear (jalur lama) ----------
  if (strcmp(modelType, "linear") == 0) {
    JsonArray coefArr = doc["coefficients"].as<JsonArray>();
    if (coefArr.size() != NUM_FEATURES) return false;
    float result = doc["intercept"].as<float>();
    int i = 0;
    for (JsonVariant v : coefArr) {
      result += v.as<float>() * feats[i++];
    }
    *outVitC = result;
    return true;
  }

  // ---------- BPNN ensemble ----------
  if (strcmp(modelType, "bpnn") == 0) {
    JsonObject md = doc["modelData"].as<JsonObject>();
    if (md.isNull()) return false;

    JsonArray layers = md["layers"].as<JsonArray>();
    JsonObject scaling = md["scaling"].as<JsonObject>();
    JsonArray nets = md["nets"].as<JsonArray>();
    if (layers.size() < 2 || layers.size() > MAX_NN_LAYERS ||
        scaling.isNull() || nets.size() == 0 || nets.size() > MAX_NN_NETS) {
      return false;
    }

    // Scale fitur input: x_norm = (x - xMean) / xStd
    float xNorm[NUM_FEATURES];
    {
      JsonArray xMean = scaling["xMean"].as<JsonArray>();
      JsonArray xStd = scaling["xStd"].as<JsonArray>();
      if (xMean.size() != NUM_FEATURES || xStd.size() != NUM_FEATURES) return false;
      for (int i = 0; i < NUM_FEATURES; i++) {
        float s = xStd[i].as<float>();
        xNorm[i] = (feats[i] - xMean[i].as<float>()) / (s != 0 ? s : 1.0f);
      }
    }

    const float yMean = scaling["yMean"].as<float>();
    const float yStd = scaling["yStd"].as<float>();

    // Buffer forward pass statis (tanpa malloc)
    float a[MAX_NN_HIDDEN];
    float aNext[MAX_NN_HIDDEN];
    float outSum = 0.0f;

    int netCount = nets.size();
    for (int n = 0; n < netCount; n++) {
      JsonObject net = nets[n].as<JsonObject>();
      JsonArray W = net["w"].as<JsonArray>();
      JsonArray B = net["b"].as<JsonArray>();
      if (W.size() != layers.size() - 1 || B.size() != layers.size() - 1) return false;

      // Layer pertama: input (NUM_FEATURES) -> hidden 0
      {
        int nIn = layers[0].as<int>();
        JsonArray b0 = B[0].as<JsonArray>();
        if (nIn != NUM_FEATURES || b0.size() > MAX_NN_HIDDEN) return false;
        matVec(W[0].as<JsonArray>(), xNorm, nIn, b0, aNext);
        int nOut = b0.size();
        for (int i = 0; i < nOut; i++) aNext[i] = relu(aNext[i]);
        memcpy(a, aNext, sizeof(float) * nOut);
      }

      // Hidden layers: (max 2 hidden di config; layers.size()-2 iterasi)
      int lastSize = layers[1].as<int>();
      for (int li = 1; li < layers.size() - 2; li++) {
        JsonArray b = B[li].as<JsonArray>();
        if (b.size() > MAX_NN_HIDDEN) return false;
        matVec(W[li].as<JsonArray>(), a, lastSize, b, aNext);
        int nOut = b.size();
        for (int i = 0; i < nOut; i++) aNext[i] = relu(aNext[i]);
        memcpy(a, aNext, sizeof(float) * nOut);
        lastSize = nOut;
      }

      // Output layer: linear (tanpa aktivasi)
      int outIdx = layers.size() - 2;  // index W/B terakhir
      JsonArray bOut = B[outIdx].as<JsonArray>();
      if (bOut.size() != 1) return false;
      float yNorm;
      matVec(W[outIdx].as<JsonArray>(), a, lastSize, bOut, &yNorm);

      // De-scale: y = yMean + yStd * yNorm
      outSum += yMean + yStd * yNorm;
    }

    *outVitC = outSum / (float)netCount;
    return true;
  }

  // ---------- Random Forest (embedded) ----------
  if (strcmp(modelType, "rf") == 0) {
    return predictVitaminC_RF(r, outVitC);
  }

  return false;
}
