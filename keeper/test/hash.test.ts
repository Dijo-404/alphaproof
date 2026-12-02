import { encodeAbiParameters, keccak256, type Hex } from "viem";
import { describe, expect, it } from "vitest";
import { DIR, featuresHash, predHash } from "../src/hash.js";
import type { Features } from "../src/types.js";

const modelHash = `0x${"11".repeat(32)}` as Hex;
const f = { gap_bps: 12.5, ret_5m: -0.001 } as unknown as Features;
const nonce = 2n ** 255n + 7n;

describe("hash", () => {
  it("featuresHash is keccak of the JSON text", () => {
    expect(featuresHash(f)).toBe("0x322baeb68b58cad58a9584ad4732305cf9b7bbdb5ac5961f33034ee8b1fdd0ba");
    expect(featuresHash(null)).toBe("0xefbde2c3aee204a69b7696d4b10ff31137fe78e3946306284f806e2dfc68b805");
  });

  it("predHash matches abi.encode in PredictionLog.reveal", () => {
    const fh = featuresHash(f);
    const manual = keccak256(
      encodeAbiParameters(
        [
          { type: "bytes32" },
          { type: "bytes32" },
          { type: "uint16" },
          { type: "uint32" },
          { type: "uint8" },
          { type: "uint16" },
          { type: "uint256" },
        ],
        [modelHash, fh, 2500, 1800, 1, 10, nonce],
      ),
    );
    const h = predHash(modelHash, fh, 2500, 1800, DIR.down, 10, nonce);
    expect(h).toBe(manual);
    expect(h).toBe("0x724af1d83f0878da4e30a6af43c8e532281d148ce0749817840deb5b5d204a91");
  });

  it("predHash depends on every field", () => {
    const fh = featuresHash(f);
    const base = predHash(modelHash, fh, 2500, 1800, DIR.up, 10, nonce);
    expect(predHash(modelHash, fh, 2501, 1800, DIR.up, 10, nonce)).not.toBe(base);
    expect(predHash(modelHash, fh, 2500, 1800, DIR.down, 10, nonce)).not.toBe(base);
    expect(predHash(modelHash, fh, 2500, 1800, DIR.up, 11, nonce)).not.toBe(base);
    expect(predHash(modelHash, fh, 2500, 1800, DIR.up, 10, nonce + 1n)).not.toBe(base);
  });
});
