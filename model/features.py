from __future__ import annotations

import numpy as np
import pandas as pd

from common import FEATURES, GRID, SINCE_CAP_MIN, hour_features, label, tick_to_price


def cex_close_at(cex: pd.DataFrame, ts: int) -> float | None:
    closed = cex[cex.open_ms + 300_000 <= ts * 1000]
    return None if closed.empty else float(closed.close.iloc[-1])


def build(cex: pd.DataFrame, pool: pd.DataFrame, horizon: int, k: int) -> pd.DataFrame:
    pool = pool.sort_values("ts").reset_index(drop=True)
    cex = cex.sort_values("open_ms").reset_index(drop=True)
    tick_at = dict(zip(pool.ts, pool.twap_tick))
    h_steps, s30 = horizon // GRID, 1800 // GRID

    last_move, since = None, []
    for i, t in enumerate(pool.ts):
        if i > 0 and pool.twap_tick[i] != pool.twap_tick[i - 1]:
            last_move = t
        since.append(SINCE_CAP_MIN if last_move is None else min((t - last_move) / 60, SINCE_CAP_MIN))

    rows = []
    for i, t in enumerate(pool.ts):
        if i < s30:
            continue
        past = [cex_close_at(cex, t - 300 * j) for j in range(7)]
        if None in past:
            continue
        c0, c5, c30 = past[0], past[1], past[6]
        rets = np.diff(np.log(past[::-1]))
        tick = int(pool.twap_tick[i])
        p_pool = tick_to_price(tick)
        hs, hc = hour_features(int(t))
        row = {
            "ts": int(t),
            "base_tick": tick,
            "gap_bps": (c0 - p_pool) / p_pool * 1e4,
            "ret_5m": float(np.log(c0 / c5)),
            "ret_30m": float(np.log(c0 / c30)),
            "vol_30m": float(np.std(rets, ddof=1)),
            "pool_chg_30m": tick - int(pool.twap_tick[i - s30]),
            "mins_since_pool_move": float(since[i]),
            "hour_sin": hs,
            "hour_cos": hc,
        }
        end_t = t + h_steps * GRID
        if end_t in tick_at:
            row["end_tick"] = int(tick_at[end_t])
            row["y_up"] = label(tick, row["end_tick"], k, "up")
            row["y_down"] = label(tick, row["end_tick"], k, "down")
        rows.append(row)
    df = pd.DataFrame(rows) if rows else pd.DataFrame(columns=["ts", "base_tick", *FEATURES])
    assert all(f in df.columns for f in FEATURES)
    return df
