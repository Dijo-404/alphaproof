import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { keccak256, stringToBytes } from "viem";
import { describe, expect, it } from "vitest";
import { V0_HASH, V0_SPEC, loadModel } from "../src/model.js";
import { FEATURES } from "../src/types.js";
import type { Features } from "../src/types.js";

const feats = (gap: number): Features => ({
  gap_bps: gap,
  ret_5m: 0.001,
  ret_30m: -0.002,
  vol_30m: 0.004,
  pool_chg_30m: 3,
  mins_since_pool_move: 45,
  hour_sin: 0.5,
  hour_cos: -0.5,
});

describe("v0 BASELINE", () => {
  const m = loadModel("v0");

  it("hashes its spec string", () => {
    expect(m.hash).toBe(V0_HASH);
    expect(V0_HASH).toBe(keccak256(stringToBytes(V0_SPEC)));
  });

  it("abstains with reason 1 on a small gap", () => {
    expect(m.decide(feats(5))).toEqual([
      { kind: "abstain", dir: "up", reason: 1 },
      { kind: "abstain", dir: "down", reason: 1 },
    ]);
  });

  it("commits both directions", () => {
    expect(m.decide(feats(50))).toEqual([
      { kind: "commit", dir: "up", pBps: 2500 },
      { kind: "commit", dir: "down", pBps: 500 },
    ]);
    expect(m.decide(feats(-50))).toEqual([
      { kind: "commit", dir: "up", pBps: 500 },
      { kind: "commit", dir: "down", pBps: 2500 },
    ]);
    expect(m.decide(feats(500))).toEqual([
      { kind: "commit", dir: "up", pBps: 6000 },
      { kind: "commit", dir: "down", pBps: 500 },
    ]);
  });
});

describe("v1", () => {
  const side = (intercept: number, delta: number) => ({
    mean: [0, 0, 0, 0, 0, 0, 0, 0],
    scale: [10, 1, 1, 1, 1, 1, 1, 1],
    coef: [0.5, 0, 0, 0, 0, 0, 0, 0],
    intercept,
    base_rate: 0.2,
    delta,
  });
  const obj = { features: [...FEATURES], horizon: 1800, k: 10, up: side(-1, 0.05), down: side(-2, 1) };
  const dir = mkdtempSync(join(tmpdir(), "keeper-"));
  const raw = join(dir, "model_v1.json");
  const pretty = join(dir, "pretty.json");
  writeFileSync(raw, JSON.stringify(obj));
  writeFileSync(pretty, JSON.stringify(obj, null, 2));

  it("computes the logistic p and abstains inside the band", () => {
    const m = loadModel("v1", raw);
    expect(m.decide(feats(20))).toEqual([
      { kind: "commit", dir: "up", pBps: 5000 },
      { kind: "abstain", dir: "down", reason: 2 },
    ]);
    const p = 1 / (1 + Math.exp(-(-1 + (0.5 * 30) / 10)));
    expect(m.decide(feats(30))[0]).toEqual({ kind: "commit", dir: "up", pBps: Math.round(p * 10000) });
    expect(m.decide(feats(-8))[0]).toEqual({ kind: "abstain", dir: "up", reason: 2 });
  });

  it("hashes the raw bytes, not the parsed object", () => {
    const a = loadModel("v1", raw);
    const b = loadModel("v1", pretty);
    expect(a.hash).toBe(keccak256(stringToBytes(JSON.stringify(obj))));
    expect(b.hash).not.toBe(a.hash);
    expect(b.decide(feats(30))).toEqual(a.decide(feats(30)));
  });

  it("rejects a different feature order", () => {
    const bad = join(dir, "bad.json");
    writeFileSync(bad, JSON.stringify({ ...obj, features: [...FEATURES].reverse() }));
    expect(() => loadModel("v1", bad)).toThrow();
  });

  it("rejects a malformed side", () => {
    const cases = [
      { ...obj, up: { ...obj.up, coef: [0.5] } },
      { ...obj, down: { ...obj.down, scale: [0, 1, 1, 1, 1, 1, 1, 1] } },
      { ...obj, up: { ...obj.up, intercept: "1" } },
      { ...obj, down: undefined },
    ];
    cases.forEach((c, i) => {
      const bad = join(dir, `bad${i}.json`);
      writeFileSync(bad, JSON.stringify(c));
      expect(() => loadModel("v1", bad)).toThrow();
    });
  });
});
