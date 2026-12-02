import json from "../../model/report.json";

export type Bin = { lo: number; hi: number; rows: number; mean_p: number; observed: number };

export type Direction = {
  bss: number | null;
  ci90: [number | null, number | null];
  coverage: number | null;
  covered_rows: number;
  test_rows: number;
  reliability: Bin[];
  use_v1: boolean;
  verdict: string;
};

export type Report = {
  label: string;
  horizon: number;
  k: number;
  rows: number;
  from_ts: number;
  to_ts: number;
  model_hash: string;
  use_v1: boolean;
  directions: Record<"up" | "down", Direction>;
};

export const report = json as unknown as Report;
