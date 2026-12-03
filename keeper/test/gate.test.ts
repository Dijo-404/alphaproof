import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { gateAbstains, readGate } from "../src/gate.js";

const fixture = fileURLToPath(new URL("./gate.json", import.meta.url));
const TS = 1796256000_000;
const dir = mkdtempSync(join(tmpdir(), "keeper-gate-"));

function file(name: string, body: string) {
  const p = join(dir, name);
  writeFileSync(p, body);
  return p;
}

describe("news gate", () => {
  it("does nothing when NEWS_GATE is unset", () => {
    expect(readGate(undefined, 30, TS)).toBeUndefined();
    expect(gateAbstains(undefined)).toEqual([]);
  });

  it("abstains every direction with reason 4 and the keccak256 of the raw file bytes", () => {
    const g = readGate(fixture, 30, TS + 60_000);
    expect(g).toEqual({ regime: "risk_off", riskEvent: true, hash: "0xec7effb223eb7fe608a23e9c5ea4c7983a2a4b49fcbf398ed9119c0b9f4c4ddc" });
    expect(gateAbstains(g)).toEqual([
      { dir: "up", reason: 4, featuresHash: g!.hash },
      { dir: "down", reason: 4, featuresHash: g!.hash },
    ]);
  });

  it("ignores a gate older than 2x NEWS_EVERY_MIN", () => {
    expect(readGate(fixture, 30, TS + 60 * 60_000)).not.toBeNull();
    expect(readGate(fixture, 30, TS + 60 * 60_000 + 1)).toBeNull();
    expect(gateAbstains(readGate(fixture, 30, TS + 61 * 60_000))).toEqual([]);
  });

  it("ignores a gate dated more than a minute in the future", () => {
    expect(readGate(fixture, 30, TS - 60_000)).not.toBeNull();
    expect(readGate(fixture, 30, TS - 60_001)).toBeNull();
    expect(readGate(file("micro.json", JSON.stringify({ ts: TS * 1000, risk_event: true })), 30, TS)).toBeNull();
  });

  it("ignores a malformed or missing gate", () => {
    expect(readGate(file("bad.json", "{not json"), 30, TS)).toBeNull();
    expect(readGate(file("nots.json", JSON.stringify({ risk_event: true })), 30, TS)).toBeNull();
    expect(readGate(file("norisk.json", JSON.stringify({ ts: TS / 1000, risk_event: "yes" })), 30, TS)).toBeNull();
    expect(readGate(join(dir, "missing.json"), 30, TS)).toBeNull();
  });

  it("keeps trading on a calm gate or a failed news run", () => {
    const calm = readGate(file("calm.json", JSON.stringify({ ts: new Date(TS).toISOString(), regime: "calm", risk_event: false })), 30, TS);
    expect(calm).toMatchObject({ regime: "calm", riskEvent: false });
    expect(gateAbstains(calm)).toEqual([]);
    const failed = readGate(file("err.json", JSON.stringify({ ts: TS / 1000, risk_event: false, error: "firecrawl 500" })), 30, TS);
    expect(failed).toMatchObject({ regime: "none", riskEvent: false });
    expect(gateAbstains(failed)).toEqual([]);
  });
});
