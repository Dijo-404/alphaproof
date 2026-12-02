import { parseAbi } from "viem";
import { cfg, pub } from "./config.js";
import { meanTick } from "./features.js";
import type { Candle, TwapPoint } from "./types.js";

const CEX = "https://api-glb.hashkey.com/quote/v1/klines";
const GRID = 300;
const WINDOW = 600;
const POINTS = (360 * 60 + 2100) / GRID + WINDOW / GRID;
const poolAbi = parseAbi([
  "function observe(uint32[] secondsAgos) view returns (int56[] tickCumulatives, uint160[] secondsPerLiquidityCumulativeX128s)",
]);

export async function cexCandles(interval: "1m" | "5m", limit: number): Promise<Candle[]> {
  const url = `${CEX}?symbol=HSKUSDT&interval=${interval}&limit=${limit}`;
  const r = await fetch(url, { headers: { "User-Agent": "alphaproof/1.0" }, signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`klines ${r.status}`);
  const body = await r.json();
  const rows: unknown[][] = Array.isArray(body) ? body : body?.data ?? [];
  const candles = rows.map((k) => ({ openMs: Number(k[0]), close: Number(k[4]) }));
  if (!candles.length || candles.some((c) => !Number.isFinite(c.openMs) || !(c.close > 0))) {
    throw new Error("klines: bad rows");
  }
  return candles.sort((a, b) => a.openMs - b.openMs);
}

export async function poolTwapGrid(): Promise<TwapPoint[]> {
  const block = await pub.getBlock();
  const agos = Array.from({ length: POINTS }, (_, i) => (POINTS - 1 - i) * GRID);
  const [cum] = await pub.readContract({
    address: cfg.pool,
    abi: poolAbi,
    functionName: "observe",
    args: [agos],
    blockNumber: block.number,
  });
  const now = Number(block.timestamp);
  const step = WINDOW / GRID;
  const grid: TwapPoint[] = [];
  for (let i = step; i < cum.length; i++) {
    grid.push({ ts: now - agos[i], tick: meanTick(cum[i] - cum[i - step], WINDOW) });
  }
  return grid;
}
