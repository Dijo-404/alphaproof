import { describe, expect, it } from "vitest";
import { check, MAX_BATCH } from "./proxy";

const call = (method: string) => ({ jsonrpc: "2.0", id: 1, method, params: [] });

describe("check", () => {
  it("allows read methods", () => {
    for (const m of ["eth_chainId", "eth_blockNumber", "eth_call", "eth_getLogs", "eth_getBlockByNumber", "eth_estimateGas"])
      expect(check(call(m))).toBeNull();
  });

  it("refuses write and unknown methods", () => {
    expect(check(call("eth_sendRawTransaction"))).toMatch(/not allowed/);
    expect(check(call("eth_sendTransaction"))).toMatch(/not allowed/);
    expect(check(call("debug_traceTransaction"))).toMatch(/not allowed/);
    expect(check({ id: 1 })).toMatch(/not allowed/);
    expect(check(null)).toMatch(/not allowed/);
    expect(check("eth_call")).toMatch(/not allowed/);
  });

  it("checks every call in a batch", () => {
    expect(check([call("eth_call"), call("eth_getLogs")])).toBeNull();
    expect(check([call("eth_call"), call("eth_sendRawTransaction")])).toMatch(/not allowed/);
    expect(check([])).toMatch(/empty/);
  });

  it("caps the batch size", () => {
    expect(check(Array(MAX_BATCH).fill(call("eth_call")))).toBeNull();
    expect(check(Array(MAX_BATCH + 1).fill(call("eth_call")))).toMatch(/batch over/);
  });
});
