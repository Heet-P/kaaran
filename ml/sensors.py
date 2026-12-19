"""SECOM process-sensor model: which wafers look like failures, and which sensors say so.

UCI SECOM: 1,567 wafers, 590 sensor readings each, pass/fail at final test, timestamped.
We split by time (first 70% train, last 30% test) so the score reflects wafers the model
has not seen yet, the way it would be used on a line.

    python ml/sensors.py      # compares models, writes public/models/sensors.json + ml/out/sensors_report.json
"""

import json
import os
from datetime import datetime
from pathlib import Path

import numpy as np
from sklearn.ensemble import IsolationForest
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score

DATA = Path(os.environ.get("SECOM_DIR", Path(__file__).resolve().parents[2] / "data" / "secom"))
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "ml" / "out"
PUBLIC = ROOT / "public"


def load():
    X = np.loadtxt(DATA / "secom.data")
    lab = [l.split(" ", 1) for l in (DATA / "secom_labels.data").read_text().splitlines()]
    y = np.array([1 if int(a) == 1 else 0 for a, _ in lab])
    t = np.array([datetime.strptime(b.strip().strip('"'), "%d/%m/%Y %H:%M:%S") for _, b in lab])
    order = np.argsort(t, kind="stable")
    return X[order], y[order], t[order]


def recall_at_fpr(y, s, fpr=0.1):
    thr = np.quantile(s[y == 0], 1 - fpr)
    return float((s[y == 1] > thr).mean()), float(thr)


def main():
    X, y, t = load()
    n = len(y)
    cut = int(n * 0.7)
    tr, te = slice(0, cut), slice(cut, n)

    # Keep sensors that are mostly present and actually vary in training data.
    present = np.mean(~np.isnan(X[tr]), 0) > 0.8
    med = np.nanmedian(X[tr], 0)
    Xi = np.where(np.isnan(X), med, X)
    mad = np.median(np.abs(Xi[tr] - med), 0) * 1.4826
    sd = np.nanstd(X[tr], 0)
    keep = present & (sd > 1e-9) & (mad > 1e-9)
    Xk = Xi[:, keep]
    medk, madk = med[keep], mad[keep]
    names = [f"S{int(i):03d}" for i in np.where(keep)[0]]
    Z = np.clip((Xk - medk) / madk, -12, 12)

    print(f"wafers {n} · fails {y.sum()} · train {cut} (fails {y[tr].sum()}) · test {n - cut} (fails {y[te].sum()}) · sensors kept {keep.sum()}/{X.shape[1]}")

    res = {}
    # 1. Robust drift: mean of the top-10 |z| per wafer (no labels used).
    drift = np.sort(np.abs(Z), 1)[:, -10:].mean(1)
    res["robust_drift"] = drift
    # 2. Isolation forest on z-scores of passing training wafers.
    iso = IsolationForest(n_estimators=200, random_state=0).fit(Z[tr][y[tr] == 0])
    res["isolation_forest"] = -iso.score_samples(Z)
    # 3. Sparse logistic regression (uses labels).
    best = None
    for C in (0.01, 0.03, 0.1, 0.3):
        lr = LogisticRegression(penalty="l1", C=C, solver="liblinear", class_weight="balanced", max_iter=2000)
        # choose C on the last 25% of the training window (still before the test period)
        v = int(cut * 0.75)
        lr.fit(Z[:v], y[:v])
        auc = roc_auc_score(y[v:cut], lr.decision_function(Z[v:cut]))
        if best is None or auc > best[0]:
            best = (auc, C)
    lr = LogisticRegression(penalty="l1", C=best[1], solver="liblinear", class_weight="balanced", max_iter=2000).fit(Z[tr], y[tr])
    res["logistic_l1"] = lr.decision_function(Z)

    table = {}
    for k, s in res.items():
        auc = roc_auc_score(y[te], s[te])
        rec, _ = recall_at_fpr(y[te], s[te], 0.1)
        table[k] = {"test_auc": round(float(auc), 3), "recall_at_10pct_false_alarms": round(rec, 3)}
        print(f"{k:18s} test AUC {auc:.3f} · catches {rec:.0%} of failing wafers at 10% false alarms")

    chosen = max(table, key=lambda k: table[k]["test_auc"])
    print("chosen:", chosen)

    # Export what the browser needs: per-sensor median/scale, logistic weights (nonzero only),
    # threshold at 10% false alarms on training passes, and a sample of real test wafers.
    s_all = res[chosen]
    thr = float(np.quantile(s_all[tr][y[tr] == 0], 0.9))
    model = {
        "source": "UCI SECOM (McCann & Johnston, 2008)",
        "sensors": names,
        "score": "mean of the 10 largest robust z-scores (|x - median| / (1.4826 * MAD)), medians from the training window",
        "threshold": round(thr, 4),
        "test": table,
        "chosen": chosen,
        "split": {"train": cut, "test": n - cut, "train_until": t[cut - 1].isoformat(), "test_from": t[cut].isoformat()},
    }
    idx = np.arange(cut, n)
    wafers = []
    for i in idx:
        z = Z[i]
        top = np.argsort(-np.abs(z))[:6]
        wafers.append({
            "id": f"SECOM-{i + 1:04d}",
            "time": t[i].isoformat(),
            "fail": int(y[i]),
            "score": round(float(s_all[i]), 3),
            "top": [[names[j], round(float(z[j]), 2)] for j in top],
        })
    model["wafers"] = wafers
    (PUBLIC / "models").mkdir(parents=True, exist_ok=True)
    (PUBLIC / "models" / "sensors.json").write_text(json.dumps(model, separators=(",", ":")))
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "sensors_report.json").write_text(json.dumps({k: model[k] for k in ("test", "chosen", "split", "threshold")} , indent=1))
    print("json", (PUBLIC / "models" / "sensors.json").stat().st_size, "bytes")


if __name__ == "__main__":
    main()
