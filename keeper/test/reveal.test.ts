import { describe, expect, it } from "vitest";
import { toReveal } from "../src/reveal.js";

const M = "0x" + "11".repeat(32);
const F = "0x" + "22".repeat(32);
const row = (o: object) => JSON.stringify({ network: "testnet", modelHash: M, featuresHash: F, nonce: "7", ...o });

describe("toReveal", () => {
  it("returns resolved commits once, skipping pending, open, revealed, other networks and bad lines", () => {
    const text = [
      row({ id: null, tx: "0xa" }),
      row({ id: "1", tx: "0xa" }),
      row({ id: "2", tx: "0xb" }),
      row({ id: "5", tx: "0xc" }),
      row({ id: "3", network: "mainnet" }),
      "{not json",
      JSON.stringify({ network: "testnet", revealed: "2", tx: "0xd" }),
    ].join("\n");
    const done = new Set<string>();
    const out = toReveal(text, "testnet", 5n, done);
    expect(out).toEqual([{ id: 1n, modelHash: M, featuresHash: F, nonce: 7n }]);
    expect(toReveal(text, "testnet", 5n, done)).toEqual([]);
    expect(toReveal(text, "testnet", 6n, done).map((r) => r.id)).toEqual([5n]);
  });
});
