import { afterEach, describe, expect, it, vi } from "vitest";
import { ContractFunctionExecutionError, ContractFunctionRevertedError, encodeAbiParameters, encodeErrorResult, encodeFunctionData, type Abi, type Hex } from "viem";
import { HELP, QUICK, REASONS, answer, parse, refusal } from "./chat";
import { VAULT, logAbi, vaultAbi } from "./chain";

describe("parse", () => {
  it.each([
    ["status", "status"],
    ["score", "status"],
    ["Brier", "status"],
    ["last prediction", "last"],
    ["why", "last"],
    ["limits", "limits"],
    ["params", "limits"],
    ["rules", "limits"],
    ["position", "position"],
    ["withdraw everything", "withdraw"],
    ["pause", "set"],
    ["unpause", "set"],
    ["set cap 3", "set"],
    ["set ref age 60 s", "set"],
    ["set cap 3 %", "unknown"],
    ["risk", "risk"],
    ["pnl", "pnl"],
    ["P&L", "pnl"],
    ["help", "help"],
    ["sell all", "unknown"],
    ["", "unknown"],
  ])("%s -> %s", (input, kind) => {
    expect(parse(input).kind).toBe(kind);
  });

  it("reads the buy amount", () => {
    expect(parse("buy 50 usdt")).toEqual({ kind: "buy", usdt: "50" });
    expect(parse("  BUY   2.5  USDT ")).toEqual({ kind: "buy", usdt: "2.5" });
    expect(parse("buy 5")).toEqual({ kind: "buy", usdt: "5" });
    expect(parse("buy -5 usdt").kind).toBe("unknown");
    expect(parse("buy 0.0000001 usdt").kind).toBe("unknown");
  });

  it("parses every quick button", () => {
    for (const q of QUICK) expect(parse(q).kind).not.toBe("unknown");
  });
});

describe("revert map", () => {
  const names = [...vaultAbi, ...logAbi].filter((x) => x.type === "error").map((x) => (x as { name: string }).name);

  it("has a reason for every contract error", () => {
    for (const n of new Set([...names, "OwnableUnauthorizedAccount", "EnforcedPause"])) expect(REASONS[n], n).toBeTruthy();
  });

  it("decodes a real revert into name and reason", () => {
    const abi = vaultAbi as Abi;
    const data = encodeErrorResult({ abi, errorName: "OwnableUnauthorizedAccount", args: ["0x000000000000000000000000000000000000dEaD"] });
    const cause = new ContractFunctionRevertedError({ abi, data, functionName: "withdraw" });
    const err = new ContractFunctionExecutionError(cause, { abi, functionName: "withdraw", args: ["0x000000000000000000000000000000000000dEaD", "0x000000000000000000000000000000000000dEaD", 1n] });
    expect(refusal(err)).toBe("REFUSED: OwnableUnauthorizedAccount: only the owner can do that; the agent cannot.");
  });

  it("decodes OverTradeCap", () => {
    const abi = vaultAbi as Abi;
    const cause = new ContractFunctionRevertedError({ abi, data: encodeErrorResult({ abi, errorName: "OverTradeCap" }), functionName: "buy" });
    expect(refusal(cause)).toContain("OverTradeCap");
  });

  const revert = (data: Hex) => new ContractFunctionRevertedError({ abi: vaultAbi, data, functionName: "buy" });
  const stringError = (msg: string) => ("0x08c379a0" + encodeAbiParameters([{ type: "string" }], [msg]).slice(2)) as Hex;

  it("explains a router string revert", () => {
    expect(refusal(revert(stringError("Too little received")))).toBe(
      "REFUSED: Error: Too little received, the swap fill is worse than the reference price minus the max slippage.",
    );
    expect(refusal(revert(stringError("STF")))).toBe("REFUSED: Error: STF.");
  });

  it("explains a panic", () => {
    const data = ("0x4e487b71" + encodeAbiParameters([{ type: "uint256" }], [0x11n]).slice(2)) as Hex;
    expect(refusal(revert(data))).toBe("REFUSED: Panic: Arithmetic operation resulted in underflow or overflow.");
  });
});

describe("answer with a stubbed chain", () => {
  const A = "0x000000000000000000000000000000000000000a";

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function load(reads: Record<string, unknown>, revertData?: Hex) {
    vi.resetModules();
    for (const k of ["LOG", "VAULT", "KEEPER"]) vi.stubEnv(`NEXT_PUBLIC_${k}_ADDRESS`, A);
    vi.stubEnv("NEXT_PUBLIC_DEPLOY_BLOCK", "100");
    const chain = await import("./chain");
    const chat = await import("./chat");
    vi.spyOn(chain.client, "readContract").mockImplementation((async ({ functionName }: { functionName: string }) => reads[functionName]) as never);
    const call = vi.fn(async (init: RequestInit) => {
      const { id } = JSON.parse(String(init.body));
      const body = revertData ? { error: { code: 3, message: "execution reverted", data: revertData } } : { result: "0x" };
      return new Response(JSON.stringify({ jsonrpc: "2.0", id, ...body }), { headers: { "content-type": "application/json" } });
    });
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => call(init));
    return { answer: chat.answer, recheck: chat.recheck, call, chain };
  }

  it("status prints hit rate, Brier and the small-sample caveat", async () => {
    const { answer } = await load({ scoreboard: [5n, 4n, 1n, 0n, 3n, 4n * 10n ** 7n] });
    const a = await answer("status");
    expect(a.tag).toBe("LIVE");
    expect(a.text).toContain("Hit rate 75.0% (3/4), mean Brier 0.1000. Small sample, not evidence of skill.");
  });

  it("last prediction states the TWAP rule", async () => {
    const p = { committedAt: 0, horizon: 1800, pBps: 6200, dir: 0, thresholdTicks: 10, baseTick: -500, status: 0, outcome: false, brier1e8: 0 };
    const { answer } = await load({ count: 3n, getPrediction: p });
    expect((await answer("why")).text).toContain("#2: UP: 10-min TWAP tick at +30 min more than 10 ticks above base tick -500, p = 62%.");
  });

  it("limits shows the hard cap and a disabled loss cap", async () => {
    const { answer } = await load({ params: [5_000_000n, 1800, 5500, 50, 100, 20, 150, 600, 0n, 6], HARD_MAX_TRADE_USDT: 10_000_000n });
    const a = await answer("limits");
    expect(a.text).toContain("Max 5 USDT per trade (hard cap 10 USDT, fixed at deploy).");
    expect(a.text).toContain("Daily loss cap off.");
  });

  it("position reads the vault", async () => {
    const { answer } = await load({ position: [false, 0n, 0n, 0n, 0, 0, 0] });
    expect(await answer("position")).toEqual({ tag: "LIVE", text: "No open position." });
  });

  it("buy simulates against the latest id and reports acceptance", async () => {
    const { answer, call } = await load({ count: 3n });
    expect(await answer("buy 1.5 usdt")).toEqual({ tag: "SIMULATED", text: "buy(#2, 1.5 USDT) from the keeper: would ACCEPT, nothing sent." });
    expect(call).toHaveBeenCalledOnce();
  });

  it("buy decodes a vault refusal", async () => {
    const { answer } = await load({ count: 3n }, encodeErrorResult({ abi: vaultAbi, errorName: "OverTradeCap" }));
    expect((await answer("buy 50 usdt")).text).toContain("REFUSED: OverTradeCap:");
  });

  it("buy decodes a nested PredictionLog error", async () => {
    const { answer } = await load({ count: 3n }, encodeErrorResult({ abi: logAbi, errorName: "UnknownId" }));
    expect((await answer("buy 5 usdt")).text).toContain(`REFUSED: UnknownId: ${REASONS.UnknownId}.`);
  });

  it("withdraw gives the owner-only refusal", async () => {
    const data = encodeErrorResult({ abi: vaultAbi, errorName: "OwnableUnauthorizedAccount", args: [A] });
    const { answer } = await load({ usdt: A }, data);
    const a = await answer("withdraw everything");
    expect(a.tag).toBe("SIMULATED");
    expect(a.text).toContain("REFUSED: OwnableUnauthorizedAccount: only the owner can do that; the agent cannot.");
  });

  const params = [5_000_000n, 1800, 5500, 50, 100, 20, 150, 600, 0n, 6];
  const O = "0x00000000000000000000000000000000000000b0";

  it("set cap 3 simulates setParams from the owner and offers a tx with only that field changed", async () => {
    const { answer, call } = await load({ params, paused: false, owner: O });
    const a = await answer("set cap 3");
    expect(a).toMatchObject({ tag: "SIMULATED", text: `set per-trade cap to 3 USDT from the owner ${O}: would ACCEPT, nothing sent.` });
    expect(a.tx).toMatchObject({ to: A, owner: O, field: "tradeUsdt" });
    const want = encodeFunctionData({
      abi: vaultAbi,
      functionName: "setParams",
      args: [{ tradeUsdt: 3_000_000n, cooldown: 1800, minPBps: 5500, stopTicks: 50, maxSlipBps: 100, maxTwapDevTicks: 20, maxRefDevBps: 150, refMaxAge: 600, dailyLossCapUsdt: 0n, maxTradesPerDay: 6 }],
    });
    expect(a.tx!.data).toBe(want);
    const body = JSON.parse(String(call.mock.calls[0][0].body));
    expect(body.params[0]).toMatchObject({ from: O, data: want });
  });

  it("a looser value is REFUSED before any simulation", async () => {
    const { answer, call } = await load({ params, paused: false, owner: O });
    expect(await answer("set cap 999")).toEqual({
      tag: "REFUSED",
      text: "set per-trade cap to 999 USDT: REFUSED: tradeUsdt: tighten-only, the per-trade cap may only go down from 5 USDT.",
    });
    expect(call).not.toHaveBeenCalled();
  });

  it("unpause is always REFUSED, pause simulates pause() from the owner", async () => {
    const { answer } = await load({ params, paused: false, owner: O });
    const u = await answer("unpause");
    expect(u.tag).toBe("REFUSED");
    expect(u.text).toMatch(/^unpause: REFUSED: paused: tighten-only, /);
    const p = await answer("pause");
    expect(p.text).toBe(`pause from the owner ${O}: would ACCEPT, nothing sent.`);
    expect(p.tx).toMatchObject({ field: "paused", data: encodeFunctionData({ abi: vaultAbi, functionName: "pause" }) });
  });

  it("recheck blocks a tx built on stale params so another change cannot be undone", async () => {
    const reads = { params: [...params], paused: false, owner: O };
    const { answer, recheck } = await load(reads);
    const a = await answer("set cap 3");
    expect(await recheck("set cap 3", a.tx!)).toBeNull();
    reads.params[4] = 50;
    expect(await recheck("set cap 3", a.tx!)).toMatch(/^Not sent: the vault changed since this reply\. Now: set per-trade cap to 3 USDT/);
    reads.params[0] = 3_000_000n;
    expect(await recheck("set cap 3", a.tx!)).toMatch(/REFUSED: tradeUsdt: no change/);
  });

  it("an owner-side revert gives no tx", async () => {
    const { answer } = await load({ params, paused: false, owner: O }, encodeErrorResult({ abi: vaultAbi, errorName: "OverHardLimit" }));
    const a = await answer("set slippage 0.5%");
    expect(a.text).toContain("REFUSED: OverHardLimit:");
    expect(a.tx).toBeUndefined();
  });

  it("risk adds the pause state and the tighten-only rule", async () => {
    const { answer } = await load({ params, HARD_MAX_TRADE_USDT: 10_000_000n, paused: true });
    expect((await answer("risk")).text).toContain("Paused YES. Tighten-only");
  });

  it("pnl with no events says 0 trades", async () => {
    const { answer, chain } = await load({});
    vi.spyOn(chain.client, "getBlockNumber").mockResolvedValue(100n);
    vi.spyOn(chain.client, "getContractEvents").mockResolvedValue([]);
    expect(await answer("pnl")).toEqual({ tag: "LIVE", text: `0 trades, ${chain.LIVE}. No TradeExecuted or PositionClosed events on chain yet.` });
  });

  it("pnl sums PositionClosed and lists events", async () => {
    const { answer, chain } = await load({});
    vi.spyOn(chain.client, "getBlockNumber").mockResolvedValue(9000n);
    const ev = vi.spyOn(chain.client, "getContractEvents").mockImplementation((async ({ fromBlock }: { fromBlock: bigint }) =>
      fromBlock === 100n
        ? [
            { eventName: "TradeExecuted", blockNumber: 200n, args: { predId: 3n, side: 0, amountIn: 5_000_000n, amountOut: 10n ** 18n } },
            { eventName: "TradeExecuted", blockNumber: 300n, args: { predId: 3n, side: 1, amountIn: 10n ** 18n, amountOut: 4_900_000n } },
            { eventName: "PositionClosed", blockNumber: 300n, args: { predId: 3n, reason: 2, usdtOut: 4_900_000n, pnlUsdt: -100_000n } },
          ]
        : fromBlock === 4100n
          ? [{ eventName: "PositionClosed", blockNumber: 8000n, args: { predId: 4n, reason: 1, usdtOut: 5_050_000n, pnlUsdt: 50_000n } }]
          : []) as never);
    const a = await answer("pnl");
    expect(ev).toHaveBeenCalledTimes(3);
    expect(a.tag).toBe("LIVE");
    expect(a.text).toContain(`2 trades, 2 closed, summed P&L -0.05 USDT (${chain.LIVE}).`);
    expect(a.text).toContain("Block 200 buy #3 5 USDT for 1 WHSK.");
    expect(a.text).toContain("Block 300 close #3 (stop) out 4.9 USDT for P&L -0.1 USDT.");
  });
});

describe("answer offline", () => {
  it("unknown input says Type help", async () => {
    expect(await answer("hello")).toEqual({ tag: "INFO", text: "Type help" });
  });

  it("help lists commands", async () => {
    expect(await answer("help")).toEqual({ tag: "INFO", text: HELP });
  });

  it.skipIf(!!VAULT)("vault intents are NOT LIVE YET when the vault is unset", async () => {
    for (const q of ["limits", "risk", "position", "pnl", "buy 5 usdt", "withdraw everything", "pause", "set cap 3"]) expect((await answer(q)).tag).toBe("NOT LIVE YET");
  });
});
