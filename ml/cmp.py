"""CMP virtual metrology with honest intervals.

PHM 2016 Data Challenge (CMP): per-wafer summaries of polisher sensors -> average removal rate.
Model: gradient-boosted trees for the rate, a second tree model for how hard each wafer is,
and normalised split-conformal calibration so each prediction carries a 90% interval.
If the interval is too wide to call in/out of spec, Kaaran abstains.

    python ml/cmp.py     # writes public/models/cmp.json + ml/out/cmp_report.json
"""

import json
import os
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingRegressor
from sklearn.model_selection import cross_val_predict

DATA = Path(os.environ.get("CMP_CSV", r"C:/Users/heet1/Desktop/College/IBM_DDG/src/models/cmp/data/cmp_train.csv"))
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "ml" / "out"
PUBLIC = ROOT / "public"
ALPHA = 0.1


def trees(model: GradientBoostingRegressor):
    """Flatten sklearn trees into arrays the browser can walk."""
    out = []
    for est in model.estimators_[:, 0]:
        t = est.tree_
        out.append({
            "f": t.feature.tolist(),
            "t": np.round(t.threshold, 6).tolist(),
            "l": t.children_left.tolist(),
            "r": t.children_right.tolist(),
            "v": np.round(t.value[:, 0, 0], 6).tolist(),
        })
    return {"init": float(model.init_.constant_[0][0]) if hasattr(model.init_, "constant_") else float(model._raw_predict_init(np.zeros((1, model.n_features_in_)))[0, 0]), "lr": model.learning_rate, "trees": out}


def main():
    d = pd.read_csv(DATA)
    y = d["AVG_REMOVAL_RATE"].to_numpy()
    d = d[(y > 0) & (y < 1000)].reset_index(drop=True)  # drop the handful of sensor-glitch rows
    y = d["AVG_REMOVAL_RATE"].to_numpy()
    stage = d["STAGE"].astype(str).to_numpy()
    feats = [c for c in d.columns if c not in ("AVG_REMOVAL_RATE", "WAFER_ID", "STAGE")]
    X = d[feats].to_numpy(dtype=float)
    X = np.column_stack([X, (stage == "A").astype(float)])
    feats = feats + ["STAGE_A"]

    wid = d["WAFER_ID"].astype(str).to_numpy()
    n = len(y)

    def fit(seed):
        # Split by wafer ID: some wafers appear more than once, and must not sit on both sides.
        ids = np.unique(wid)
        ids = np.random.default_rng(seed).permutation(ids)
        part = {w: (0 if i < 0.6 * len(ids) else 1 if i < 0.8 * len(ids) else 2) for i, w in enumerate(ids)}
        g = np.array([part[w] for w in wid])
        tr, cal, te = (np.where(g == k)[0] for k in (0, 1, 2))
        mu = GradientBoostingRegressor(n_estimators=250, max_depth=3, learning_rate=0.06, subsample=0.8, random_state=0).fit(X[tr], y[tr])
        # difficulty model trained on out-of-fold residuals, so it doesn't learn the in-sample (too small) errors
        oof = cross_val_predict(GradientBoostingRegressor(n_estimators=250, max_depth=3, learning_rate=0.06, subsample=0.8, random_state=0), X[tr], y[tr], cv=5)
        sig = GradientBoostingRegressor(n_estimators=120, max_depth=2, learning_rate=0.05, random_state=0).fit(X[tr], np.log(np.abs(y[tr] - oof) + 1))
        sigma = lambda x: np.exp(sig.predict(x))
        score_cal = np.abs(y[cal] - mu.predict(X[cal])) / sigma(X[cal])
        k = int(np.ceil((len(cal) + 1) * (1 - ALPHA))) - 1
        q = float(np.sort(score_cal)[min(k, len(cal) - 1)])
        pred, s_ = mu.predict(X[te]), sigma(X[te])
        width = 2 * q * s_
        # Abstain when the interval is wider than the widest 15% seen in calibration.
        wmax = float(np.quantile(2 * q * sigma(X[cal]), 0.85))
        keep = width <= wmax
        err = np.abs(y[te] - pred)
        st = {
            "mae": float(err.mean()),
            "base": float(np.mean(np.abs(y[te] - np.median(y[tr])))),
            "cover": float(np.mean(err <= q * s_)),
            "width": float(np.median(width)),
            "abstain": float(1 - keep.mean()),
            "mae_kept": float(err[keep].mean()),
        }
        return st, mu, sig, q, wmax, (tr, cal, te)

    runs = [fit(sd)[0] for sd in range(10)]
    avg = {k: float(np.mean([r[k] for r in runs])) for k in runs[0]}
    cov = [r["cover"] for r in runs]
    _, mu, sig, q, wmax, (tr, cal, te) = fit(0)
    report = {
        "source": "PHM Society 2016 Data Challenge (CMP)",
        "wafers": int(n),
        "split": "by wafer ID, 60% train / 20% calibration / 20% test, averaged over 10 random splits",
        "test_mae": round(avg["mae"], 2),
        "baseline_mae_median": round(avg["base"], 2),
        "coverage_90": round(avg["cover"], 3),
        "coverage_range": [round(min(cov), 3), round(max(cov), 3)],
        "median_width": round(avg["width"], 2),
        "abstain_rate": round(avg["abstain"], 3),
        "mae_when_answering": round(avg["mae_kept"], 2),
        "q": round(q, 4),
        "max_width": round(wmax, 3),
    }
    print(json.dumps(report, indent=1))

    imp = sorted(zip(feats, mu.feature_importances_), key=lambda a: -a[1])[:12]
    samples = []
    for i in te[:160]:
        samples.append({"id": f"CMP-{int(d['WAFER_ID'].iloc[i]) if str(d['WAFER_ID'].iloc[i]).isdigit() else i}", "stage": stage[i], "x": np.round(X[i], 4).tolist(), "y": round(float(y[i]), 2)})
    model = {
        "features": feats,
        "mu": trees(mu),
        "sigma": trees(sig),
        "sigma_log": True,
        "q": q,
        "max_width": wmax,
        "spec": {"lo": round(float(np.quantile(y[tr], 0.05)), 1), "hi": round(float(np.quantile(y[tr], 0.95)), 1)},
        "importance": [[f, round(float(v), 4)] for f, v in imp],
        "report": report,
        "samples": samples,
    }
    (PUBLIC / "models").mkdir(parents=True, exist_ok=True)
    (PUBLIC / "models" / "cmp.json").write_text(json.dumps(model, separators=(",", ":")))
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "cmp_report.json").write_text(json.dumps(report, indent=1))
    print("json", (PUBLIC / "models" / "cmp.json").stat().st_size, "bytes")


if __name__ == "__main__":
    main()
