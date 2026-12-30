#include "display.h"
#include "config.h"
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

static Adafruit_SSD1306 oled(OLED_WIDTH, OLED_HEIGHT, &Wire, OLED_RESET_PIN);
static bool oledReady = false;

bool initDisplay() {
  if (!oled.begin(SSD1306_SWITCHCAPVCC, OLED_ADDR)) {
    Serial.println("[OLED] Gagal init SSD1306 (belum terpasang / salah wiring). Lanjut tanpa OLED, hasil tetap tampil di Serial.");
    oledReady = false;
    return false;
  }
  oledReady = true;
  oled.clearDisplay();
  oled.setTextColor(SSD1306_WHITE);
  oled.display();
  return true;
}

void showIdle(int sampleCount, bool calibrated) {
  (void)sampleCount;
  if (!oledReady) return;
  oled.clearDisplay();
  oled.setTextSize(1);
  oled.setCursor(0, 0);
  oled.println("NutriSense Mango");
  oled.drawLine(0, 10, 128, 10, SSD1306_WHITE);
  oled.setCursor(0, 20);
  oled.println("Sudah siap.");
  oled.setCursor(0, 36);
  oled.println("Tekan tombol di");
  oled.setCursor(0, 48);
  oled.println("samping untuk ukur.");
  oled.display();
}

// Mode kalibrasi: WiFi tersambung tapi model belum siap — semua proses
// (kumpulkan sampel, titrasi, hitung kalibrasi) dikendalikan dari website.
void showCalibrationMode(int sampleCount) {
  (void)sampleCount;  // jumlah sampel tidak lagi ditampilkan
  if (!oledReady) return;
  oled.clearDisplay();
  oled.setTextSize(1);
  oled.setCursor(0, 0);
  oled.println("Mode Kalibrasi");
  oled.drawLine(0, 10, 128, 10, SSD1306_WHITE);
  oled.setCursor(0, 20);
  oled.println("Ukur & kalibrasi");
  oled.setCursor(0, 30);
  oled.println("dari website:");
  oled.setCursor(0, 42);
  oled.println("ggp6m32w.");
  oled.setCursor(0, 52);
  oled.println("insforge.site");
  oled.display();
}

void showMeasuring() {
  if (!oledReady) return;
  oled.clearDisplay();
  oled.setTextSize(1);
  oled.setCursor(0, 0);
  oled.println("NutriSense Mango");
  oled.drawLine(0, 10, 128, 10, SSD1306_WHITE);
  oled.setCursor(0, 20);
  oled.println("Mengukur...");
  oled.setCursor(0, 32);
  oled.println("Mohon tunggu");

  // Spinner animasi
  const int cx = 100, cy = 40, r = 8;
  static int spinPhase = 0;
  for (int i = 0; i < 8; i++) {
    int x = cx + r * cos((i * 45.0) * DEG_TO_RAD);
    int y = cy + r * sin((i * 45.0) * DEG_TO_RAD);
    if (i == (spinPhase % 8)) {
      oled.fillCircle(x, y, 2, SSD1306_WHITE);
    } else {
      oled.drawCircle(x, y, 1, SSD1306_WHITE);
    }
  }
  spinPhase++;

  // Bar progress
  oled.drawRect(0, 54, 128, 8, SSD1306_WHITE);
  oled.display();
}

void showMeasuringProgress(int step, int total) {
  if (!oledReady) return;
  oled.clearDisplay();
  oled.setTextSize(1);
  oled.setCursor(0, 0);
  oled.println("NutriSense Mango");
  oled.drawLine(0, 10, 128, 10, SSD1306_WHITE);
  oled.setCursor(0, 20);
  oled.printf("Mengukur %d/%d...", step, total);
  oled.setCursor(0, 32);
  oled.println("Mohon tunggu");

  // Spinner animasi
  const int cx = 100, cy = 44, r = 8;
  static int spinPhase2 = 0;
  for (int i = 0; i < 8; i++) {
    int x = cx + r * cos((i * 45.0) * DEG_TO_RAD);
    int y = cy + r * sin((i * 45.0) * DEG_TO_RAD);
    if (i == (spinPhase2 % 8)) {
      oled.fillCircle(x, y, 2, SSD1306_WHITE);
    } else {
      oled.drawCircle(x, y, 1, SSD1306_WHITE);
    }
  }
  spinPhase2++;

  // Bar progress
  int progress = (total > 0) ? (step * 128 / total) : 0;
  oled.fillRect(0, 56, progress, 6, SSD1306_WHITE);
  oled.drawRect(0, 56, 128, 6, SSD1306_WHITE);
  oled.display();
}

void showError(const char *line1, const char *line2) {
  if (!oledReady) return;
  oled.clearDisplay();
  oled.setTextSize(1);
  oled.setCursor(0, 0);
  oled.println("NutriSense Mango");
  oled.drawLine(0, 10, 128, 10, SSD1306_WHITE);
  oled.setCursor(0, 16);
  oled.println("ERROR:");
  oled.setCursor(0, 28);
  oled.println(line1);
  if (line2 && strlen(line2) > 0) {
    oled.setCursor(0, 40);
    oled.println(line2);
  }
  oled.display();
}

void showResult(const SensorReading &r, float vitC, bool calibrated) {
  if (!oledReady) return;
  // Halaman 1: ringkasan sensor mentah
  oled.clearDisplay();
  oled.setTextSize(1);
  oled.setCursor(0, 0);
  oled.println("Hasil Pengukuran:");
  oled.drawLine(0, 10, 128, 10, SSD1306_WHITE);
  oled.setCursor(0, 14);
  oled.printf("NIR R:%.0f S:%.0f T:%.0f\n", r.nir[0], r.nir[1], r.nir[2]);
  oled.printf("NIR U:%.0f V:%.0f W:%.0f\n", r.nir[3], r.nir[4], r.nir[5]);
  oled.printf("RGB:%.0f,%.0f,%.0f C:%.0f\n", r.colorR, r.colorG, r.colorB, r.colorC);
  oled.printf("Suhu:%.1fC RH:%.0f%%\n", r.temperature, r.humidity);
  oled.display();
  delay(2500);

  // Halaman 2: estimasi vitamin C
  oled.clearDisplay();
  oled.setTextSize(1);
  oled.setCursor(0, 0);
  oled.println("Estimasi Vitamin C:");
  oled.drawLine(0, 10, 128, 10, SSD1306_WHITE);

  if (calibrated) {
    oled.setTextSize(2);
    oled.setCursor(10, 25);
    oled.printf("%.1f", vitC);
    oled.setTextSize(1);
    oled.setCursor(10, 45);
    oled.println("mg/100g");
  } else {
    oled.setTextSize(1);
    oled.setCursor(0, 25);
    oled.println("Model belum");
    oled.println("dikalibrasi.");
    oled.println("Kalibrasi via");
    oled.println("dashboard web.");
  }
  oled.display();
  delay(5000);
}

void showMessage(const String &line1, const String &line2) {
  if (!oledReady) return;
  oled.clearDisplay();
  oled.setTextSize(1);
  oled.setCursor(0, 20);
  oled.println(line1);
  if (line2.length() > 0) {
    oled.setCursor(0, 32);
    oled.println(line2);
  }
  oled.display();
}

// ---- WiFi connecting (animasi loading) ----
// Ikon WiFi digambar manual (busur-busur) di kiri, spinner putar di kanan.
void showWifiConnecting(int phase, const String &ssid) {
  if (!oledReady) return;

  oled.clearDisplay();
  oled.setTextSize(1);
  oled.setCursor(0, 0);
  oled.println("Menghubungkan ke:");
  oled.setCursor(0, 12);
  if (ssid.length() > 0) {
    oled.println(ssid);
  } else {
    oled.println("WiFi...");
  }

  // Ikon WiFi: 3 busur + titik di tengah (Adafruit GFX tidak punya drawArc,
  // jadi gambar manual pakai drawPixel sepanjang sudut busur)
  const int cx = 30, cy = 44;
  for (int i = 0; i < 3; i++) {
    int r = 7 + i * 6;
    for (int a = 200; a <= 340; a += 4) {
      int x = cx + (r * cos(a * DEG_TO_RAD));
      int y = cy + (r * sin(a * DEG_TO_RAD));
      oled.drawPixel(x, y, SSD1306_WHITE);
    }
  }
  oled.fillCircle(cx, cy, 1, SSD1306_WHITE);

  // Spinner: titik kecil mengelilingi lingkaran (8 posisi), phase 0..7
  const int sx = 100, sy = 42, sr = 10;
  for (int i = 0; i < 8; i++) {
    int x = sx + sr * cos((i * 45.0) * DEG_TO_RAD);
    int y = sy + sr * sin((i * 45.0) * DEG_TO_RAD);
    if (i == (phase % 8)) {
      oled.fillCircle(x, y, 2, SSD1306_WHITE);
    } else {
      oled.drawCircle(x, y, 1, SSD1306_WHITE);
    }
  }
  oled.display();
}

// ---- Kalibrasi step (command dari website) ----
void showCalibrationStep(const String &manggaName, int step, int total) {
  if (!oledReady) return;
  oled.clearDisplay();
  oled.setTextSize(1);
  oled.setCursor(0, 0);
  oled.println("Kalibrasi");
  oled.drawLine(0, 10, 128, 10, SSD1306_WHITE);
  oled.setCursor(0, 18);
  oled.println(manggaName);
  oled.setCursor(0, 32);
  oled.printf("Step %d dari %d\n", step, total);
  oled.setCursor(0, 46);
  oled.println("Mengukur...");
  oled.display();
}

// ---- Access Point info (gagal konek STA) ----
void showAPInfo(const String &apSsid, const String &apPassword) {
  if (!oledReady) return;

  oled.clearDisplay();
  oled.setTextSize(1);
  oled.setCursor(0, 0);
  oled.println("Hotspot aktif:");
  oled.setCursor(0, 10);
  oled.println("Nama  : " + apSsid);
  oled.setCursor(0, 20);
  oled.println("Pass  : " + apPassword);
  oled.drawLine(0, 32, 128, 32, SSD1306_WHITE);
  oled.setCursor(0, 36);
  oled.println("Buka WiFi settings,");
  oled.setCursor(0, 46);
  oled.println("pilih jaringan di atas,");
  oled.setCursor(0, 56);
  oled.println("lalu atur WiFi config.");
  oled.display();
}
