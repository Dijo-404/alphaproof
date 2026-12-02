import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { liveFeatures } from "../src/features.js";
import { loadModel, pV1 } from "../src/model.js";
import { FEATURES } from "../src/types.js";
import type { Candle, Features, TwapPoint } from "../src/types.js";

const MODEL = new URL("../../model/", import.meta.url);
const read = (p: string) => JSON.parse(readFileSync(new URL(p, MODEL), "utf8"));
const fixture = read("fixtures/features.json") as {
  label: string;
  features: string[];
  cases: { now: number; candles: Candle[]; grid: TwapPoint[]; features: Features }[];
};
const v1 = existsSync(new URL("model_v1.json", MODEL)) && existsSync(new URL("fixtures/parity.json", MODEL));

describe("features parity with model/features.py", () => {
  it("uses the SYNTHETIC fixture and the same feature order", () => {
    expect(fixture.label).toBe("SYNTHETIC");
    expect(fixture.features).toEqual([...FEATURES]);
    expect(fixture.cases).toHaveLength(3);
  });

  it.each(fixture.cases.map((c) => [c.now, c] as const))("matches every feature at %i", (_, c) => {
    const f = liveFeatures(c.candles, c.grid, c.now);
    expect(f).not.toBeNull();
    for (const k of FEATURES) expect(Math.abs(f![k] - c.features[k])).toBeLessThan(1e-9);
  });
});

describe.skipIf(!v1)("v1 parity with model/train.py export", () => {
  it("hashes model_v1.json like Python and matches p", () => {
    const parity = read("fixtures/parity.json") as {
      model_hash: string;
      rows: { features: Features; p_up: number; p_down: number }[];
    };
    const raw = read("model_v1.json");
    expect(loadModel("v1").hash).toBe(parity.model_hash);
    expect(parity.rows.length).toBeGreaterThan(0);
    for (const r of parity.rows) {
      expect(Math.abs(pV1(raw.up, r.features) - r.p_up)).toBeLessThan(1e-9);
      expect(Math.abs(pV1(raw.down, r.features) - r.p_down)).toBeLessThan(1e-9);
    }
  });
});
