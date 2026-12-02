from __future__ import annotations

import argparse
import os
import time
from pathlib import Path

import pandas as pd
import requests
from eth_abi import decode, encode

from common import GRID, WINDOW, mean_tick

RPC = os.environ.get("HSK_MAINNET_RPC", "https://mainnet.hsk.xyz")
POOL = os.environ.get("POOL_ADDRESS", "0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC")
CEX = "https://api-glb.hashkey.com/quote/v1/klines"
UA = {"User-Agent": "alphaproof/1.0", "content-type": "application/json"}  # RPC 403s Python's default UA
OBSERVE = bytes.fromhex("883bdbfd")  # observe(uint32[])
DATA = Path(__file__).parent / "data"


def rpc(method: str, params: list):
    r = requests.post(RPC, json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params}, headers=UA, timeout=30)
    r.raise_for_status()
    j = r.json()
    if "error" in j:
        raise RuntimeError(j["error"])
    return j["result"]


def observe(seconds_agos: list[int], block: str = "latest") -> list[int]:
    data = "0x" + (OBSERVE + encode(["uint32[]"], [seconds_agos])).hex()
    res = rpc("eth_call", [{"to": POOL, "data": data}, block])
    cums, _ = decode(["int56[]", "uint160[]"], bytes.fromhex(res[2:]))
    return list(cums)


def fetch_pool_grid(days: float) -> pd.DataFrame:
    head = rpc("eth_getBlockByNumber", ["latest", False])
    block_no, now = head["number"], int(head["timestamp"], 16)
    n = int(days * 86400 // GRID)
    agos = [i * GRID for i in range(n + WINDOW // GRID, -1, -1)]
    cums: list[int] = []
    for i in range(0, len(agos), 100):  # chunk to keep eth_call small
        cums += observe(agos[i : i + 100], block_no)
    df = pd.DataFrame({"ts": [now - a for a in agos], "cum": cums})
    step = WINDOW // GRID
    df["twap_tick"] = [
        mean_tick(df.cum[i] - df.cum[i - step]) if i >= step else None for i in range(len(df))
    ]
    return df.dropna().astype({"twap_tick": int}).reset_index(drop=True)


def fetch_cex(days: float, symbol: str = "HSKUSDT") -> pd.DataFrame:
    # Docs disagree on max limit (100 vs 1000); ask for 1000 and page with endTime.
    want_from = int((time.time() - days * 86400 - 3600) * 1000)
    rows, end = [], None
    for _ in range(60):
        q = {"symbol": symbol, "interval": "5m", "limit": 1000}
        if end:
            q["endTime"] = end
        r = requests.get(CEX, params=q, headers=UA, timeout=30)
        r.raise_for_status()
        batch = r.json()
        if isinstance(batch, dict):  # some APIs wrap the rows in {"data": [...]}
            batch = batch.get("data", [])
        if not batch:
            break
        rows += [(int(k[0]), float(k[4])) for k in batch]
        oldest = min(int(k[0]) for k in batch)
        if oldest <= want_from or (end and oldest >= end):
            break
        end = oldest - 1
    df = pd.DataFrame(rows, columns=["open_ms", "close"]).drop_duplicates("open_ms").sort_values("open_ms")
    return df[df.open_ms >= want_from].reset_index(drop=True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=float, default=3.0)  # observe reverts OLD past ~3 days
    a = ap.parse_args()
    DATA.mkdir(exist_ok=True)
    cex = fetch_cex(a.days)
    cex.to_csv(DATA / "cex_5m.csv", index=False)
    pool = fetch_pool_grid(a.days)
    pool.to_csv(DATA / "pool_grid.csv", index=False)
    print(f"cex candles: {len(cex)}")
    print(f"pool grid points: {len(pool)}  distinct twap ticks: {pool.twap_tick.nunique()}")
