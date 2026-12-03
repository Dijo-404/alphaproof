import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ContractFunctionRevertedError, encodeErrorResult, parseAbi } from "viem";
import { describe, expect, it } from "vitest";
import { budgetFrom, checkEnvFile, EXEMPT, gasReserve, killed, overBudget, pinChain, preflight, redact, type Budget } from "../src/guard.js";

const dir = mkdtempSync(join(tmpdir(), "keeper-guard-"));
const KEY = `0x${"ab".repeat(32)}`;
const TX = `0x${"cd".repeat(32)}`;
const A = "0x0000000000000000000000000000000000000001";

describe("redact", () => {
  it("masks a bare 0x 64-hex value and secret env values", () => {
    const env = { KEEPER_PRIVATE_KEY: "s3cr3tvalue", FIRECRAWL_API_KEY: "fc-123456", HOME: "/home/x", SHORT_KEY: "1" };
    const out = redact(`key ${KEY} api fc-123456 pk s3cr3tvalue home /home/x n 1`, env);
    expect(out).not.toContain(KEY);
    expect(out).not.toContain("fc-123456");
    expect(out).not.toContain("s3cr3tvalue");
    expect(out).toContain("/home/x");
    expect(out).toContain("n 1");
  });

  it("keeps labelled tx and hash values", () => {
    const line = `commit tx ${TX} predHash ${TX} hash ${TX}`;
    expect(redact(line, {})).toBe(line);
  });
});

describe("kill switch", () => {
  it("trips on KILL=1 or on the stop file", () => {
    const file = join(dir, "STOP");
    expect(killed(file, {})).toBe(false);
    expect(killed(file, { KILL: "1" })).toBe(true);
    writeFileSync(file, "");
    expect(killed(file, {})).toBe(true);
  });
});

describe("budgets", () => {
  const noon = Date.parse("2026-12-03T12:00:00Z");

  it("stops at the tx cap and the gas cap, and resets on a new UTC day", () => {
    const b: Budget = { day: "2026-12-03", txs: 2, gasWei: 0n };
    expect(overBudget(b, noon, 3, 100n)).toBe(false);
    b.txs = 3;
    expect(overBudget(b, noon, 3, 100n)).toBe(true);
    b.txs = 0;
    b.gasWei = 100n;
    expect(overBudget(b, noon, 3, 100n)).toBe(true);
    expect(overBudget(b, Date.parse("2026-12-04T00:00:01Z"), 3, 100n)).toBe(false);
    expect(b).toEqual({ day: "2026-12-04", txs: 0, gasWei: 0n });
  });

  it("seeds today's spend from audit rows", () => {
    const b = budgetFrom(
      [
        { ts: "2026-12-02T23:59:00Z", tx: TX, result: "success gasWei 999" },
        { ts: "2026-12-03T01:00:00Z", tx: TX, result: "success gasWei 10" },
        { ts: "2026-12-03T02:00:00Z", tx: TX, result: "reverted gasWei 5" },
        { ts: "2026-12-03T03:00:00Z", tx: null, result: "KILLED" },
      ],
      noon,
    );
    expect(b).toEqual({ day: "2026-12-03", txs: 2, gasWei: 15n });
  });
});

describe("preflight", () => {
  it("returns the decoded revert and no request", async () => {
    const abi = parseAbi(["error OverTradeCap()", "function buy(uint256,uint256)"]);
    const data = encodeErrorResult({ abi, errorName: "OverTradeCap" });
    let seen: Record<string, unknown> = {};
    const client = {
      simulateContract: async (p: Record<string, unknown>) => {
        seen = p;
        throw new ContractFunctionRevertedError({ abi, data, functionName: "buy" });
      },
    };
    expect(await preflight(client, { functionName: "buy" })).toEqual({ error: "OverTradeCap" });
    expect(seen.blockTag).toBe("latest");
  });

  it("passes the simulated request through", async () => {
    const client = { simulateContract: async () => ({ request: { to: A } }) };
    expect(await preflight(client, {})).toEqual({ request: { to: A } });
  });
});

describe("chain pin", () => {
  const client = (id: number, code: string | undefined) => ({
    getChainId: async () => id,
    getCode: async () => code as `0x${string}` | undefined,
  });

  it("accepts the right chain with code at every address", async () => {
    await expect(pinChain(client(133, "0x60"), 133, [A, undefined])).resolves.toBeUndefined();
  });

  it("refuses a different chain or an empty address", async () => {
    await expect(pinChain(client(177, "0x60"), 133, [A])).rejects.toThrow(/chainId 177 differs from CHAIN_ID 133/);
    await expect(pinChain(client(133, "0x"), 133, [A])).rejects.toThrow(/no contract code/);
    await expect(pinChain(client(133, undefined), 133, [A])).rejects.toThrow(/no contract code/);
  });
});

describe("env file permissions", () => {
  it("refuses group- or world-readable, warns only on win32", () => {
    const file = join(dir, ".env");
    expect(checkEnvFile(join(dir, "missing"))).toBeUndefined();
    writeFileSync(file, "X=1");
    chmodSync(file, 0o600);
    expect(checkEnvFile(file, "linux")).toBeUndefined();
    chmodSync(file, 0o640);
    expect(() => checkEnvFile(file, "linux")).toThrow(/group- or world-readable/);
    chmodSync(file, 0o604);
    expect(() => checkEnvFile(file, "linux")).toThrow(/chmod 600/);
    expect(checkEnvFile(file, "win32")).toMatch(/not checked/);
  });
});

describe("gas reservation", () => {
  it("reserves gas times the max fee, else the legacy price", () => {
    expect(gasReserve(21000n, { maxFeePerGas: 3n, gasPrice: 9n })).toBe(63000n);
    expect(gasReserve(21000n, { gasPrice: 2n })).toBe(42000n);
  });
  it("throws when no price is known, so nothing is sent unbudgeted", () => {
    expect(() => gasReserve(21000n, {})).toThrow();
  });
  it("counts failed broadcasts and their reserved gas after a restart", () => {
    const b = budgetFrom(
      [
        { ts: "2026-12-03T10:00:00Z", tx: null, result: "send failed timeout gasWei 500" },
        { ts: "2026-12-03T10:01:00Z", tx: "0xab", result: "unknown timeout gasWei 700" },
        { ts: "2026-12-03T10:02:00Z", tx: null, result: "refused OverTradeCap" },
      ],
      Date.parse("2026-12-03T12:00:00Z"),
    );
    expect(b).toEqual({ day: "2026-12-03", txs: 2, gasWei: 1200n });
  });
  it("exempts close and resolve from the budget, not from the kill switch", () => {
    expect(EXEMPT.has("close")).toBe(true);
    expect(EXEMPT.has("resolve")).toBe(true);
    expect(EXEMPT.has("buy")).toBe(false);
    expect(EXEMPT.has("commit")).toBe(false);
  });
});
