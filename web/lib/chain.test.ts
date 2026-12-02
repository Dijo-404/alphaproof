import { afterEach, describe, expect, it, vi } from "vitest";

const base = { ...process.env };
const KEYS = ["NEXT_PUBLIC_CHAIN_ID", "NEXT_PUBLIC_POOL_ADDRESS", "HSK_RPC_UPSTREAM"];

async function load(env: Record<string, string>) {
  process.env = { ...base, ...env };
  for (const k of KEYS) if (!(k in env)) delete process.env[k];
  vi.resetModules();
  return import("./chain");
}

afterEach(() => {
  process.env = { ...base };
});

describe("chain switch", () => {
  it("defaults to mainnet 177", async () => {
    const c = await load({});
    expect(c.NETWORK).toBe("MAINNET");
    expect(c.LIVE).toBe("LIVE");
    expect(c.hsk.id).toBe(177);
    expect(c.EXPLORER).toBe("https://hashkey.blockscout.com");
    expect(c.UPSTREAM).toBe("https://mainnet.hsk.xyz");
    expect(c.POOL).toBe("0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC");
  });

  it("follows chain 133 for explorer, rpc, pool and labels", async () => {
    const pool = "0x00000000000000000000000000000000000000aa";
    const c = await load({ NEXT_PUBLIC_CHAIN_ID: "133", NEXT_PUBLIC_POOL_ADDRESS: pool });
    expect(c.NETWORK).toBe("TESTNET");
    expect(c.LIVE).toBe("LIVE (TESTNET)");
    expect(c.hsk.id).toBe(133);
    expect(c.EXPLORER).toBe("https://testnet-explorer.hskchain.net");
    expect(c.UPSTREAM).toBe("https://testnet.hsk.xyz");
    expect(c.POOL).toBe(pool);
  });

  it("keeps an explicit upstream and ignores an empty one", async () => {
    expect((await load({ NEXT_PUBLIC_CHAIN_ID: "133", HSK_RPC_UPSTREAM: "http://localhost:8545" })).UPSTREAM).toBe("http://localhost:8545");
    expect((await load({ HSK_RPC_UPSTREAM: "" })).UPSTREAM).toBe("https://mainnet.hsk.xyz");
  });

  it("refuses other chain ids", async () => {
    await expect(load({ NEXT_PUBLIC_CHAIN_ID: "1" })).rejects.toThrow(/177 or 133/);
  });
});
