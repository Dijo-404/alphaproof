from __future__ import annotations

import math

import numpy as np

WINDOW = 600
GRID = 300
SINCE_CAP_MIN = 360.0
FEATURES = [
    "gap_bps",
    "ret_5m",
    "ret_30m",
    "vol_30m",
    "pool_chg_30m",
    "mins_since_pool_move",
    "hour_sin",
    "hour_cos",
]


def mean_tick(delta: int, window: int = WINDOW) -> int:
    q = int(delta / window)
    if delta < 0 and delta % window != 0:
        q -= 1
    return q


def tick_to_price(tick: float) -> float:
    return (1.0001 ** tick) * 1e12


def label(base_tick: int, end_tick: int, k: int, direction: str) -> int:
    move = end_tick - base_tick
    return int(move > k) if direction == "up" else int(-move > k)


def brier(p: np.ndarray, y: np.ndarray) -> float:
    return float(np.mean((p - y) ** 2))


def hour_features(ts: int) -> tuple[float, float]:
    h = (ts % 86400) / 3600.0
    return math.sin(2 * math.pi * h / 24), math.cos(2 * math.pi * h / 24)
