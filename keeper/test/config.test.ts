import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

process.env.LOG_ADDRESS = "0x0000000000000000000000000000000000000001";
process.env.DRY_RUN = "1";
const { checkModel } = await import("../src/config.js");

describe("checkModel", () => {
  const dir = mkdtempSync(join(tmpdir(), "keeper-cfg-"));
  const path = join(dir, "model_v1.json");
  writeFileSync(path, JSON.stringify({ horizon: 1800, k: 10 }));

  it("accepts a v1 model that matches env", () => {
    expect(() => checkModel("v1", 1800, 10, path)).not.toThrow();
  });

  it("refuses a v1 model whose horizon or k differs", () => {
    expect(() => checkModel("v1", 7200, 10, path)).toThrow(/horizon 1800 k 10 but env has HORIZON 7200 K_TICKS 10/);
    expect(() => checkModel("v1", 1800, 20, path)).toThrow(/K_TICKS 20/);
  });

  it("refuses a v1 model with a string horizon or a null body", () => {
    const bad = join(dir, "bad.json");
    writeFileSync(bad, JSON.stringify({ horizon: "1800", k: 10 }));
    expect(() => checkModel("v1", 1800, 10, bad)).toThrow(/horizon "1800" k 10/);
    writeFileSync(bad, "null");
    expect(() => checkModel("v1", 1800, 10, bad)).toThrow(/horizon undefined k undefined/);
  });

  it("skips the check for v0", () => {
    expect(() => checkModel("v0", 7200, 20, join(dir, "missing.json"))).not.toThrow();
  });
});
