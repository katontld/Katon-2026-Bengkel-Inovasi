"""
Analisis & Kalibrasi Sensor NIR untuk Prediksi Vitamin C Mangga (NutriSense Mango)
====================================================================================
Alur:
  1. Load & bersihkan data (file semua-mangga.csv mengandung double-quoting,
     ditangani otomatis oleh parser di bawah)
  2. Statistik deskriptif per fitur
  3. Korelasi fitur terhadap vitc_lab (dihitung di level MANGGA, bukan level baris,
     supaya tidak pseudoreplicated)
  4. Agregasi: rata-rata semua fitur per mangga_id (karena vitc_lab satu nilai per buah)
  5. Model: Linear Regression, Ridge, Random Forest, MLP (neural network kecil)
     - Seleksi fitur (k-best) dilakukan DI DALAM setiap fold LOOCV agar tidak leakage
  6. Evaluasi LOOCV -> MAPE & R2
  7. Rekomendasi metode

Requirement: pandas, numpy, scikit-learn
"""

import csv
import io
import warnings

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.feature_selection import SelectKBest, f_regression
from sklearn.linear_model import LinearRegression, Ridge
from sklearn.metrics import r2_score
from sklearn.model_selection import LeaveOneOut
from sklearn.neural_network import MLPRegressor
from sklearn.preprocessing import StandardScaler

warnings.filterwarnings("ignore")
RANDOM_STATE = 42

FEATURE_COLS = [
    "nir_r", "nir_s", "nir_t", "nir_u", "nir_v", "nir_w",
    "color_r", "color_g", "color_b", "color_c",
    "temperature", "humidity",
]

CSV_PATH = "semua-mangga-calibrated.csv"


# ---------------------------------------------------------------------------
# 1. LOAD & BERSIHKAN DATA
# ---------------------------------------------------------------------------
def load_raw_csv(path: str) -> pd.DataFrame:
    """
    File sumber ternyata di-double-quote per baris (kemungkinan hasil export
    yang membungkus seluruh baris dalam tanda kutip karena kolom 'jam'
    mengandung koma). Baris data terlihat seperti:
        "45,Pengamatan 5 - Mangga C,293,""19/08/2026, 15.19.44"",2999,...,5.28"
    Fungsi ini melepas pembungkus kutip terluar & un-escape kutip ganda,
    baru diparse sebagai CSV standar.
    """
    with open(path, encoding="utf-8") as f:
        raw_lines = f.read().splitlines()

    fixed_lines = [raw_lines[0]]  # header tidak dibungkus, biarkan apa adanya
    for line in raw_lines[1:]:
        line = line.strip()
        if not line:
            continue
        if line.startswith('"') and line.endswith('"'):
            line = line[1:-1].replace('""', '"')
        fixed_lines.append(line)

    fixed_csv = "\n".join(fixed_lines)
    df = pd.read_csv(io.StringIO(fixed_csv))
    return df


def clean_data(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()

    # a) Cek nilai kosong / placeholder "-"
    df = df.replace(["-", "", " ", "NA", "N/A"], np.nan)
    n_missing = df[FEATURE_COLS + ["vitc_lab"]].isna().sum().sum()
    print(f"[clean] Total sel kosong terdeteksi: {n_missing}")
    df = df.dropna(subset=FEATURE_COLS + ["vitc_lab"])

    # b) Cek nilai NIR <= 0 (sensor gagal baca)
    nir_cols = ["nir_r", "nir_s", "nir_t", "nir_u", "nir_v", "nir_w"]
    bad_nir = (df[nir_cols] <= 0).any(axis=1)
    print(f"[clean] Baris dengan NIR <= 0: {bad_nir.sum()}")
    df = df[~bad_nir]

    # c) Cek suhu di luar rentang wajar 0-50 C, kelembapan 0-100%
    bad_env = ~df["temperature"].between(0, 50) | ~df["humidity"].between(0, 100)
    print(f"[clean] Baris dengan suhu/kelembapan tidak wajar: {bad_env.sum()}")
    df = df[~bad_env]

    # d) Cek REPLIKAT dengan sensor-contact failure: dalam satu mangga (beberapa
    #    kali ulangan/sisi), kalau SATU baris turun drastis di SEMUA 6 kanal NIR
    #    sekaligus dibanding baris lain pada mangga yang sama, itu indikasi kuat
    #    sensor tidak menempel sempurna saat baca -- bukan variasi biologis wajar.
    #    Kriteria: nir_r baris tsb < 60% dari median nir_r replikat mangga yang
    #    sama, DAN pola serupa (turun) di >=4 dari 6 kanal NIR lainnya.
    def flag_bad_contact(g):
        med = g[nir_cols].median()
        drop_ratio = g[nir_cols] / med
        n_channels_low = (drop_ratio < 0.6).sum(axis=1)
        return n_channels_low >= 4
    bad_contact = df.groupby("mangga_id", group_keys=False).apply(flag_bad_contact)
    print(f"[clean] Baris terindikasi sensor tidak menempel sempurna (dibuang): {bad_contact.sum()}")
    if bad_contact.sum() > 0:
        print(df.loc[bad_contact, ["mangga_name", "jam"] + nir_cols].to_string(index=False))
    df = df[~bad_contact]

    # e) Cek outlier statistik (IQR) per fitur -- HANYA untuk pelaporan.
    #    Tidak dibuang otomatis karena n kecil & variasi antar sisi buah
    #    memang diharapkan (bukan error alat).
    print("[clean] Deteksi outlier IQR per fitur (dilaporkan, tidak dibuang):")
    for c in FEATURE_COLS:
        q1, q3 = df[c].quantile([0.25, 0.75])
        iqr = q3 - q1
        lo, hi = q1 - 1.5 * iqr, q3 + 1.5 * iqr
        n_out = ((df[c] < lo) | (df[c] > hi)).sum()
        if n_out > 0:
            print(f"    - {c}: {n_out} baris di luar [{lo:.1f}, {hi:.1f}]")

    return df.reset_index(drop=True)


# ---------------------------------------------------------------------------
# 2 & 3. STATISTIK DESKRIPTIF & KORELASI
# ---------------------------------------------------------------------------
def descriptive_stats(df: pd.DataFrame) -> pd.DataFrame:
    return df[FEATURE_COLS + ["vitc_lab"]].agg(["mean", "std", "min", "max"]).T


# ---------------------------------------------------------------------------
# 4. AGREGASI PER MANGGA
# ---------------------------------------------------------------------------
def aggregate_per_fruit(df: pd.DataFrame) -> pd.DataFrame:
    agg = (
        df.groupby(["mangga_id", "mangga_name"])[FEATURE_COLS + ["vitc_lab"]]
        .agg({**{f: "mean" for f in FEATURE_COLS}, "vitc_lab": "first"})
        .reset_index()
    )
    n_reps = df.groupby("mangga_id").size().rename("n_reps")
    agg = agg.merge(n_reps, on="mangga_id")
    return agg


# ---------------------------------------------------------------------------
# 5 & 6. MODEL + LOOCV
# ---------------------------------------------------------------------------
def run_loocv(X: np.ndarray, y: np.ndarray, make_model, k_best: int | None = 6):
    """
    LOOCV manual. Jika k_best diisi, seleksi fitur (SelectKBest f_regression)
    dilakukan DI DALAM setiap fold (fit hanya pada data train) supaya
    tidak terjadi data leakage dari fold test ke proses seleksi fitur.
    """
    n = len(y)
    loo = LeaveOneOut()
    preds = np.zeros(n)

    for train_idx, test_idx in loo.split(X):
        X_train, X_test = X[train_idx], X[test_idx]
        y_train = y[train_idx]

        scaler = StandardScaler()
        X_train_s = scaler.fit_transform(X_train)
        X_test_s = scaler.transform(X_test)

        if k_best is not None:
            selector = SelectKBest(f_regression, k=k_best)
            X_train_s = selector.fit_transform(X_train_s, y_train)
            X_test_s = selector.transform(X_test_s)

        model = make_model()
        model.fit(X_train_s, y_train)
        preds[test_idx] = model.predict(X_test_s)

    mape = np.mean(np.abs((y - preds) / y)) * 100
    mae = np.mean(np.abs(y - preds))
    r2 = r2_score(y, preds)
    return {"MAPE_%": mape, "MAE": mae, "R2": r2, "y_pred": preds}


def best_model_vs_ideal_line(agg: pd.DataFrame, out_png: str = "nutrisense_vs_titrasi.png"):
    """
    Bandingkan prediksi model TERBAIK (Random Forest, dipilih dari hasil
    evaluate_all_models) terhadap nilai titrasi lab, dalam bentuk scatter
    plot vs garis ideal (prediksi = titrasi). Prediksi memakai LOOCV supaya
    tiap titik adalah prediksi "out-of-sample" (buah itu tidak ikut dilatih).

    Mengembalikan DataFrame per-mangga (nilai titrasi, prediksi, error %)
    dan menyimpan grafiknya ke out_png.
    """
    X = agg[FEATURE_COLS].values
    y = agg["vitc_lab"].values

    res = run_loocv(
        X, y,
        make_model=lambda: RandomForestRegressor(n_estimators=200, max_depth=4, random_state=RANDOM_STATE),
        k_best=6,
    )
    pred = res["y_pred"]

    out = agg[["mangga_id", "mangga_name"]].copy()
    out["vitc_lab_titrasi"] = y
    out["vitc_pred_nutrisense"] = pred
    out["error_abs"] = np.abs(y - pred)
    out["error_pct"] = np.abs((y - pred) / y) * 100
    out = out.sort_values("mangga_name", ascending=False).reset_index(drop=True)

    # --- plot ---
    fig, ax = plt.subplots(figsize=(7, 7))
    lims = [min(y.min(), pred.min()) - 1, max(y.max(), pred.max()) + 1]
    x_line = np.linspace(lims[0], lims[1], 100)

    ax.plot(lims, lims, "k--", linewidth=1.5, label="Garis ideal (prediksi = titrasi)")
    mape_frac = res['MAPE_%'] / 100
    ax.fill_between(x_line, x_line * (1 - mape_frac), x_line * (1 + mape_frac), color="gray", alpha=0.12,
                     label=f"Zona ±{res['MAPE_%']:.2f}% dari nilai titrasi")
    ax.scatter(y, pred, s=70, color="#2E7D32", edgecolor="black", zorder=3,
               label="Hasil NutriSense Mango (LOOCV)")

    for _, row in out.iterrows():
        label = row["mangga_name"]
        ax.annotate(label, (row["vitc_lab_titrasi"], row["vitc_pred_nutrisense"]),
                    fontsize=7, xytext=(4, 4), textcoords="offset points", color="gray")

    ax.set_xlim(lims)
    ax.set_ylim(lims)
    ax.set_aspect("equal")
    ax.set_xlabel("Vitamin C hasil TITRASI LAB (mg/100g)")
    ax.set_ylabel("Vitamin C prediksi NUTRISENSE MANGO (mg/100g)")
    ax.set_title(
        f"Prediksi NutriSense Mango vs Titrasi Lab (Random Forest, LOOCV)\n"
        f"MAPE = {res['MAPE_%']:.2f}% | R² = {res['R2']:.3f} | "
        f"RMSE = {np.sqrt(np.mean((y-pred)**2)):.2f} mg/100g"
    )
    ax.legend(loc="upper left", fontsize=9)
    ax.grid(alpha=0.25)
    plt.tight_layout()
    plt.savefig(out_png, dpi=150)
    plt.close(fig)

    return out


def plot_diff_dumbbell(ideal_cmp: pd.DataFrame, out_png: str = "selisih_per_mangga.png"):
    """
    Dumbbell chart: untuk tiap mangga, tampilkan titik titrasi (acuan) dan
    titik prediksi berdampingan, dihubungkan garis -- supaya gap-nya
    langsung kelihatan besarnya berapa, bukan cuma posisi relatif ke garis
    ideal seperti di scatter plot.
    """
    df = ideal_cmp.sort_values("mangga_name", ascending=True).reset_index(drop=True)
    labels = df["mangga_name"]
    y_pos = np.arange(len(df))

    fig, ax = plt.subplots(figsize=(9, 8))
    for i, row in df.iterrows():
        ax.plot([row["vitc_lab_titrasi"], row["vitc_pred_nutrisense"]], [i, i],
                color="gray", linewidth=1.5, zorder=1)

    ax.scatter(df["vitc_lab_titrasi"], y_pos, s=90, color="#1565C0", edgecolor="black",
               zorder=3, label="Titrasi lab (acuan)")
    ax.scatter(df["vitc_pred_nutrisense"], y_pos, s=90, color="#2E7D32", edgecolor="black",
               zorder=3, marker="D", label="Prediksi NutriSense Mango")

    for i, row in df.iterrows():
        x_annot = max(row["vitc_lab_titrasi"], row["vitc_pred_nutrisense"]) + 1.2
        color = "#B71C1C" if row["error_pct"] > 25 else "gray"
        ax.annotate(f"{row['error_pct']:.0f}%", (x_annot, i), fontsize=8, va="center", color=color)

    ax.set_yticks(y_pos)
    ax.set_yticklabels(labels, fontsize=9)
    ax.set_xlabel("Vitamin C (mg/100g)")
    ax.set_title("Selisih Prediksi NutriSense Mango vs Titrasi Lab per Mangga")
    ax.legend(loc="upper right", fontsize=9)
    ax.grid(axis="x", alpha=0.3)
    plt.tight_layout()
    plt.savefig(out_png, dpi=150)
    plt.close(fig)


def evaluate_all_models(agg: pd.DataFrame) -> pd.DataFrame:
    X = agg[FEATURE_COLS].values
    y = agg["vitc_lab"].values

    model_defs = {
        "Linear Regression": lambda: LinearRegression(),
        "Ridge Regression": lambda: Ridge(alpha=10.0),
        "Random Forest": lambda: RandomForestRegressor(
            n_estimators=200, max_depth=4, random_state=RANDOM_STATE
        ),
        "MLP (Neural Net kecil)": lambda: MLPRegressor(
            hidden_layer_sizes=(8,), activation="relu", alpha=1.0,
            max_iter=5000, random_state=RANDOM_STATE
        ),
    }

    # Baseline: selalu prediksi rata-rata (pembanding, bukan "model")
    loo = LeaveOneOut()
    base_preds = np.zeros(len(y))
    for train_idx, test_idx in loo.split(y):
        base_preds[test_idx] = y[train_idx].mean()
    base_mape = np.mean(np.abs((y - base_preds) / y)) * 100
    base_r2 = r2_score(y, base_preds)

    rows = {"Baseline (prediksi rata-rata)": {"MAPE_%": base_mape, "MAE": np.mean(np.abs(y-base_preds)), "R2": base_r2}}

    for name, make_model in model_defs.items():
        res = run_loocv(X, y, make_model, k_best=6)
        rows[name] = {"MAPE_%": res["MAPE_%"], "MAE": res["MAE"], "R2": res["R2"]}

    return pd.DataFrame(rows).T


# ---------------------------------------------------------------------------
# MAIN
# ---------------------------------------------------------------------------
def main():
    print("=" * 70)
    print("1. LOAD & BERSIHKAN DATA")
    print("=" * 70)
    raw = load_raw_csv(CSV_PATH)
    print(f"Baris awal (raw): {len(raw)}")
    clean = clean_data(raw)
    print(f"Baris setelah cleaning: {len(clean)}")
    print(f"Jumlah mangga unik: {clean['mangga_id'].nunique()}")

    print("\n" + "=" * 70)
    print("2. STATISTIK DESKRIPTIF (level baris/pengukuran)")
    print("=" * 70)
    print(descriptive_stats(clean).round(2))

    print("\n" + "=" * 70)
    print("4. AGREGASI PER MANGGA (mean tiap fitur, vitc_lab tetap)")
    print("=" * 70)
    agg = aggregate_per_fruit(clean)
    print(agg.round(2))

    print("\n" + "=" * 70)
    print("3. KORELASI TERHADAP vitc_lab (dihitung di LEVEL MANGGA, n=%d)" % len(agg))
    print("   -> dihitung di level mangga, bukan level baris, supaya tidak")
    print("      pseudoreplicated (baris dlm 1 mangga tidak independen)")
    print("=" * 70)
    corr = agg[FEATURE_COLS + ["vitc_lab"]].corr()["vitc_lab"].drop("vitc_lab")
    print(corr.sort_values(key=np.abs, ascending=False).round(3))

    print("\n" + "=" * 70)
    print("5 & 6. PERBANDINGAN MODEL DENGAN LOOCV")
    print("=" * 70)
    results = evaluate_all_models(agg)
    print(results.round(3))

    print("\n" + "=" * 70)
    print("7. MODEL TERBAIK (Random Forest) vs GARIS IDEAL TITRASI")
    print("=" * 70)
    ideal_cmp = best_model_vs_ideal_line(agg)
    print(ideal_cmp.round(2).to_string(index=False))
    print(f"\nMAPE keseluruhan: {ideal_cmp['error_pct'].mean():.2f}%")
    print("Grafik scatter disimpan ke: nutrisense_vs_titrasi.png")

    # Save comparison to CSV automatically
    ideal_cmp_to_save = ideal_cmp.copy()
    ideal_cmp_to_save.columns = ["mangga_id", "Nama Mangga", "Titrasi Lab (mg/100g)", "NutriSense (mg/100g)", "Error Abs (mg/100g)", "Error (%)"]
    ideal_cmp_to_save = ideal_cmp_to_save[["Nama Mangga", "Titrasi Lab (mg/100g)", "NutriSense (mg/100g)", "Error (%)"]].round(2)
    ideal_cmp_to_save.to_csv("hasil_prediksi_nutrisense.csv", index=False)
    print("Data tabel perbandingan disimpan ke: hasil_prediksi_nutrisense.csv")

    plot_diff_dumbbell(ideal_cmp)
    print("Grafik selisih per mangga disimpan ke: selisih_per_mangga.png")

    print("\n" + "=" * 70)
    print("SELESAI. Lihat laporan naratif untuk interpretasi & rekomendasi.")
    print("=" * 70)

    return clean, agg, results, ideal_cmp


if __name__ == "__main__":
    main()