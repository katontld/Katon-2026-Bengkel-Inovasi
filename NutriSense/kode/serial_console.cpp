#include "serial_console.h"
#include "storage.h"
#include "model.h"
#include "cloud_sync.h"
#include "config.h"
#include <Arduino.h>
#include <WiFi.h>
#include <LittleFS.h>

// doMeasurementCycle() ada di file .ino utama (non-static supaya bisa
// dipanggil dari sini juga, dipicu tombol D34 ATAU command serial "/ukur")
extern bool doMeasurementCycle();

static String lineBuffer = "";

static void printHelp() {
  Serial.println(F("\n=== NutriSense Mango - Serial Console ==="));
  Serial.println(F("Ketik command lalu Enter (line ending: Newline, baud 115200):"));
  Serial.println(F("  /ukur       - trigger pengukuran manual (pengganti tombol D34)"));
  Serial.println(F("  /mangga     - tampilkan ID mangga aktif"));
  Serial.println(F("  /mangga <id> - set mangga aktif (0 = global/tidak ada)"));
  Serial.println(F("  /kalibrasi  - tampilkan status & koefisien kalibrasi tersimpan"));
  Serial.println(F("  /data       - dump semua sampel tersimpan (format JSON)"));
  Serial.println(F("  /status     - status WiFi, cloud sync, jumlah sampel"));
  Serial.println(F("  /sync       - paksa kirim antrian offline ke cloud"));
  Serial.println(F("  /queue      - dump isi sync_queue.json & info LittleFS"));
  Serial.println(F("  /help       - tampilkan bantuan ini lagi"));
  Serial.println(F("==========================================\n"));
}

static void cmdKalibrasi() {
  const char *modelType = getCalibrationModelType();
  if (strlen(modelType) == 0) {
    Serial.println(F("[KALIBRASI] Belum ada kalibrasi tersimpan."));
    Serial.println(F("Kumpulkan sampel dulu pakai /ukur, isi hasil lab & hitung"));
    Serial.println(F("kalibrasi lewat dashboard web (buka /status buat lihat IP-nya)."));
    return;
  }

  Serial.printf("[KALIBRASI] Model: %s\n", modelType);
  if (strcmp(modelType, "linear") == 0) {
    float coef[NUM_FEATURES], intercept, mape;
    if (!loadCalibration(coef, &intercept, &mape)) {
      Serial.println(F("[KALIBRASI] File kalibrasi rusak/tidak terbaca."));
      return;
    }
    Serial.printf("  Intercept : %.4f\n", intercept);
    Serial.printf("  MAPE      : %.2f%%\n", mape);
    const char *labels[NUM_FEATURES] = {
      "R", "S", "T", "U", "V", "W",
      "colorR", "colorG", "colorB", "colorC", "temp", "hum"
    };
    for (int i = 0; i < NUM_FEATURES; i++) {
      Serial.printf("  w[%s] = %.6f\n", labels[i], coef[i]);
    }
  } else if (strcmp(modelType, "bpnn") == 0) {
    Serial.println(F("  (Model BPNN ensemble — bobot ada di calibration.json, dipakai"));
    Serial.println(F("   langsung untuk prediksi lokal tanpa menampilkan koefisien.)"));
  } else {
    Serial.printf("  Model tidak dikenal: %s\n", modelType);
  }
}

static void cmdMangga(int argc, const String *args) {
  long current = getCurrentManggaId();
  if (argc < 1) {
    if (current == MANGGA_NONE) {
      Serial.println(F("[MANGGA] Tidak ada mangga aktif (global)."));
      Serial.println(F("Set dengan: /mangga <id>"));
    } else {
      Serial.printf("[MANGGA] Mangga aktif: %ld\n", current);
    }
    return;
  }

  long id = strtol(args[0].c_str(), nullptr, 10);
  if (id < 0) {
    Serial.println(F("[MANGGA] ID harus >= 0 (0 = global)."));
    return;
  }
  if (setCurrentManggaId(id)) {
    if (id == MANGGA_NONE) {
      Serial.println(F("[MANGGA] Set ke GLOBAL — sampel tidak ter-tag ke mangga."));
    } else {
      Serial.printf("[MANGGA] Mangga aktif di-set ke %ld.\n", id);
      Serial.println(F("Sampel berikutnya akan ter-tag & memakai kalibrasi mangga ini."));
    }
  } else {
    Serial.println(F("[MANGGA] Gagal menyimpan (LittleFS?)."));
  }
}

static void cmdStatus() {
  Serial.println(F("[STATUS]"));
  Serial.print(F("  WiFi status  : "));
  Serial.println(WiFi.status() == WL_CONNECTED ? F("terhubung") : F("terputus"));
  Serial.print(F("  Cloud sync   : "));
  Serial.println(isCloudOnline() ? F("online") : F("offline (buffer)"));
  Serial.printf("  Antrian      : %d sampel menunggu\n", getQueuedCount());
  Serial.printf("  Jumlah sampel: %d\n", getSampleCount());
  long manggaId = getCurrentManggaId();
  if (manggaId == MANGGA_NONE) {
    Serial.println(F("  Mangga aktif : global"));
  } else {
    Serial.printf("  Mangga aktif : %ld\n", manggaId);
  }
  Serial.print(F("  Kalibrasi    : "));
  const char *mt = getCalibrationModelType();
  if (strlen(mt) == 0) {
    Serial.println(F("BELUM"));
  } else {
    Serial.printf("SUDAH (%s)\n", mt);
  }
  Serial.println(F("  Dashboard    : DIHAPUS"));
}

static void cmdSync() {
  Serial.println(F("[SYNC] Mencoba kirim antrian ke cloud..."));
  if (syncNow()) {
    Serial.println(F("[SYNC] Berhasil. Antrian terkirim."));
  } else {
    Serial.println(F("[SYNC] Gagal (offline / HTTP error). Sampel tetap di antrian."));
  }
}

static void cmdData() {
  Serial.println(F("[DATA] samples.json:"));
  Serial.println(getSamplesJson());
}

static void cmdQueue() {
  Serial.printf("[QUEUE] Free heap: %u bytes\n", ESP.getFreeHeap());
  Serial.printf("[QUEUE] Total heap: %u bytes\n", ESP.getHeapSize());
  Serial.printf("[QUEUE] Largest free block: %u bytes\n", ESP.getMaxAllocHeap());
  Serial.printf("[QUEUE] LittleFS used: %u bytes\n", LittleFS.usedBytes());
  Serial.printf("[QUEUE] LittleFS total: %u bytes\n", LittleFS.totalBytes());

  if (!LittleFS.exists(SYNC_QUEUE_FILE)) {
    Serial.println(F("[QUEUE] sync_queue.json tidak ada."));
    return;
  }

  File f = LittleFS.open(SYNC_QUEUE_FILE, "r");
  if (!f) {
    Serial.println(F("[QUEUE] Gagal buka sync_queue.json."));
    return;
  }
  Serial.printf("[QUEUE] File size: %u bytes\n", f.size());
  Serial.println(F("[QUEUE] Isi 0-600 byte:"));
  int count = 0;
  while (f.available() && count < 600) {
    char c = f.read();
    Serial.print(c);
    count++;
  }
  Serial.println();
  if (f.available()) Serial.println(F("[QUEUE] ... (dipotong)"));
  f.close();
}

static void processCommand(String cmd) {
  cmd.trim();

  if (cmd.startsWith("/mangga")) {
    String rest = cmd.substring(strlen("/mangga"));
    rest.trim();
    String args[1];
    int argc = 0;
    if (rest.length() > 0) {
      int sp = rest.indexOf(' ');
      args[0] = (sp >= 0) ? rest.substring(0, sp) : rest;
      argc = 1;
    }
    cmdMangga(argc, args);
    return;
  }

  cmd.toLowerCase();
  if (cmd == "/ukur") {
    Serial.println(F("[CMD] Memicu pengukuran manual..."));
    doMeasurementCycle();
  } else if (cmd == "/kalibrasi") {
    cmdKalibrasi();
  } else if (cmd == "/status") {
    cmdStatus();
  } else if (cmd == "/sync") {
    cmdSync();
  } else if (cmd == "/data") {
    cmdData();
  } else if (cmd == "/queue") {
    cmdQueue();
  } else if (cmd == "/help" || cmd == "") {
    printHelp();
  } else {
    Serial.print(F("[CMD] Command tidak dikenal: "));
    Serial.println(cmd);
    Serial.println(F("Ketik /help buat lihat daftar command."));
  }
}

void initSerialConsole() {
  printHelp();
}

void handleSerialConsole() {
  while (Serial.available() > 0) {
    char c = Serial.read();
    if (c == '\n' || c == '\r') {
      if (lineBuffer.length() > 0) {
        processCommand(lineBuffer);
        lineBuffer = "";
      }
    } else {
      lineBuffer += c;
    }
  }
}
