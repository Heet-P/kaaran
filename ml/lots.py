"""Build the wafer pool the app draws simulated lots from.

Every labelled WM-811K test-split wafer with a defect pattern, plus a sample of "None" ones.
The classifier never trained on any of them. The simulator draws wafers by their human label;
the engine only ever sees the classifier's call, so classification mistakes flow through.

    python ml/lots.py

Writes
  public/data/wafers.json   per wafer [predicted class, confidence %, yield %, dataset label + 1 (0 = none)], source lot, die count
  public/data/wafers.bin    the packed 64x64 maps, 1024 bytes per wafer, same order
"""

import base64
import json

import numpy as np
import torch

from wafer import CLASSES, DATA, OUT, PUBLIC, ROOT, WaferNet, load_maps, predict

NONE = 2200


def main():
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    meta = np.load(DATA / "meta.npz")
    gt, split, lot, die = meta["gt"], meta["split"], meta["lot"], meta["die"]
    names = json.loads((DATA / "lots.json").read_text())
    rng = np.random.default_rng(11)

    cand = np.where((split == 2) & (gt >= 0))[0]
    model = WaferNet().to(dev)
    model.load_state_dict(torch.load(OUT / "wafer.pt", map_location=dev))
    pred, conf = [], []
    for i in range(0, len(cand), 20000):
        pr = predict(model, load_maps(cand[i : i + 20000]), dev, tta=True)
        pred.append(pr.argmax(1))
        conf.append(pr.max(1))
        print("classified", min(i + 20000, len(cand)), "/", len(cand), flush=True)
    pred, conf = np.concatenate(pred), np.concatenate(conf)

    keep = []
    for c, name in enumerate(CLASSES):
        sel = np.where(gt[cand] == c)[0]
        n = NONE if name == "None" else len(sel)
        take = np.sort(rng.choice(sel, min(n, len(sel)), replace=False))
        keep.append(take)
        agree = float((pred[take] == c).mean()) if len(take) else 0
        print(f"{name:10s} labelled {len(sel):6d} kept {len(take)} · classifier agrees on {agree:.0%}")
    keep = np.concatenate(keep)
    idx = cand[keep]
    maps = load_maps(idx)
    area = (maps > 0).sum((1, 2))
    fails = (maps == 2).sum((1, 2))
    yld = 1 - fails / np.maximum(area, 1)

    rows = bytearray()
    for k, w in enumerate(idx):
        rows += bytes([int(pred[keep[k]]), int(round(conf[keep[k]] * 100)), int(round(yld[k] * 100)), int(gt[w]) + 1])
    doc = {
        "source": "WM-811K (Wu et al., 2015): labelled test-split wafers only, never used in training",
        "classes": CLASSES,
        "encoding": "w = base64 of n x [predicted class, confidence %, yield %, dataset label + 1 (0 = unlabeled)]",
        "w": base64.b64encode(bytes(rows)).decode(),
        "lot": [names[int(lot[w])] if int(lot[w]) < len(names) else f"lot{int(lot[w])}" for w in idx],
        "die": [int(die[w]) for w in idx],
    }
    (PUBLIC / "data").mkdir(parents=True, exist_ok=True)
    (ROOT / "src" / "data").mkdir(parents=True, exist_ok=True)
    (ROOT / "src" / "data" / "wafers.json").write_text(json.dumps(doc, separators=(",", ":")))
    raw = np.memmap(DATA / "maps64.bin", dtype=np.uint8, mode="r").reshape(-1, 1024)
    (PUBLIC / "data" / "wafers.bin").write_bytes(np.asarray(raw[idx]).tobytes())
    print("wafers", len(idx), "json", (ROOT / "src" / "data" / "wafers.json").stat().st_size, "bin", (PUBLIC / "data" / "wafers.bin").stat().st_size)


if __name__ == "__main__":
    main()
