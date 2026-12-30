#include "cloud_sync.h"
#include "config.h"
#include "storage.h"
#include "display.h"
#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ESPAsyncWebServer.h>
#include <ArduinoJson.h>
#include <LittleFS.h>
#include <Update.h>

// Buffer antrian offline disimpan di LittleFS (persisten walau reboot).
// Format: [{ "f": [12 angka], "ts": <epoch ms> }, ...]

// doMeasurementCycle() ada di file .ino utama (non-static supaya bisa
// dipanggil dari sini juga, dipicu tombol D34, serial "/ukur", atau command
// polling dari dashboard).
extern bool doMeasurementCycle();

static bool cloudOnline = false;
static unsigned long lastSyncAttempt = 0;
static unsigned long calibrationVersion = 0;

static AsyncWebServer wifiServer(80);

static String apStaSsid = "";
static String apStaPassword = "";
static String currentStaSsid = "";
static String currentStaIp = "";

static String logBuffer = "";
static unsigned long lastOtaCheck = 0;

static void appendLog(const String &line) {
  logBuffer += line + "\n";
  if (logBuffer.length() > 8000) {
    logBuffer = logBuffer.substring(logBuffer.length() - 8000);
  }
}

// Bisa dipanggil dari file lain (measurement cycle, sensor, cloud).
void appendDeviceLog(const String &line) {
  appendLog(line);
}

static void checkFirmwareUpdate() {
  if (WiFi.status() != WL_CONNECTED) return;

  WiFiClientSecure client;
  client.setInsecure();

  HTTPClient http;
  http.begin(client, "DIHAPUS");
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Token", DEVICE_TOKEN);

  DynamicJsonDocument body(128);
  body["currentVersion"] = FIRMWARE_VERSION;
  String bodyStr;
  serializeJson(body, bodyStr);

  int code = http.POST(bodyStr);
  if (code == 200) {
    String resp = http.getString();
    DynamicJsonDocument doc(8192);
    DeserializationError err = deserializeJson(doc, resp);
    if (!err && doc["ok"].as<bool>() && !doc["update"].isNull()) {
      String url = doc["update"]["url"] | "";
      String version = doc["update"]["version"] | "";
      if (url.length() > 0) {
        appendLog("[OTA] Update tersedia: " + version);
        HTTPClient updateHttp;
        updateHttp.begin(client, url);
        int updateCode = updateHttp.GET();
        if (updateCode == 200) {
          int contentLength = updateHttp.getSize();
          bool canBegin = (contentLength > 0)
            ? Update.begin(contentLength)
            : Update.begin();
          if (canBegin) {
            size_t written = Update.writeStream(updateHttp.getStream());
            if (written > 0 && Update.end()) {
              appendLog("[OTA] Sukses. Melaporkan ke server...");
              HTTPClient reportHttp;
              reportHttp.begin(client, "DIHAPUS");
              reportHttp.addHeader("Content-Type", "application/json");
              reportHttp.addHeader("X-Device-Token", DEVICE_TOKEN);
              DynamicJsonDocument reportDoc(128);
              reportDoc["type"] = "success";
              reportDoc["version"] = version;
              String reportStr;
              serializeJson(reportDoc, reportStr);
              reportHttp.POST(reportStr);
              reportHttp.end();

              appendLog("[OTA] Reboot...");
              delay(500);
              ESP.restart();
            } else {
              appendLog("[OTA] Gagal: " + String(Update.getError()));
            }
          }
        } else {
          appendLog("[OTA] Download gagal HTTP " + String(updateCode));
        }
        updateHttp.end();
      }
    }
  } else {
    appendLog("[OTA] Check HTTP " + String(code));
  }
  http.end();
}

static String loadWifiConfig() {
  if (!LittleFS.exists(WIFI_CONFIG_FILE)) return "";
  File f = LittleFS.open(WIFI_CONFIG_FILE, "r");
  if (!f) return "";
  String s = f.readString();
  f.close();
  return s;
}

static void saveWifiConfig(const String &ssid, const String &password) {
  File f = LittleFS.open(WIFI_CONFIG_FILE, "w");
  if (!f) return;
  DynamicJsonDocument doc(256);
  doc["ssid"] = ssid;
  doc["password"] = password;
  serializeJson(doc, f);
  f.close();
}

static void setupWifiConfigServer() {
  wifiServer.on("/", HTTP_GET, [](AsyncWebServerRequest *request) {
    String connectedInfo = (WiFi.status() == WL_CONNECTED)
      ? "<div class='info'>WiFi tersambung: <strong>" + WiFi.SSID() + "</strong><br>IP: " + WiFi.localIP().toString() + "</div>"
      : "<div class='info warn'>Belum tersambung ke WiFi.</div>";

    String html = F(
      "<!doctype html><meta charset='utf-8'>"
      "<meta name='viewport' content='width=device-width,initial-scale=1'>"
      "<title>NutriSense Mango</title>"
      "<style>body{font-family:system-ui;max-width:480px;margin:40px auto;padding:0 16px}"
      "label{display:block;margin:8px 0}"
      "input,select{display:block;width:100%;box-sizing:border-box;margin:4px 0 16px;padding:10px}"
      "button{width:100%;padding:12px;background:#166534;color:white;border:0;border-radius:8px;font-size:16px}"
      ".muted{color:#666;font-size:13px}"
      ".info{background:#0f172a;color:#e2e8f0;padding:10px;border-radius:8px;margin:12px 0}"
      ".info.warn{background:#451a03;color:#fde68a}"
      "a{color:#34d399}</style>"
      "<h1>NutriSense Mango</h1>");
    html += connectedInfo;
    html += F(
      "<p><a href='/logs'>Lihat Log</a></p>"
      "<p>Pilih WiFi yang tersedia, lalu masukkan password.</p>"
      "<form method='POST' action='/wifi'>"
      "<label>SSID</label>"
      "<select name='ssid' id='ssid'><option value=''>Memindai...</option></select>"
      "<p class='muted'>Tidak muncul? Ketik manual di bawah.</p>"
      "<input name='ssid_manual' id='ssid_manual' placeholder='SSID manual (opsional)'>"
      "<label>Password</label><input name='password' type='password'>"
      "<button type='submit'>Simpan & Sambungkan</button>"
      "</form>"
      "<script>"
      "async function scan(){try{let r=await fetch('/scan');let a=await r.json();"
      "let s=document.getElementById('ssid');s.innerHTML='';"
      "a.forEach(n=>{let o=document.createElement('option');o.value=n;o.textContent=n;s.appendChild(o)});"
      "if(!a.length)s.innerHTML=\"<option value=''>Tidak ada WiFi ditemukan</option>\";"
      "}catch(e){document.getElementById('ssid').innerHTML=\"<option value=''>Gagal memindai</option>\"}}"
      "scan();"
      "document.querySelector('form').addEventListener('submit',e=>{"
      "let sel=document.getElementById('ssid').value;let man=document.getElementById('ssid_manual').value.trim();"
      "if(!sel&&!man){e.preventDefault();alert('Pilih atau isi SSID dulu')}else if(!sel){"
      "document.getElementById('ssid').removeAttribute('name');"
      "let hidden=document.createElement('input');hidden.type='hidden';hidden.name='ssid';hidden.value=man;e.target.appendChild(hidden)}});"
      "</script>");
    request->send(200, "text/html", html);
  });

  wifiServer.on("/scan", HTTP_GET, [](AsyncWebServerRequest *request) {
    // Jangan matikan AP saat scan; kalau AP mati, request fetch dari browser
    // langsung putus dan muncul "gagal memindai". Pakai scan asinkron lalu
    // poll sampai selesai, dengan batas waktu ~3.5 detik.
    Serial.println("[WIFI] Scan dimulai...");

    // Coba scan sync dulu (lebih reliable di AP+STA mode)
    int n = WiFi.scanNetworks(false, false, false, 300);
    Serial.printf("[WIFI] Scan selesai: %d jaringan ditemukan\n", n);

    if (n == WIFI_SCAN_FAILED || n < 0) {
      // Fallback: coba async scan
      Serial.println("[WIFI] Sync scan gagal, coba async...");
      WiFi.scanDelete();
      int scanId = WiFi.scanNetworks(true, true, false, 300);
      unsigned long start = millis();
      n = WiFi.scanComplete();
      while (n == WIFI_SCAN_RUNNING && millis() - start < 3500) {
        delay(50);
        n = WiFi.scanComplete();
      }
      Serial.printf("[WIFI] Async scan selesai: %d jaringan ditemukan\n", n);
    }

    if (n == WIFI_SCAN_RUNNING || n == WIFI_SCAN_FAILED || n < 0) {
      Serial.println("[WIFI] Scan gagal atau timeout, mengembalikan array kosong.");
      request->send(200, "application/json", "[]");
      return;
    }

    String json = "[";
    bool first = true;
    for (int i = 0; i < n; i++) {
      String ssid = WiFi.SSID(i);
      if (ssid.length() == 0) continue;
      bool dup = false;
      for (int j = 0; j < i; j++) {
        if (WiFi.SSID(j) == ssid) { dup = true; break; }
      }
      if (dup) continue;
      if (!first) json += ",";
      json += "\"" + ssid + "\"";
      first = false;
      Serial.printf("[WIFI] Ditemukan: %s (RSSI: %d)\n", ssid.c_str(), WiFi.RSSI(i));
    }
    json += "]";
    WiFi.scanDelete();
    Serial.printf("[WIFI] Response: %s\n", json.c_str());
    request->send(200, "application/json", json);
  });

  wifiServer.on("/wifi", HTTP_POST, [](AsyncWebServerRequest *request) {
    String ssidVal = request->getParam("ssid", true) ? request->getParam("ssid", true)->value() : "";
    String passVal = request->getParam("password", true) ? request->getParam("password", true)->value() : "";
    ssidVal.trim();
    if (ssidVal.length() == 0) {
      request->send(400, "text/plain", "SSID tidak boleh kosong");
      return;
    }
    saveWifiConfig(ssidVal, passVal);
    request->send(200, "text/plain", "Tersimpan. Device restart...");
    delay(500);
    ESP.restart();
  });

  wifiServer.begin();
  Serial.println("[WIFI] Halaman konfigurasi aktif di http://192.168.4.1");
}

static String getDeviceId() {
  if (LittleFS.exists(DEVICE_ID_FILE)) {
    File f = LittleFS.open(DEVICE_ID_FILE, "r");
    if (f) {
      String id = f.readString();
      f.close();
      id.trim();
      if (id.length() > 0) return id;
    }
  }
  // Buat ID baru: MAC address ESP32 (unik per device)
  String id = WiFi.macAddress();
  id.replace(":", "");
  File f = LittleFS.open(DEVICE_ID_FILE, "w");
  if (f) {
    f.print(id);
    f.close();
  }
  return id;
}

static bool apMode = false;

// Setup WiFi: coba STA dulu, kalau gagal bikin AP sendiri (biar dashboard
// & status tetap bisa diakses lokal). Selama connect, OLED menampilkan ikon
// WiFi + spinner loading; kalau gagal, OLED menampilkan nama & password AP.
static void setupLogServer() {
  wifiServer.on("/logs", HTTP_GET, [](AsyncWebServerRequest *request) {
    String html = F(
      "<!doctype html><meta charset='utf-8'>"
      "<meta name='viewport' content='width=device-width,initial-scale=1'>"
      "<title>NutriSense Mango Log</title>"
      "<style>body{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;max-width:720px;margin:30px auto;padding:0 14px;background:#0b0f14;color:#dbe7f0}"
      "h1{font-size:18px}pre{white-space:pre-wrap;word-break:break-word;background:#0f172a;padding:14px;border-radius:10px;min-height:180px}"
      "a{color:#34d399}</style>"
      "<h1>NutriSense Mango Log</h1>"
      "<p><a href='/'>Kembali</a> - <a href='/logs' onclick='setTimeout(()=>location.reload(),1000)'>Refresh</a></p>"
      "<pre>");
    html += logBuffer.length() > 0 ? logBuffer : "Belum ada log.\n";
    html += "</pre></body></html>";
    request->send(200, "text/html", html);
  });
}

void initWiFiAndServer() {
  // Muat kredensial WiFi yang disimpan dari halaman konfigurasi AP.
  String saved = loadWifiConfig();
  String ssid = WIFI_SSID;
  String password = WIFI_PASSWORD;
  if (saved.length() > 0) {
    DynamicJsonDocument doc(256);
    DeserializationError err = deserializeJson(doc, saved);
    if (!err) {
      String s = doc["ssid"] | "";
      String p = doc["password"] | "";
      // Fallback saat config lama masih tersimpan di LittleFS. Kalau masih
      // HOTSPOT GDA, abaikan dan pakai kredensial baru dari config.h.
      if (s.length() > 0 && s != "HOTSPOT GDA") {
        ssid = s;
        password = p;
      }
    }
  }

  currentStaSsid = ssid;
  appendLog("[BOOT] NutriSense Mango mulai.");
  appendLog("[WIFI] Target SSID: " + ssid);

  // Mode AP+STA: ESP32 tetap nyalakan hotspot NutriSense-Mango walau sudah
  // terhubung ke WiFi utama. Ini bikin halaman konfigurasi di 192.168.4.1
  // selalu bisa dibuka tanpa memutus koneksi cloud.
  WiFi.mode(WIFI_AP_STA);

  IPAddress apIp(AP_IP_OCTETS);
  IPAddress apGw(AP_GATEWAY_OCTETS);
  IPAddress apSubnet(AP_SUBNET_OCTETS);
  WiFi.softAPConfig(apIp, apGw, apSubnet);
  WiFi.softAP(AP_SSID, AP_PASSWORD);

  setupWifiConfigServer();
  setupLogServer();

  WiFi.begin(ssid.c_str(), password.c_str());

  Serial.print("[WIFI] Menghubungkan ke ");
  Serial.println(ssid);

  unsigned long start = millis();
  int phase = 0;
  while (WiFi.status() != WL_CONNECTED && millis() - start < WIFI_TIMEOUT_MS) {
    showWifiConnecting(phase++, ssid);  // animasi loading di OLED
    delay(300);
    Serial.print(".");
  }

  if (WiFi.status() == WL_CONNECTED) {
    apMode = false;
    currentStaSsid = WiFi.SSID();
    currentStaIp = WiFi.localIP().toString();
    appendLog("[WIFI] Terhubung ke " + currentStaSsid + ", IP " + currentStaIp);
    Serial.println("\n[WIFI] Terhubung. IP: " + currentStaIp);
  } else {
    apMode = true;
    appendLog("[WIFI] Gagal connect, tetap AP mode.");
    Serial.println("\n[WIFI] Gagal connect, tetap AP mode.");
  }

  appendLog("[WIFI] AP aktif. IP: " + WiFi.softAPIP().toString());
  Serial.println("[WIFI] AP aktif. IP: " + WiFi.softAPIP().toString());
  showAPInfo(AP_SSID, AP_PASSWORD);
}

String getDeviceIP() {
  return apMode ? WiFi.softAPIP().toString() : WiFi.localIP().toString();
}

void initCloudSync() {
  String id = getDeviceId();
  Serial.print("[CLOUD] Device ID: ");
  Serial.println(id);
  cloudOnline = (WiFi.status() == WL_CONNECTED);
  Serial.printf("[CLOUD] Antrian offline: %d sampel\n", getQueuedCount());
  if (cloudOnline) syncNow();
}

// Muat antrian sebagai JsonArray dari file. Kalau file rusak/kosong -> array kosong.
static DynamicJsonDocument loadQueueDoc() {
  if (!LittleFS.exists(SYNC_QUEUE_FILE)) {
    DynamicJsonDocument doc(64);
    doc.to<JsonArray>();
    return doc;
  }

  File f = LittleFS.open(SYNC_QUEUE_FILE, "r");
  if (!f) {
    DynamicJsonDocument doc(64);
    doc.to<JsonArray>();
    return doc;
  }

  size_t fileSize = f.size();
  size_t cap = fileSize * 2 + 512;  // ArduinoJson butuh ruang internal ~2x
  if (cap < 1024) cap = 1024;       // headroom untuk 1 sampel + ingestKey
  if (cap > JSON_QUEUE_CAPACITY) cap = JSON_QUEUE_CAPACITY;

  DynamicJsonDocument doc(cap);
  DeserializationError err = deserializeJson(doc, f);
  f.close();
  if (err) {
    Serial.println("[CLOUD] Parse sync_queue.json gagal, reset antrian.");
    doc.to<JsonArray>();
  }
  return doc;
}

static bool writeQueueDoc(DynamicJsonDocument &doc) {
  File f = LittleFS.open(SYNC_QUEUE_FILE, "w");
  if (!f) return false;
  serializeJson(doc, f);
  f.close();
  return true;
}

void enqueueSample(const SensorReading &r) {
  DynamicJsonDocument doc = loadQueueDoc();
  JsonArray arr = doc.as<JsonArray>();

  // FIFO: buang paling lama kalau penuh
  while ((int)arr.size() >= SYNC_QUEUE_MAX) {
    arr.remove(0);
  }

  JsonObject obj = arr.createNestedObject();
  float feats[NUM_FEATURES];
  r.toFeatureArray(feats);
  JsonArray featArr = obj.createNestedArray("f");
  for (int i = 0; i < NUM_FEATURES; i++) featArr.add(feats[i]);
  obj["ts"] = millis();  // relatif uptime; server pakai created_at sekarang
  long manggaId = getCurrentManggaId();
  if (manggaId != MANGGA_NONE) obj["manggaId"] = manggaId;

  // Idempotensi: kombinasi device ID + millis. Kalau command dieksekusi dobel
  // atau queue lama dikirim ulang, server menolak baris duplikat dengan kunci sama.
  obj["ingestKey"] = getDeviceId() + "-" + String(millis());

  writeQueueDoc(doc);
  Serial.printf("[CLOUD] Sampel diantrikan (%d total).\n", getQueuedCount());

  if (WiFi.status() == WL_CONNECTED) {
    syncNow();
  }
}

// Kirim data pengukuran ke tabel nutrisense_measurements (endpoint terpisah).
// Dipanggil setelah doMeasurementCycle() berhasil menyimpan sampel.
bool sendMeasurement(const SensorReading &r, float vitC, bool calibrated) {
  if (WiFi.status() != WL_CONNECTED) return false;

  String deviceId = getDeviceId();

  // Build JSON body — tanpa mangga_id, edge function otomatis buat baru
  DynamicJsonDocument body(1024);
  body["device_id"] = deviceId;
  body["nir_r"] = r.nir[0];
  body["nir_s"] = r.nir[1];
  body["nir_t"] = r.nir[2];
  body["nir_u"] = r.nir[3];
  body["nir_v"] = r.nir[4];
  body["nir_w"] = r.nir[5];
  body["color_r"] = r.colorR;
  body["color_g"] = r.colorG;
  body["color_b"] = r.colorB;
  body["color_c"] = r.colorC;
  body["temperature"] = r.temperature;
  body["humidity"] = r.humidity;
  if (calibrated) {
    body["vitc_pred"] = vitC;
  }

  String bodyStr;
  serializeJson(body, bodyStr);

  WiFiClientSecure client;
  client.setInsecure();

  HTTPClient http;
  http.begin(client, CLOUD_MEASUREMENTS_URL);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Token", DEVICE_TOKEN);

  int httpCode = http.POST(bodyStr);
  Serial.printf("[CLOUD] Measurement POST: HTTP %d\n", httpCode);

  if (httpCode == 200) {
    String resp = http.getString();
    DynamicJsonDocument respDoc(256);
    DeserializationError err = deserializeJson(respDoc, resp);
    if (!err && respDoc["ok"].as<bool>()) {
      Serial.printf("[CLOUD] Measurement tersimpan, ID: %d\n", respDoc["id"].as<int>());
      http.end();
      return true;
    }
  }

  Serial.printf("[CLOUD] Measurement gagal: %s\n", http.errorToString(httpCode).c_str());
  http.end();
  return false;
}

// Simpan kalibrasi hasil respons cloud ke LittleFS (untuk prediksi offline).
// Format v2: bisa linear (coefficients+intercept) atau bpnn (modelData).
static void saveCalibrationFromCloud(const JsonObject &cal) {
  const char *modelType = cal["modelType"] | "linear";
  String jsonStr;
  serializeJson(cal, jsonStr);
  Serial.printf("[CLOUD] Menyimpan kalibrasi type: %s, size: %d bytes\n", modelType, jsonStr.length());

  if (strcmp(modelType, "linear") == 0) {
    // Jalur linear lama: validasi koefisien tetap dilakukan
    JsonArray coefArr = cal["coefficients"].as<JsonArray>();
    if (coefArr.size() != NUM_FEATURES) {
      Serial.println("[CLOUD] Koefisien kalibrasi dari cloud tidak valid, diabaikan.");
      return;
    }
    float coef[NUM_FEATURES];
    int i = 0;
    for (JsonVariant v : coefArr) coef[i++] = v.as<float>();
    float intercept = cal["intercept"].as<float>();
    float mape = cal["mape"].as<float>();
    if (saveCalibration(coef, NUM_FEATURES, intercept, mape)) {
      calibrationVersion = millis();
      Serial.println("[CLOUD] Kalibrasi linear baru diterima & disimpan.");
    }
  } else {
    // BPNN (atau model lain): simpan JSON mentah (modelData lengkap)
    if (saveCalibrationV2(jsonStr, modelType)) {
      calibrationVersion = millis();
      Serial.printf("[CLOUD] Kalibrasi %s baru diterima & disimpan.\n", modelType);
    } else {
      Serial.println("[CLOUD] Gagal menyimpan kalibrasi BPNN.");
    }
  }
}

bool syncNow() {
  if (WiFi.status() != WL_CONNECTED) {
    cloudOnline = false;
    return false;
  }

  DynamicJsonDocument doc = loadQueueDoc();
  JsonArray arr = doc.as<JsonArray>();
  if (arr.size() == 0) {
    cloudOnline = true;
    return true;  // tidak ada yang dikirim
  }

  // Body: { "type": "samples", "samples": [ { "f": [...], "ts": ..., "manggaId": ... } ] }
  // Kapasitas dihitung dari isi antrian, jangan selalu 75 KB. Dua document
  // 75 KB sekaligus gampang gagal dialokasikan di heap ESP32 yang terfragmentasi.
  size_t bodyCap = doc.capacity() + 512;
  if (bodyCap > JSON_BODY_CAPACITY) bodyCap = JSON_BODY_CAPACITY;
  if (bodyCap < 256) bodyCap = 256;
  DynamicJsonDocument body(bodyCap);
  body["type"] = "samples";
  JsonArray samples = body.createNestedArray("samples");
  for (JsonVariant v : arr) samples.add(v.as<JsonObject>());

  // Kalau antrian tidak punya manggaId (device lama / belum set), bawa mangga
  // aktif sekarang — server men-tag semua sampel batch ini ke mangga tsb.
  if (getCurrentManggaId() != MANGGA_NONE) {
    bool any = false;
    for (JsonVariant v : samples) {
      if (v["manggaId"].is<long>()) { any = true; break; }
    }
    if (!any) body["manggaId"] = getCurrentManggaId();
  }

  if (body.overflowed()) {
    Serial.printf("[CLOUD] JSON body overflow (kapasitas %u, dipakai %u).\n", body.capacity(), body.memoryUsage());
    cloudOnline = false;
    return false;
  }

  String bodyStr;
  serializeJson(body, bodyStr);
  Serial.print("[CLOUD] Body yang dikirim: ");
  Serial.println(bodyStr);

  WiFiClientSecure client;
  client.setInsecure();  // HANYA development; pakai CLOUD_CA_CERT untuk produksi

  HTTPClient http;
  http.begin(client, CLOUD_INGEST_URL);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Token", DEVICE_TOKEN);

  int httpCode = http.POST(bodyStr);
  Serial.printf("[CLOUD] POST %d sampel -> HTTP %d\n", arr.size(), httpCode);
  if (httpCode != 200) {
    String errBody = http.getString();
    Serial.print("[CLOUD] Response body: ");
    Serial.println(errBody);
  }

  if (httpCode == 200) {
    String resp = http.getString();
    DynamicJsonDocument respDoc(JSON_RESP_CAPACITY);
    DeserializationError err = deserializeJson(respDoc, resp);
    if (!err && respDoc["ok"].as<bool>()) {
      // Kirim sukses: kosongkan antrian
      DynamicJsonDocument emptyDoc(JSON_QUEUE_CAPACITY);
      emptyDoc.to<JsonArray>();
      writeQueueDoc(emptyDoc);
      Serial.println("[CLOUD] Antrian terkirim & dikosongkan.");

      // Ambil kalibrasi terbaru dari cloud kalau ada
      if (respDoc["calibration"].as<JsonObject>()) {
        saveCalibrationFromCloud(respDoc["calibration"].as<JsonObject>());
      }
      cloudOnline = true;
      http.end();
      return true;
    }
  }

  cloudOnline = false;
  http.end();
  return false;
}

void handleCloudSync() {
  // Hanya sync kalau ada sampel yang perlu dikirim
  // Kalibrasi sudah di-embed di firmware, tidak perlu sync dari cloud
  int queued = getQueuedCount();
  if (queued > 0) {
    if (WiFi.status() != WL_CONNECTED) {
      cloudOnline = false;
      return;
    }
    syncNow();
  }

  // Cek OTA setiap 60 detik tanpa mengganggu sync.
  if (millis() - lastOtaCheck >= 60000) {
    lastOtaCheck = millis();
    checkFirmwareUpdate();
  }
}

int getQueuedCount() {
  DynamicJsonDocument doc = loadQueueDoc();
  return doc.as<JsonArray>().size();
}

bool isCloudOnline() {
  return cloudOnline;
}

bool isApMode() {
  return apMode;
}

unsigned long getCalibrationVersion() {
  return calibrationVersion;
}

// Fetch active mangga_id dari device_state (web set nama sebelum ukur).
// Return true kalau berhasil.
bool fetchActiveMangga(long *outManggaId, String *outManggaName) {
  if (WiFi.status() != WL_CONNECTED) return false;

  WiFiClientSecure client;
  client.setInsecure();
  HTTPClient http;
  http.begin(client, CLOUD_DEVICE_STATE_URL);
  http.addHeader("X-Device-Token", DEVICE_TOKEN);

  int httpCode = http.GET();
  if (httpCode == 200) {
    String resp = http.getString();
    DynamicJsonDocument doc(256);
    DeserializationError err = deserializeJson(doc, resp);
    if (!err && doc["ok"].as<bool>()) {
      *outManggaId = doc["manggaId"].as<long>();
      *outManggaName = doc["manggaName"].as<String>();
      http.end();
      return true;
    }
  }
  http.end();
  return false;
}

// Poll command dari dashboard. Return true kalau ada command yang dieksekusi.
// Command format (dari cloud): { id, action: "ukur", count: N, manggaId: <id> }
bool pollCommand() {
  if (WiFi.status() != WL_CONNECTED) return false;

  WiFiClientSecure client;
  client.setInsecure();  // HANYA development; pakai CLOUD_CA_CERT untuk produksi
  HTTPClient http;
  http.begin(client, CLOUD_COMMAND_URL);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Token", DEVICE_TOKEN);

  DynamicJsonDocument body(64);
  body["type"] = "poll";
  String bodyStr;
  serializeJson(body, bodyStr);

  int httpCode = http.POST(bodyStr);
  bool executed = false;

  if (httpCode == 200) {
    String resp = http.getString();
    DynamicJsonDocument respDoc(JSON_RESP_CAPACITY);
    DeserializationError err = deserializeJson(respDoc, resp);
    if (!err && respDoc["ok"].as<bool>() && respDoc["action"].as<String>() == "ukur") {
      long cmdId = respDoc["id"].as<long>();
      int count = respDoc["count"].as<int>();
      long manggaId = respDoc["manggaId"].as<long>();
      int step = respDoc["step"].as<int>();
      int total = respDoc["total"].as<int>();
      String manggaName = respDoc["manggaName"] | "";
      if (count < 1) count = 1;
      if (count > MAX_COMMAND_COUNT) count = MAX_COMMAND_COUNT;
      if (step < 1) step = 1;
      if (total < step) total = step;

      Serial.printf("[CLOUD] Command #%ld: ukur %d sampel untuk mangga %ld\n", cmdId, count, manggaId);

      // Set mangga aktif biar sampel ter-tag & kalibrasi scoped ke mangga tsb
      if (manggaId > 0 && manggaId != getCurrentManggaId()) {
        setCurrentManggaId(manggaId);
        Serial.printf("[CLOUD] Mangga aktif di-set ke %ld (dari command).\n", manggaId);
      }

      // OLED sinkron dengan wizard web: nama mangga + step/total
      if (manggaName.length() == 0) manggaName = "Mangga #" + String(manggaId);
      showCalibrationStep(manggaName, step, total);

      // Eksekusi dengan retry 3x — kalau sensor gagal baca (I2C), coba lagi.
      // Setelah 3x gagal, laporkan error ke cloud supaya dashboard tahu.
      int successCount = 0;
      for (int i = 0; i < count; i++) {
        Serial.printf("[CLOUD] Pengukuran command %d/%d\n", i + 1, count);
        bool ok = false;
        for (int attempt = 1; attempt <= 3; attempt++) {
          if (doMeasurementCycle()) {  // full cycle: baca + simpan + kirim + tampilkan
            ok = true;
            successCount++;
            break;
          }
          Serial.printf("[CLOUD] Sensor gagal baca (percobaan %d/3), retry...\n", attempt);
          delay(1000);
        }
        if (!ok) {
          Serial.println("[CLOUD] Sensor tetap gagal setelah 3x. Melaporkan ke cloud...");
          reportCommandResult(cmdId, false, "sensor_gagal", 3);
        }
        delay(500);  // jeda antar pengukuran biar stabil
      }

      if (successCount > 0) {
        reportCommandResult(cmdId, true, "ok", 3);
      }
      executed = true;
    } else if (!err && respDoc["action"].isNull()) {
      // Tidak ada command
      executed = false;
    } else {
      Serial.println("[CLOUD] Poll command: respons tidak dikenal.");
    }
  } else {
    Serial.printf("[CLOUD] Poll command HTTP %d\n", httpCode);
  }

  http.end();
  return executed;
}

// Laporkan hasil eksekusi command ke cloud (type=result). Supaya dashboard
// tahu kalau device gagal (misal sensor I2C bermasalah).
void reportCommandResult(long cmdId, bool success, const char *msg, int attempts) {
  if (WiFi.status() != WL_CONNECTED) return;

  WiFiClientSecure client;
  client.setInsecure();
  HTTPClient http;
  http.begin(client, CLOUD_COMMAND_URL);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Token", DEVICE_TOKEN);

  DynamicJsonDocument body(256);
  body["type"] = "result";
  body["id"] = cmdId;
  body["result"] = success ? "success" : "error_sensor";
  body["msg"] = msg;
  body["attempts"] = attempts;

  String bodyStr;
  serializeJson(body, bodyStr);
  int httpCode = http.POST(bodyStr);
  if (httpCode == 200) {
    Serial.printf("[CLOUD] Hasil command #%ld dilaporkan: %s\n", cmdId, success ? "sukses" : "gagal");
  } else {
    Serial.printf("[CLOUD] Gagal lapor hasil command #%ld (HTTP %d)\n", cmdId, httpCode);
  }
  http.end();
}
