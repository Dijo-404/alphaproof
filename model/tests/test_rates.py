import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from rates import pick, table


def grid(step_std: float, n: int = 2000, seed: int = 0) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    ticks = np.cumsum(np.round(rng.normal(0, step_std, n))).astype(int)
    return pd.DataFrame({"ts": 1_700_000_000 + 300 * np.arange(n), "cum": 0, "twap_tick": ticks})


def test_table_counts_match_labels():
    g = pd.DataFrame({"ts": [0, 1800, 3600, 7200], "cum": 0, "twap_tick": [0, 11, 0, -40]})
    t = table(g).set_index(["horizon", "k"])
    assert len(t) == 8
    r = t.loc[(1800, 10)]
    assert (r.n, r.up_events, r.down_events) == (2, 1, 1)
    assert r.up_rate == 0.5 and r.down_rate == 0.5
    r = t.loc[(7200, 30)]
    assert (r.n, r.up_events, r.down_events) == (1, 0, 1)


def test_pick_smallest_k_at_short_horizon():
    assert pick(table(grid(4.0))) == (1800, 5, False)


def test_pick_skips_k_with_rates_too_high():
    t = table(grid(4.0))
    t.loc[(t.horizon == 1800) & (t.k == 5), "up_rate"] = 0.5
    assert pick(t) == (1800, 10, False)


def test_pick_falls_to_long_horizon():
    t = table(grid(1.0))
    assert pick(t) == (7200, 5, False)


def test_pick_fallback_when_flat():
    assert pick(table(grid(0.0))) == (1800, 10, True)


def test_pick_needs_30_events():
    t = table(grid(4.0, n=60))
    assert pick(t) == (1800, 10, True)
