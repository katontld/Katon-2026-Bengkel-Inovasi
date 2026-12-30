"""
Latih Random Forest untuk prediksi Vitamin C mangga lalu ekspor ke C++ (m2cgen).

Konsisten dengan nutrisense.py:
  - Fitur = 12 kolom sensor (NIR 6 + warna 4 + suhu + humidity)
  - Agregasi per mangga (rata-rata fitur, vitc_lab tetap)
  - RandomForestRegressor(n_estimators=50, max_depth=3, random_state=42)
  - Seleksi fitur SelectKBest(f_regression, k=6)

Karena model final akan berjalan on-device (offline, instan), seleksi fitur
final dipilih dari SELURUH data training (ini adalah tahap deploy, bukan
evaluasi LOOCV). Untuk estimasi performa yang jujur, gunakan nutrisense.py
yang melakukan LOOCV dengan seleksi fitur di dalam tiap fold.

Output:
  - rf_model.h  : implementasi Random Forest murni C++ (m2cgen)
  - rf_scaling.h : mean & std StandardScaler dari 6 fitur terpilih
  - (stdout)     : urutan fitur terpilih + parameter scaler
"""

import csv
import io

import numpy as np
import pandas as pd
import m2cgen as m2c
from sklearn.ensemble import RandomForestRegressor
from sklearn.feature_selection import SelectKBest, f_regression
from sklearn.preprocessing import StandardScaler

CSV_PATH = "semua-mangga-calibrated copy.csv"
K_BEST = 6

FEATURE_COLS = [
    "nir_r", "nir_s", "nir_t", "nir_u", "nir_v", "nir_w",
    "color_r", "color_g", "color_b", "color_c",
    "temperature", "humidity",
]


def load_csv(path: str) -> pd.DataFrame:
    with open(path, encoding="utf-8") as f:
        raw_lines = f.read().splitlines()

    fixed_lines = [raw_lines[0]]
    for line in raw_lines[1:]:
        line = line.strip()
        if not line:
            continue
        if line.startswith('"') and line.endswith('"'):
            line = line[1:-1].replace('""', '"')
        fixed_lines.append(line)

    return pd.read_csv(io.StringIO("\n".join(fixed_lines)))


def aggregate_per_fruit(df: pd.DataFrame) -> pd.DataFrame:
    df = df.replace(["-", "", " ", "NA", "N/A"], np.nan)
    df = df.dropna(subset=FEATURE_COLS + ["vitc_lab"])

    nir_cols = FEATURE_COLS[:6]
    df = df[~(df[nir_cols] <= 0).any(axis=1)]
    df = df[df["temperature"].between(0, 50) & df["humidity"].between(0, 100)]

    agg = (
        df.groupby(["mangga_id", "mangga_name"])[FEATURE_COLS + ["vitc_lab"]]
        .agg({**{f: "mean" for f in FEATURE_COLS}, "vitc_lab": "first"})
        .reset_index()
    )
    return agg


def main():
    raw = load_csv(CSV_PATH)
    agg = aggregate_per_fruit(raw)

    X = agg[FEATURE_COLS].values.astype(float)
    y = agg["vitc_lab"].values.astype(float)

    # Seleksi fitur final (tahap deploy, bukan evaluasi).
    selector = SelectKBest(f_regression, k=K_BEST)
    selector.fit(X, y)
    selected_idx = np.argsort(selector.scores_)[::-1][:K_BEST]
    selected_idx = np.sort(selected_idx)  # jaga urutan kolom asli
    selected_cols = [FEATURE_COLS[i] for i in selected_idx]

    X_sel = X[:, selected_idx]

    scaler = StandardScaler()
    X_sel_scaled = scaler.fit_transform(X_sel)

    model = RandomForestRegressor(
        n_estimators=50, max_depth=3, random_state=42
    )
    model.fit(X_sel_scaled, y)

    # ---- Ekspor model C++ (m2cgen) ----
    cpp_code = m2c.export_to_c(model)

    header_guard = "RF_MODEL_H"
    model_h = (
        "#ifndef " + header_guard + "\n"
        "#define " + header_guard + "\n\n"
        "// Random Forest on-device untuk prediksi Vitamin C (mg/100g).\n"
        "// Dibuat otomatis oleh train_rf_model.py via m2cgen.\n"
        "// Fitur input (terpilih, sudah di-scale) harus urut sesuai rf_scaling.h.\n"
        "//   n_estimators=200, max_depth=4, random_state=42, k_best=" + str(K_BEST) + "\n\n"
        "double score(const double *input);\n\n"
        "#endif\n"
    )

    cpp_body = cpp_code.replace(
        "double score(double * input) {",
        "double score(const double *input) {",
    )

    with open("rf_model.h", "w", encoding="utf-8") as f:
        f.write(model_h)
        f.write("\n")
        f.write(cpp_body)
        f.write("\n")

    # ---- Ekspor parameter scaler ----
    scaling_h = (
        "#ifndef RF_SCALING_H\n"
        "#define RF_SCALING_H\n\n"
        "// StandardScaler: fitur terpilih urut = [" + ", ".join(selected_cols) + "]\n"
        "// Gunakan: x_scaled[i] = (x_raw[i] - mean[i]) / std[i]\n\n"
    )

    scaling_h += "static const int RF_N_FEATURES = " + str(K_BEST) + ";\n\n"

    mean_vals = ", ".join(f"{v:.10g}" for v in scaler.mean_)
    std_vals = ", ".join(f"{v:.10g}" for v in scaler.scale_)
    scaling_h += "static const double RF_MEAN[" + str(K_BEST) + "] = {" + mean_vals + "};\n"
    scaling_h += "static const double RF_STD[" + str(K_BEST) + "] = {" + std_vals + "};\n\n"
    scaling_h += "#endif\n"

    with open("rf_scaling.h", "w", encoding="utf-8") as f:
        f.write(scaling_h)

    print("=== FITUR TERPILIH (urut) ===")
    print(selected_cols)
    print("\n=== STANDARD SCALER ===")
    print("mean:", scaler.mean_)
    print("std :", scaler.scale_)
    print("\nOutput ditulis ke: rf_model.h dan rf_scaling.h")


if __name__ == "__main__":
    main()
