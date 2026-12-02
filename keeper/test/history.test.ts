import { afterEach, describe, expect, it, vi } from "vitest";
import { liveFeatures } from "../src/features.js";
import type { Candle, TwapPoint } from "../src/types.js";

const NOW = 20416 * 86400 + 6 * 3600;
const POOL = "0x00000000000000000000000000000000000000aa";
const base = { ...process.env };

function inputs(points: number, moveAgoMin: number | null) {
  const candles: Candle[] = Array.from({ length: 20 }, (_, i) => ({
    openMs: (NOW - 300 * (20 - i)) * 1000,
    close: 1 + 0.01 * i + (i % 2) * 0.003,
  }));
  const grid: TwapPoint[] = Array.from({ length: points }, (_, i) => {
    const ts = NOW - 300 * (points - 1 - i);
    return { ts, tick: moveAgoMin !== null && ts >= NOW - moveAgoMin * 60 ? -276300 : -276310 };
  });
  return { candles, grid };
}

async function load(env: Record<string, string>) {
  process.env = { ...base, LOG_ADDRESS: "0x0000000000000000000000000000000000000001", DRY_RUN: "1", ...env };
  for (const k of ["CHAIN_ID", "POOL_ADDRESS", "MIN_HISTORY_MIN", "MODEL"]) if (!(k in env)) delete process.env[k];
  vi.resetModules();
  return import("../src/config.js");
}

afterEach(() => {
  process.env = { ...base };
});

describe("short history features", () => {
  it("leaves the default path unchanged", () => {
    const { candles, grid } = inputs(79, 20);
    const f = liveFeatures(candles, grid, NOW);
    expect(f).not.toBeNull();
    expect(liveFeatures(candles, grid, NOW, { minHistoryMin: 40 })).toEqual(f);
  });

  it("accepts a short grid only with opts", () => {
    const { candles, grid } = inputs(10, 20);
    expect(liveFeatures(candles, grid, NOW)).toBeNull();
    const f = liveFeatures(candles, grid, NOW, { minHistoryMin: 40 })!;
    expect(f.mins_since_pool_move).toBe(20);
    expect(f.pool_chg_30m).toBe(10);
  });

  it("rejects a grid below minHistoryMin or with no 30-minute point", () => {
    const { candles, grid } = inputs(9, 20);
    expect(liveFeatures(candles, grid, NOW, { minHistoryMin: 40 })).toBeNull();
    expect(liveFeatures(candles, grid.slice(-6), NOW, { minHistoryMin: 0 })).toBeNull();
  });

  it("caps mins_since_pool_move at the grid span", () => {
    const flat = inputs(13, null);
    expect(liveFeatures(flat.candles, flat.grid, NOW, { minHistoryMin: 40 })!.mins_since_pool_move).toBe(60);
    const full = inputs(79, null);
    expect(liveFeatures(full.candles, full.grid, NOW, { minHistoryMin: 40 })!.mins_since_pool_move).toBe(360);
  });
});

describe("MIN_HISTORY_MIN config", () => {
  it("is unset by default", async () => {
    const { cfg } = await load({ CHAIN_ID: "133", POOL_ADDRESS: POOL });
    expect(cfg.minHistoryMin).toBeUndefined();
  });

  it("reads the value on 133", async () => {
    const { cfg } = await load({ CHAIN_ID: "133", POOL_ADDRESS: POOL, MIN_HISTORY_MIN: "40" });
    expect(cfg.minHistoryMin).toBe(40);
  });

  it("refuses the flag on 177", async () => {
    await expect(load({ MIN_HISTORY_MIN: "40" })).rejects.toThrow(/TESTNET only/);
    await expect(load({ CHAIN_ID: "177", MIN_HISTORY_MIN: "60" })).rejects.toThrow(/TESTNET only/);
  });

  it("refuses the flag with MODEL v1", async () => {
    await expect(load({ CHAIN_ID: "133", POOL_ADDRESS: POOL, MIN_HISTORY_MIN: "40", MODEL: "v1" })).rejects.toThrow(/v0 only/);
  });

  it("refuses values below 40", async () => {
    await expect(load({ CHAIN_ID: "133", POOL_ADDRESS: POOL, MIN_HISTORY_MIN: "39" })).rejects.toThrow(/MIN_HISTORY_MIN/);
  });
});

describe("gridAgos", () => {
  it("keeps the full grid by default and trims to available history", async () => {
    await load({ CHAIN_ID: "133", POOL_ADDRESS: POOL });
    const { gridAgos } = await import("../src/data.js");
    const full = gridAgos();
    expect(full).toHaveLength(81);
    expect(full[0]).toBe(24_000);
    expect(full[80]).toBe(0);
    expect(gridAgos(100_000)).toEqual(full);
    const short = gridAgos(3_700);
    expect(short).toHaveLength(13);
    expect(short[0]).toBe(3_600);
    expect(short.at(-1)).toBe(0);
  });
});
