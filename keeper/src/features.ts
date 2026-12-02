import type { Candle, Features, TwapPoint } from "./types.js";

export function meanTick(delta: bigint, window = 600): number {
  throw new Error("todo");
}

export function liveFeatures(candles: Candle[], grid: TwapPoint[], now: number): Features | null {
  throw new Error("todo");
}
