from __future__ import annotations

import numpy as np
import pandas as pd

from common import FEATURES, GRID


def make(n: int = 864, signal: float = 0.0, base: float = 0.25, seed: int = 0) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    df = pd.DataFrame(rng.normal(size=(n, len(FEATURES))), columns=FEATURES)
    df.insert(0, "ts", 1_700_000_000 + GRID * np.arange(n))
    logit = np.log(base / (1 - base))
    for direction, sign in (("up", 1), ("down", -1)):
        z = logit + sign * signal * df.gap_bps
        df[f"y_{direction}"] = (rng.random(n) < 1 / (1 + np.exp(-z))).astype(int)
    return df
