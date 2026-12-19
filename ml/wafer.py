"""WM-811K wafer-map classifier: data loading, training, evaluation, ONNX export.

Data: 811,457 wafer maps resized to 64x64, packed 2 bits per die (LSB first;
0 = off-wafer, 1 = pass, 2 = fail), plus meta.npz with labels (gt, -1 =
unlabeled) and split (1 = labelled training pool, 2 = held-out test; 0 = "None" wafers set aside).

    python ml/wafer.py train      # trains, prints held-out metrics, writes ml/out/
    python ml/wafer.py export     # ONNX + demo wafers into public/
"""

import json
import os
import sys
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

DATA = Path(os.environ.get("WM811K_DIR", r"C:/Users/heet1/Desktop/College/IBM_DDG/src/models/vision/data/screen"))
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "ml" / "out"
PUBLIC = ROOT / "public"
CLASSES = ["Center", "Donut", "Edge-Loc", "Edge-Ring", "Local", "Random", "Scratch", "Near-full", "None"]


def load_maps(idx: np.ndarray) -> np.ndarray:
    """Unpack wafers -> uint8 array (n, 64, 64) with values 0/1/2."""
    raw = np.memmap(DATA / "maps64.bin", dtype=np.uint8, mode="r").reshape(-1, 1024)
    b = np.asarray(raw[idx])
    px = np.stack([(b >> s) & 3 for s in (0, 2, 4, 6)], axis=2)
    return px.reshape(len(idx), 64, 64)


def to_input(maps: torch.Tensor) -> torch.Tensor:
    """uint8 (n, 64, 64) -> float (n, 2, 64, 64): wafer area, failing dies."""
    return torch.stack([(maps > 0), (maps == 2)], dim=1).float()


class Block(nn.Module):
    def __init__(self, cin, cout, stride):
        super().__init__()
        self.c1 = nn.Conv2d(cin, cout, 3, stride, 1, bias=False)
        self.b1 = nn.BatchNorm2d(cout)
        self.c2 = nn.Conv2d(cout, cout, 3, 1, 1, bias=False)
        self.b2 = nn.BatchNorm2d(cout)
        self.skip = None if (cin == cout and stride == 1) else nn.Sequential(nn.Conv2d(cin, cout, 1, stride, bias=False), nn.BatchNorm2d(cout))

    def forward(self, x):
        y = F.relu(self.b1(self.c1(x)))
        y = self.b2(self.c2(y))
        return F.relu(y + (x if self.skip is None else self.skip(x)))


class WaferNet(nn.Module):
    def __init__(self, n=len(CLASSES)):
        super().__init__()
        self.stem = nn.Sequential(nn.Conv2d(2, 24, 3, 1, 1, bias=False), nn.BatchNorm2d(24), nn.ReLU())
        self.body = nn.Sequential(Block(24, 32, 2), Block(32, 48, 2), Block(48, 64, 2), Block(64, 96, 2))
        self.head = nn.Linear(96, n)

    def forward(self, x):
        x = self.body(self.stem(x))
        return self.head(x.mean(dim=(2, 3)))


def dihedral(x: torch.Tensor, k: int) -> torch.Tensor:
    if k >= 4:
        x = x.flip(-1)
    return torch.rot90(x, k % 4, dims=(-2, -1))


def macro_f1(y, p, n=len(CLASSES)):
    cm = np.zeros((n, n), dtype=np.int64)
    np.add.at(cm, (y, p), 1)
    tp = np.diag(cm).astype(float)
    prec = tp / np.maximum(cm.sum(0), 1)
    rec = tp / np.maximum(cm.sum(1), 1)
    f1 = 2 * prec * rec / np.maximum(prec + rec, 1e-9)
    return f1.mean(), f1, cm


@torch.no_grad()
def predict(model, x: np.ndarray, dev, tta=True, bs=1024) -> np.ndarray:
    model.eval()
    out = []
    for i in range(0, len(x), bs):
        xb = to_input(torch.from_numpy(x[i : i + bs]).to(dev))
        views = range(8) if tta else [0]
        pr = sum(F.softmax(model(dihedral(xb, k)), 1) for k in views) / len(views)
        out.append(pr.cpu().numpy())
    return np.concatenate(out)


def train(epochs=int(os.environ.get("EPOCHS", 12)), seed=7):
    torch.manual_seed(seed)
    np.random.seed(seed)
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    meta = np.load(DATA / "meta.npz")
    gt, split = meta["gt"], meta["split"]
    # In this file split 1 is the labelled training pool (all 9 classes), split 2 the held-out test set;
    # split 0 holds only "None" wafers set aside, so it is not used. Validation: stratified 10% of split 1.
    pool1 = np.where((split == 1) & (gt >= 0))[0]
    rng = np.random.default_rng(seed)
    va = np.concatenate([rng.choice(g, max(1, len(g) // 10), replace=False) for g in (pool1[gt[pool1] == c] for c in range(len(CLASSES)))])
    tr = np.setdiff1d(pool1, va)
    te = np.where((split == 2) & (gt >= 0))[0]
    print(f"device {dev} · train {len(tr)} · val {len(va)} · test {len(te)}", flush=True)

    t = time.time()
    xtr, ytr = load_maps(tr), gt[tr].astype(np.int64)
    xva, yva = load_maps(va), gt[va].astype(np.int64)
    print(f"loaded in {time.time() - t:.0f}s", flush=True)

    # Balanced-ish sampling: weight ∝ 1/sqrt(class count), so rare patterns are seen often
    # without drowning the "None" majority the model must still recognise.
    counts = np.bincount(ytr, minlength=len(CLASSES))
    w = (1 / np.sqrt(counts))[ytr]
    sampler = torch.utils.data.WeightedRandomSampler(torch.from_numpy(w), num_samples=len(tr), replacement=True)
    ds = torch.utils.data.TensorDataset(torch.from_numpy(xtr), torch.from_numpy(ytr))
    dl = torch.utils.data.DataLoader(ds, batch_size=256, sampler=sampler, drop_last=True)

    model = WaferNet().to(dev)
    print("params", sum(p.numel() for p in model.parameters()), flush=True)
    opt = torch.optim.AdamW(model.parameters(), lr=3e-3, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=3e-3, total_steps=epochs * len(dl))
    best, best_state = -1.0, None
    for ep in range(epochs):
        model.train()
        t = time.time()
        for xb, yb in dl:
            xb, yb = to_input(xb.to(dev)), yb.to(dev)
            xb = dihedral(xb, int(np.random.randint(8)))
            loss = F.cross_entropy(model(xb), yb, label_smoothing=0.05)
            opt.zero_grad()
            loss.backward()
            opt.step()
            sched.step()
        f1, _, _ = macro_f1(yva, predict(model, xva, dev, tta=False).argmax(1))
        print(f"epoch {ep + 1}/{epochs} loss {loss.item():.3f} val macro-F1 {f1:.4f} ({time.time() - t:.0f}s)", flush=True)
        if f1 > best:
            best, best_state = f1, {k: v.detach().clone() for k, v in model.state_dict().items()}

    model.load_state_dict(best_state)
    OUT.mkdir(parents=True, exist_ok=True)
    torch.save(best_state, OUT / "wafer.pt")

    xte, yte = load_maps(te), gt[te].astype(np.int64)
    pr = predict(model, xte, dev, tta=True)
    f1, per, cm = macro_f1(yte, pr.argmax(1))
    acc = float((pr.argmax(1) == yte).mean())
    report = {
        "split": "WM-811K held-out test",
        "n": int(len(te)),
        "macro_f1": round(float(f1), 4),
        "accuracy": round(acc, 4),
        "per_class_f1": {c: round(float(v), 4) for c, v in zip(CLASSES, per)},
        "confusion": cm.tolist(),
        "classes": CLASSES,
        "params": int(sum(p.numel() for p in model.parameters())),
        "tta": "8 rotations and flips",
    }
    (OUT / "wafer_report.json").write_text(json.dumps(report, indent=1))
    print(json.dumps({k: report[k] for k in ("macro_f1", "accuracy", "per_class_f1")}, indent=1))


def export():
    model = WaferNet()
    model.load_state_dict(torch.load(OUT / "wafer.pt", map_location="cpu"))
    model.eval()
    (PUBLIC / "models").mkdir(parents=True, exist_ok=True)
    torch.onnx.export(
        model, torch.zeros(1, 2, 64, 64), PUBLIC / "models" / "wafer.onnx",
        input_names=["wafer"], output_names=["logits"], dynamic_axes={"wafer": {0: "n"}, "logits": {0: "n"}}, opset_version=17, dynamo=False,
    )
    print("onnx", (PUBLIC / "models" / "wafer.onnx").stat().st_size, "bytes")


if __name__ == "__main__":
    {"train": train, "export": export}[sys.argv[1] if len(sys.argv) > 1 else "train"]()
