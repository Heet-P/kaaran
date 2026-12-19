"""Merge the training reports into src/data/metrics.json for the benchmark page.

    python ml/metrics.py
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "ml" / "out"


def load(name):
    p = OUT / name
    return json.loads(p.read_text()) if p.exists() else None


doc = {"wafer": load("wafer_report.json"), "sensors": load("sensors_report.json"), "cmp": load("cmp_report.json")}
(ROOT / "src" / "data" / "metrics.json").write_text(json.dumps(doc, indent=1))
print({k: v is not None for k, v in doc.items()})
