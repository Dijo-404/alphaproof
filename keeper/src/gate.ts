import { readFileSync } from "node:fs";
import { keccak256, type Hex } from "viem";
import { DIR } from "./hash.js";
import type { Dir } from "./types.js";

const SKEW_MS = 60_000;

export type Gate = { regime: string; riskEvent: boolean; hash: Hex };

function tsMs(ts: unknown): number {
  if (typeof ts === "number") return ts < 1e12 ? ts * 1000 : ts;
  return typeof ts === "string" ? Date.parse(ts) : NaN;
}

export function readGate(path: string | undefined, everyMin: number, now = Date.now()): Gate | null | undefined {
  if (!path) return undefined;
  try {
    const bytes = readFileSync(path);
    const j = JSON.parse(bytes.toString("utf8"));
    const age = now - tsMs(j?.ts);
    if (typeof j.risk_event !== "boolean" || !(age >= -SKEW_MS && age <= 2 * everyMin * 60_000)) return null;
    return { regime: typeof j.regime === "string" ? j.regime : "none", riskEvent: j.risk_event, hash: keccak256(bytes) };
  } catch {
    return null;
  }
}

export function gateAbstains(g: Gate | null | undefined): { dir: Dir; reason: 4; featuresHash: Hex }[] {
  if (!g?.riskEvent) return [];
  return (Object.keys(DIR) as Dir[]).map((dir) => ({ dir, reason: 4, featuresHash: g.hash }));
}
