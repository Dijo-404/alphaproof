import { describe, expect, it } from "vitest";
import { liveFeatures, meanTick } from "../src/features.js";
import type { Candle, TwapPoint } from "../src/types.js";

const NOW = 20416 * 86400 + 6 * 3600;

function inputs(moveAgoMin: number | null) {
  const candles: Candle[] = Array.from({ length: 20 }, (_, i) => ({
    openMs: (NOW - 300 * (20 - i)) * 1000,
    close: 1 + 0.01 * i + (i % 2) * 0.003,
  }));
  candles.push({ openMs: NOW * 1000, close: 99 });
  const grid: TwapPoint[] = Array.from({ length: 79 }, (_, i) => {
    const ts = NOW - 300 * (78 - i);
    return { ts, tick: moveAgoMin !== null && ts >= NOW - moveAgoMin * 60 ? -276300 : -276310 };
  });
  return { candles, grid };
}

describe("meanTick", () => {
  it("floors like Twap.meanTick", () => {
    expect(meanTick(-601n)).toBe(-2);
    expect(meanTick(-600n)).toBe(-1);
    expect(meanTick(599n)).toBe(0);
    expect(meanTick(1200n)).toBe(2);
  });
});

describe("liveFeatures", () => {
  it("uses closed candles only and matches hand values", () => {
    const { candles, grid } = inputs(20);
    const f = liveFeatures(candles, grid, NOW)!;
    const close = (k: number) => candles[19 - k].close;
    expect(f.ret_5m).toBeCloseTo(Math.log(close(0) / close(1)), 12);
    expect(f.ret_30m).toBeCloseTo(Math.log(close(0) / close(6)), 12);
    const p = 1.0001 ** -276300 * 1e12;
    expect(f.gap_bps).toBeCloseTo(((close(0) - p) / p) * 1e4, 9);
    expect(f.pool_chg_30m).toBe(10);
    expect(f.mins_since_pool_move).toBe(20);
    expect(f.hour_sin).toBeCloseTo(1, 12);
    expect(f.hour_cos).toBeCloseTo(0, 12);
    const r = [6, 5, 4, 3, 2, 1, 0].map((k) => Math.log(close(k)));
    const d = r.slice(1).map((x, i) => x - r[i]);
    const m = d.reduce((a, b) => a + b) / 6;
    expect(f.vol_30m).toBeCloseTo(Math.sqrt(d.reduce((a, x) => a + (x - m) ** 2, 0) / 5), 12);
  });

  it("caps mins_since_pool_move at 360", () => {
    const flat = inputs(null);
    expect(liveFeatures(flat.candles, flat.grid, NOW)!.mins_since_pool_move).toBe(360);
    const old = inputs(370);
    expect(liveFeatures(old.candles, old.grid, NOW)!.mins_since_pool_move).toBe(360);
  });

  it("returns null on short inputs", () => {
    const { candles, grid } = inputs(20);
    expect(liveFeatures(candles.slice(-6), grid, NOW)).toBeNull();
    expect(liveFeatures(candles, grid.slice(-6), NOW)).toBeNull();
    expect(liveFeatures(candles, grid.slice(-70), NOW)).toBeNull();
  });

  it("returns null on stale or misaligned inputs", () => {
    const { candles, grid } = inputs(20);
    expect(liveFeatures(candles.slice(0, -2), grid, NOW)).toBeNull();
    expect(liveFeatures([{ openMs: (NOW - 30000) * 1000, close: 1 }], grid, NOW)).toBeNull();
    expect(liveFeatures(candles, grid, NOW + 300)).toBeNull();
    const gappy = grid.map((g, i) => (i === 40 ? { ...g, ts: g.ts + 60 } : g));
    expect(liveFeatures(candles, gappy, NOW)).toBeNull();
    const zero = candles.map((c, i) => (i === 18 ? { ...c, close: 0 } : c));
    expect(liveFeatures(zero, grid, NOW)).toBeNull();
  });
});
