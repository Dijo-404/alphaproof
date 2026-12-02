from __future__ import annotations

from pathlib import Path

import pandas as pd

from common import label

DATA = Path(__file__).parent / "data"
KS = [5, 10, 20, 30]
HORIZONS = [1800, 7200]


def table(grid: pd.DataFrame) -> pd.DataFrame:
    tick = dict(zip(grid.ts.astype(int), grid.twap_tick.astype(int)))
    rows = []
    for h in HORIZONS:
        pairs = [(b, tick[t + h]) for t, b in tick.items() if t + h in tick]
        n = len(pairs)
        for k in KS:
            up = sum(label(b, e, k, "up") for b, e in pairs)
            down = sum(label(b, e, k, "down") for b, e in pairs)
            rows.append(
                {
                    "horizon": h,
                    "k": k,
                    "n": n,
                    "up_rate": up / n if n else 0.0,
                    "down_rate": down / n if n else 0.0,
                    "up_events": up,
                    "down_events": down,
                }
            )
    return pd.DataFrame(rows)


def pick(t: pd.DataFrame) -> tuple[int, int, bool]:
    for h in HORIZONS:
        ok = t[
            (t.horizon == h)
            & t.up_rate.between(0.10, 0.35)
            & t.down_rate.between(0.10, 0.35)
            & (t.up_events >= 30)
            & (t.down_events >= 30)
        ]
        if len(ok):
            return h, int(ok.k.min()), False
    return 1800, 10, True


def run(src: Path = DATA / "pool_grid.csv", out: Path = DATA / "rates.csv") -> tuple[int, int, bool]:
    t = table(pd.read_csv(src))
    print("BACKTEST base rates")
    print(t.to_string(index=False))
    t.to_csv(out, index=False)
    h, k, fallback = pick(t)
    print(f"pick: horizon={h} k={k}" + (" fallback, no K meets the rule" if fallback else ""))
    return h, k, fallback


if __name__ == "__main__":
    run()
