from fastapi import FastAPI, Header, HTTPException, Request
from pydantic import BaseModel
import numpy as np
from sklearn.neural_network import MLPRegressor
from sklearn.preprocessing import StandardScaler
import os

app = FastAPI(title="NutriSense Mango - BPNN trainer")

EXPECTED_TOKEN = os.environ.get("TRAIN_SERVICE_TOKEN", "")

class TrainRequest(BaseModel):
    X: list[list[float]]
    y: list[float]

def extract_net(model: MLPRegressor) -> dict:
    """Ekstrak bobot & bias MLP jadi bentuk yang bisa dipakai forward pass di ESP32.
    Bobot dibulatkan ke 4 desimal biar JSON kecil (ESP32 simpan ~16 KB)."""
    def round2d(arr: np.ndarray) -> list:
        return [[round(float(v), 4) for v in row] for row in arr]

    return {
        "w": [round2d(layer) for layer in model.coefs_],
        "b": [round2d(layer.reshape(1, -1))[0] for layer in model.intercepts_],
    }

def mape_score(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)
    return float(np.mean(np.abs((y_true - y_pred) / y_true)) * 100.0)

@app.get("/health")
def health():
    return {"ok": True}

@app.post("/train")
def train(req: TrainRequest, x_train_token: str = Header(default="", alias="X-Train-Token")):
    if not EXPECTED_TOKEN or x_train_token != EXPECTED_TOKEN:
        raise HTTPException(status_code=401, detail="unauthorized")

    X = np.asarray(req.X, dtype=float)
    y = np.asarray(req.y, dtype=float)

    if X.ndim != 2 or len(X) == 0 or len(X) != len(y):
        raise HTTPException(status_code=400, detail="X harus 2D dan sepanjang y")

    n_features = X.shape[1]
    if n_features != 12:
        raise HTTPException(status_code=400, detail=f"feature count harus 12, dapat {n_features}")

    if len(y) < 10:
        raise HTTPException(status_code=400, detail="data terlalu sedikit untuk BPNN (min 10)")

    # Scaling standar (dipakai ESP32 saat inferensi)
    x_scaler = StandardScaler().fit(X)
    y_scaler = StandardScaler().fit(y.reshape(-1, 1))
    Xs = x_scaler.transform(X)
    ys = y_scaler.transform(y.reshape(-1, 1)).ravel()

    # Ensemble K=5 MLP, seed beda tiap net. Hidden (8,8) jurnal — dijaga muat
    # di JSON 16 KB ESP32 dengan pembulatan bobot 4 desimal.
    k = 5
    hidden = (8, 8)
    nets = []
    preds = np.zeros(len(y))

    for seed in range(k):
        mlp = MLPRegressor(
            hidden_layer_sizes=hidden,
            activation="relu",
            max_iter=2000,
            learning_rate_init=0.001,
            random_state=seed,
        )
        mlp.fit(Xs, ys)
        nets.append(extract_net(mlp))
        preds += mlp.predict(Xs)

    ensemble_pred = preds / k
    # Kembalikan ke skala asli untuk MAPE (in-sample)
    y_hat = y_scaler.inverse_transform(ensemble_pred.reshape(-1, 1)).ravel()
    mape = mape_score(y, y_hat)

    return {
        "mape": round(mape, 4),
        "sampleCount": len(y),
        "modelData": {
            "layers": [n_features, hidden[0], hidden[1], 1],
            "activations": ["relu", "relu", "linear"],
            "scaling": {
                "xMean": x_scaler.mean_.tolist(),
                "xStd": x_scaler.scale_.tolist(),
                "yMean": float(y_scaler.mean_[0]),
                "yStd": float(y_scaler.scale_[0]),
            },
            "nets": nets,
        },
    }
