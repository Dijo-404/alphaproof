import type { Candle, Features, TwapPoint } from "./types.js";

const GRID = 300;
const SINCE_CAP_MIN = 360;

export function meanTick(delta: bigint, window = 600): number {
  const w = BigInt(window);
  let q = delta / w;
  if (delta < 0n && delta % w !== 0n) q -= 1n;
  return Number(q);
}

function closeAt(candles: Candle[], ts: number): number | null {
  for (let i = candles.length - 1; i >= 0; i--) {
    if (candles[i].openMs + 300_000 <= ts * 1000) return candles[i].openMs + 600_000 > ts * 1000 ? candles[i].close : null;
  }
  return null;
}

export function liveFeatures(
  candles: Candle[],
  grid: TwapPoint[],
  now: number,
  opts?: { minHistoryMin: number },
): Features | null {
  const s30 = 1800 / GRID;
  const n = grid.length;
  const need = (opts ? opts.minHistoryMin : SINCE_CAP_MIN) * 60 + GRID;
  if (n <= s30 || grid[n - 1].ts !== now || grid[n - 1].ts - grid[0].ts < need) return null;
  const cap = opts ? Math.min(SINCE_CAP_MIN, (grid[n - 1].ts - grid[0].ts) / 60) : SINCE_CAP_MIN;
  if (grid.some((g, i) => i > 0 && g.ts - grid[i - 1].ts !== GRID)) return null;
  const past = Array.from({ length: 7 }, (_, j) => closeAt(candles, now - GRID * j));
  if (past.some((c) => c === null)) return null;
  const closes = past as number[];
  const c0 = closes[0];
  const logs = closes.slice().reverse().map(Math.log);
  const rets = logs.slice(1).map((l, i) => l - logs[i]);
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const vol = Math.sqrt(rets.reduce((a, r) => a + (r - mean) ** 2, 0) / (rets.length - 1));
  let lastMove: number | null = null;
  for (let i = 1; i < n; i++) if (grid[i].tick !== grid[i - 1].tick) lastMove = grid[i].ts;
  const t = grid[n - 1].ts;
  const tick = grid[n - 1].tick;
  const pPool = 1.0001 ** tick * 1e12;
  const h = (now % 86400) / 3600;
  const f: Features = {
    gap_bps: ((c0 - pPool) / pPool) * 1e4,
    ret_5m: Math.log(c0 / closes[1]),
    ret_30m: Math.log(c0 / closes[6]),
    vol_30m: vol,
    pool_chg_30m: tick - grid[n - 1 - s30].tick,
    mins_since_pool_move: lastMove === null ? cap : Math.min((t - lastMove) / 60, cap),
    hour_sin: Math.sin((2 * Math.PI * h) / 24),
    hour_cos: Math.cos((2 * Math.PI * h) / 24),
  };
  return Object.values(f).every(Number.isFinite) ? f : null;
}
