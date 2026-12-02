import { readFileSync } from "node:fs";
import { keccak256, stringToBytes } from "viem";
import { FEATURES } from "./types.js";
import type { Decision, Dir, Features, Model } from "./types.js";

export const V0_SPEC =
  "v0 BASELINE: if |gap_bps| < 10 abstain UP and DOWN with reason 1; else commit both with " +
  "p_up = clamp(0.05 + 0.4 * max(gap_bps, 0) / 100, 0.02, 0.6) and " +
  "p_down = clamp(0.05 + 0.4 * max(-gap_bps, 0) / 100, 0.02, 0.6); pBps = round(p * 10000)";
export const V0_HASH = keccak256(stringToBytes(V0_SPEC));

type Side = { mean: number[]; scale: number[]; coef: number[]; intercept: number; base_rate: number; delta: number };
type V1 = { features: string[]; horizon: number; k: number; up: Side; down: Side };

const DIRS: Dir[] = ["up", "down"];
const pBps = (p: number) => Math.round(p * 10000);
const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);

function v0(f: Features): Decision[] {
  const g = f.gap_bps;
  if (Math.abs(g) < 10) return DIRS.map((dir) => ({ kind: "abstain", dir, reason: 1 }));
  return DIRS.map((dir) => {
    const s = dir === "up" ? g : -g;
    return { kind: "commit", dir, pBps: pBps(clamp(0.05 + (0.4 * Math.max(s, 0)) / 100, 0.02, 0.6)) };
  });
}

export function pV1(side: Side, f: Features): number {
  let z = side.intercept;
  FEATURES.forEach((k, i) => (z += (side.coef[i] * (f[k] - side.mean[i])) / side.scale[i]));
  return 1 / (1 + Math.exp(-z));
}

function validSide(s: Side | undefined): boolean {
  if (!s) return false;
  const arrays = [s.mean, s.scale, s.coef];
  const nums = [s.intercept, s.base_rate, s.delta, ...arrays.flat()];
  return arrays.every((a) => Array.isArray(a) && a.length === FEATURES.length) &&
    nums.every((x) => typeof x === "number" && Number.isFinite(x)) &&
    s.scale.every((x) => x !== 0);
}

export function loadModel(name: "v0" | "v1", path?: string): Model {
  if (name === "v0") return { name, hash: V0_HASH, decide: v0 };
  const bytes = readFileSync(path ?? new URL("../../model/model_v1.json", import.meta.url));
  const m = JSON.parse(bytes.toString("utf8")) as V1;
  if (m.features?.join() !== FEATURES.join()) throw new Error("model_v1.json feature order differs from FEATURES");
  for (const dir of DIRS) if (!validSide(m[dir])) throw new Error(`model_v1.json: bad ${dir} side`);
  return {
    name,
    hash: keccak256(bytes),
    decide: (f) =>
      DIRS.map((dir) => {
        const p = pV1(m[dir], f);
        return Math.abs(p - m[dir].base_rate) < m[dir].delta
          ? { kind: "abstain", dir, reason: 2 }
          : { kind: "commit", dir, pBps: pBps(p) };
      }),
  };
}
