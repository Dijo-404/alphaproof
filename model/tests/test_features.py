import numpy as np
import pandas as pd
import pytest

from common import FEATURES, GRID, SINCE_CAP_MIN, label
from features import build, cex_close_at

T0 = 1_700_000_100 - 1_700_000_100 % GRID


def make(n=200, seed=0, ticks=None):
    rng = np.random.default_rng(seed)
    ts = T0 + GRID * np.arange(n)
    if ticks is None:
        ticks = np.cumsum(rng.choice([0, 0, 0, 5, -5, 12, -12], size=n)) - 276300
    pool = pd.DataFrame({"ts": ts, "twap_tick": np.asarray(ticks, dtype=int)})
    open_ms = (T0 - 3600 + GRID * np.arange(n + 12)) * 1000
    close = 0.9 * np.exp(np.cumsum(rng.normal(0, 0.002, size=len(open_ms))))
    cex = pd.DataFrame({"open_ms": open_ms, "close": close})
    return cex, pool


def test_columns():
    cex, pool = make()
    df = build(cex, pool, 1800, 10)
    for c in ["ts", "base_tick", *FEATURES, "end_tick", "y_up", "y_down"]:
        assert c in df.columns
    assert df.ts.is_monotonic_increasing
    assert df.end_tick.isna().iloc[-1] and not df.end_tick.isna().iloc[0]


def test_cex_close_only_closed_candles():
    cex = pd.DataFrame({"open_ms": [0, 300_000, 600_000], "close": [1.0, 2.0, 3.0]})
    assert cex_close_at(cex, 299) is None
    assert cex_close_at(cex, 300) == 1.0
    assert cex_close_at(cex, 899) == 2.0
    assert cex_close_at(cex, 900) == 3.0


def test_no_lookahead():
    cex, pool = make(seed=1)
    base = build(cex, pool, 1800, 10).set_index("ts")
    cols = ["base_tick", *FEATURES]
    for t in pool.ts.iloc[[10, 60, 120, 190]]:
        cex2, pool2 = cex.copy(), pool.copy()
        cex2.loc[cex2.open_ms + 300_000 > t * 1000, "close"] *= 3.7
        pool2.loc[pool2.ts > t, "twap_tick"] += 999
        got = build(cex2, pool2, 1800, 10).set_index("ts")
        assert t in base.index and t in got.index
        pd.testing.assert_series_equal(base.loc[t, cols], got.loc[t, cols])


def test_label_matches_contract():
    k, horizon = 10, 1800
    steps = horizon // GRID
    for move, up, down in [(k, 0, 0), (-k, 0, 0), (k + 1, 1, 0), (-k - 1, 0, 1), (0, 0, 0)]:
        cex, pool = make(n=120, ticks=[100] * 100 + [100 + move] * 20)
        row = build(cex, pool, horizon, k).set_index("ts").loc[pool.ts[100 - steps]]
        assert (row.base_tick, row.end_tick, row.y_up, row.y_down) == (100, 100 + move, up, down)


def test_labels_use_common_label():
    cex, pool = make(seed=2)
    df = build(cex, pool, 3600, 5).dropna(subset=["end_tick"])
    assert len(df) > 50
    for r in df.itertuples():
        assert r.y_up == label(r.base_tick, int(r.end_tick), 5, "up")
        assert r.y_down == label(r.base_tick, int(r.end_tick), 5, "down")


def test_since_cap():
    cex, pool = make(n=160, ticks=[0] * 10 + [7] * 150)
    df = build(cex, pool, 1800, 10).set_index("ts")
    move_t = pool.ts[10]
    assert pool.ts[6] not in df.index
    assert df.loc[move_t, "mins_since_pool_move"] == 0
    assert df.loc[move_t + 355 * 60, "mins_since_pool_move"] == 355
    assert df.loc[move_t + 360 * 60, "mins_since_pool_move"] == 360
    assert df.loc[move_t + 600 * 60, "mins_since_pool_move"] == 360
    assert df.mins_since_pool_move.max() == 360


def test_since_unknown_rows_skipped():
    cex, pool = make(n=100, ticks=[0] * 100)
    df = build(cex, pool, 1800, 10)
    assert df.ts.min() == pool.ts[72]
    assert (df.mins_since_pool_move == SINCE_CAP_MIN).all()


def test_rejects_bad_horizon_and_gaps():
    cex, pool = make()
    with pytest.raises(ValueError):
        build(cex, pool, 1000, 10)
    with pytest.raises(ValueError):
        build(cex, pool.drop(index=[20, 21]), 1800, 10)
