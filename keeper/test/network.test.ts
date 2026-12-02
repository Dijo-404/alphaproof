import { afterEach, describe, expect, it, vi } from "vitest";

const base = { ...process.env };
const POOL = "0x00000000000000000000000000000000000000aa";

async function load(env: Record<string, string>) {
  process.env = { ...base, LOG_ADDRESS: "0x0000000000000000000000000000000000000001", DRY_RUN: "1", ...env };
  for (const k of ["CHAIN_ID", "POOL_ADDRESS", "HSK_TESTNET_RPC", "HSK_MAINNET_RPC"]) if (!(k in env)) delete process.env[k];
  vi.resetModules();
  return import("../src/config.js");
}

afterEach(() => {
  process.env = { ...base };
});

describe("chain switch", () => {
  it("defaults to mainnet 177 with the mainnet pool", async () => {
    const { cfg, hsk } = await load({});
    expect(cfg.network).toBe("MAINNET");
    expect(hsk.id).toBe(177);
    expect(cfg.rpc).toBe("https://mainnet.hsk.xyz");
    expect(cfg.pool).toBe("0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC");
    expect(hsk.blockExplorers?.default.url).toBe("https://hashkey.blockscout.com");
  });

  it("uses testnet rpc, explorer and POOL_ADDRESS on 133", async () => {
    const { cfg, hsk } = await load({ CHAIN_ID: "133", POOL_ADDRESS: POOL });
    expect(cfg.network).toBe("TESTNET");
    expect(hsk.id).toBe(133);
    expect(cfg.rpc).toBe("https://testnet.hsk.xyz");
    expect(cfg.pool).toBe(POOL);
    expect(hsk.blockExplorers?.default.url).toBe("https://testnet-explorer.hskchain.net");
  });

  it("reads HSK_TESTNET_RPC on 133", async () => {
    const { cfg } = await load({ CHAIN_ID: "133", POOL_ADDRESS: POOL, HSK_TESTNET_RPC: "http://localhost:8545" });
    expect(cfg.rpc).toBe("http://localhost:8545");
  });

  it("requires POOL_ADDRESS on 133", async () => {
    await expect(load({ CHAIN_ID: "133" })).rejects.toThrow(/missing POOL_ADDRESS/);
  });

  it("refuses the mainnet pool on 133", async () => {
    await expect(load({ CHAIN_ID: "133", POOL_ADDRESS: "0x4ff515761864e7838b0adb8b5b2b8b7a068905dc" })).rejects.toThrow(/mainnet pool/);
  });

  it("refuses other chain ids", async () => {
    await expect(load({ CHAIN_ID: "1" })).rejects.toThrow(/CHAIN_ID/);
    await expect(load({ CHAIN_ID: "150" })).rejects.toThrow(/CHAIN_ID must be 177 or 133/);
  });
});
