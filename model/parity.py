from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

from common import FEATURES, GRID
from features import build

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "fixtures" / "features.json"
POINTS = 79
CANDLES = 20
NOWS = [20416 * 86400 + 6 * 3600, 20417 * 86400 + 13 * 3600 + 25 * 60, 20418 * 86400 + 22 * 3600 + 50 * 60]


def ticks(kind: str, rng: np.random.Generator) -> list[int]:
    if kind == "walk":
        return (np.cumsum(rng.choice([0, 0, 0, 4, -4, 11, -11], size=POINTS)) - 301534).tolist()
    if kind == "flat":
        return [-301534] * POINTS
    return [-301534] * 4 + [-301521] * (POINTS - 4)


def case(now: int, kind: str, seed: int) -> dict:
    rng = np.random.default_rng(seed)
    grid = [{"ts": now - GRID * (POINTS - 1 - i), "tick": int(t)} for i, t in enumerate(ticks(kind, rng))]
    closes = 0.0804 * np.exp(np.cumsum(rng.normal(0, 0.003, size=CANDLES)))
    candles = [{"openMs": (now - GRID * (CANDLES - i)) * 1000, "close": float(c)} for i, c in enumerate(closes)]
    candles.append({"openMs": now * 1000, "close": 99.0})
    cex = pd.DataFrame({"open_ms": [c["openMs"] for c in candles], "close": [c["close"] for c in candles]})
    pool = pd.DataFrame({"ts": [g["ts"] for g in grid], "twap_tick": [g["tick"] for g in grid]})
    row = build(cex, pool, 1800, 10).set_index("ts").loc[now]
    return {"now": now, "kind": kind, "candles": candles, "grid": grid,
            "features": {f: float(row[f]) for f in FEATURES}}


def main() -> None:
    cases = [case(now, kind, seed) for seed, (now, kind) in enumerate(zip(NOWS, ["walk", "flat", "step"]))]
    data = {"label": "SYNTHETIC", "note": "SYNTHETIC inputs for Python/TypeScript feature parity, not market data",
            "features": FEATURES, "cases": cases}
    text = json.dumps(data, indent=1) + "\n"
    if "--check" in sys.argv:
        if not OUT.exists() or OUT.read_text() != text:
            sys.exit(f"{OUT} is stale: run python parity.py")
        print(f"{OUT} is up to date")
        return
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(text)
    print(f"wrote {OUT} ({len(cases)} SYNTHETIC cases)")


if __name__ == "__main__":
    main()
