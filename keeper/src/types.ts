export const FEATURES = [
  "gap_bps",
  "ret_5m",
  "ret_30m",
  "vol_30m",
  "pool_chg_30m",
  "mins_since_pool_move",
  "hour_sin",
  "hour_cos",
] as const;

export type Feature = (typeof FEATURES)[number];
export type Features = Record<Feature, number>;
export type Candle = { openMs: number; close: number };
export type TwapPoint = { ts: number; tick: number };
export type Dir = "up" | "down";
export type AbstainReason = 1 | 2 | 3;
export type Decision =
  | { kind: "commit"; dir: Dir; pBps: number }
  | { kind: "abstain"; dir: Dir; reason: AbstainReason };
export type Model = { name: "v0" | "v1"; hash: `0x${string}`; decide(f: Features): Decision[] };
