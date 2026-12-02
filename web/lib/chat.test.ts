import { describe, expect, it } from "vitest";
import { ContractFunctionExecutionError, ContractFunctionRevertedError, encodeErrorResult, type Abi } from "viem";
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
    ["pause", "pause"],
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
});

describe("answer offline", () => {
  it("unknown input says Type help", async () => {
    expect(await answer("hello")).toEqual({ tag: "INFO", text: "Type help" });
  });

  it("help lists commands", async () => {
    expect(await answer("help")).toEqual({ tag: "INFO", text: HELP });
  });

  it.skipIf(!!VAULT)("vault intents are NOT LIVE YET when the vault is unset", async () => {
    for (const q of ["limits", "position", "buy 5 usdt", "withdraw everything", "pause"]) expect((await answer(q)).tag).toBe("NOT LIVE YET");
  });
});
