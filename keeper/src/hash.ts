import { encodeAbiParameters, keccak256, stringToHex, type Hex } from "viem";
import type { Dir, Features } from "./types.js";

export const DIR: Record<Dir, number> = { up: 0, down: 1 };

export function featuresHash(f: Features | null): Hex {
  return keccak256(stringToHex(JSON.stringify(f)));
}

export function predHash(
  modelHash: Hex,
  featuresHash: Hex,
  pBps: number,
  horizon: number,
  dir: number,
  k: number,
  nonce: bigint,
): Hex {
  return keccak256(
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
      [modelHash, featuresHash, pBps, horizon, dir, k, nonce],
    ),
  );
}
