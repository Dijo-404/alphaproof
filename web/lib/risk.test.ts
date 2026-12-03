import { describe as group, expect, it } from "vitest";
import { describe, parseSet, tighten, type Field, type Params } from "./risk";

const cur: Params = {
  tradeUsdt: 5_000_000n,
  cooldown: 1800n,
  minPBps: 5500n,
  stopTicks: 100n,
  maxSlipBps: 100n,
  maxTwapDevTicks: 30n,
  maxRefDevBps: 150n,
  refMaxAge: 600n,
  dailyLossCapUsdt: 3_000_000n,
  maxTradesPerDay: 6n,
};

const check = (field: Field, value: bigint, base = cur, paused = false) => tighten(base, paused, { field, value });

group("parseSet", () => {
  it.each([
    ["set cap 3", "tradeUsdt", 3_000_000n],
    ["set trade 2.5 usdt", "tradeUsdt", 2_500_000n],
    ["set cooldown 45 min", "cooldown", 2700n],
    ["set min p 60%", "minPBps", 6000n],
    ["set min p 60.25 %", "minPBps", 6025n],
    ["set stop 40 ticks", "stopTicks", 40n],
    ["set slippage 0.5%", "maxSlipBps", 50n],
    ["set twap 20 ticks", "maxTwapDevTicks", 20n],
    ["set ref 1%", "maxRefDevBps", 100n],
    ["set ref age 300 s", "refMaxAge", 300n],
    ["set loss cap 2", "dailyLossCapUsdt", 2_000_000n],
    ["set trades 3", "maxTradesPerDay", 3n],
  ])("%s", (s, field, value) => {
    expect(parseSet(s)).toEqual({ field, value });
  });

  it.each(["set cap", "set cap -1", "set cap 1.0000001", "set min p 1.001%", "set cooldown 1.5 min", "set cap 3 %", "set stop 2 s", "set trades 3 usdt", "set foo 1"])("rejects %s", (s) => {
    expect(parseSet(s)).toBeNull();
  });
});

group("tighten", () => {
  it.each<[Field, bigint, bigint]>([
    ["tradeUsdt", 3_000_000n, 9_000_000n],
    ["cooldown", 3600n, 600n],
    ["minPBps", 6000n, 5000n],
    ["stopTicks", 50n, 150n],
    ["maxSlipBps", 50n, 101n],
    ["maxTwapDevTicks", 10n, 31n],
    ["maxRefDevBps", 100n, 200n],
    ["refMaxAge", 300n, 900n],
    ["dailyLossCapUsdt", 1_000_000n, 4_000_000n],
    ["maxTradesPerDay", 3n, 7n],
  ])("%s accepts stricter %s, refuses looser %s and equal", (field, strict, loose) => {
    expect(check(field, strict)).toBeNull();
    expect(check(field, loose)).toMatch(/^tighten-only, /);
    expect(check(field, cur[field])).toMatch(/^no change, /);
  });

  it("allows 0 where 0 is the strictest value", () => {
    for (const f of ["tradeUsdt", "maxSlipBps", "maxTwapDevTicks", "maxRefDevBps"] as const) expect(check(f, 0n), f).toBeNull();
  });

  it("enforces lower bounds", () => {
    expect(check("stopTicks", 1n)).toBeNull();
    expect(check("stopTicks", 0n)).toBe("the stop cannot go below 1 ticks");
    expect(check("refMaxAge", 30n)).toBeNull();
    expect(check("refMaxAge", 29n)).toBe("the reference max age cannot go below 30 s");
    expect(check("maxTradesPerDay", 1n)).toBeNull();
    expect(check("maxTradesPerDay", 0n)).toBe("the trades per day cannot go below 1");
  });

  it("enforces upper bounds", () => {
    expect(check("minPBps", 10_000n)).toBeNull();
    expect(check("minPBps", 10_001n)).toBe("the min p cannot go above 100%");
    expect(check("cooldown", 2n ** 32n - 1n)).toBeNull();
    expect(check("cooldown", 2n ** 32n)).toMatch(/^the cooldown cannot go above /);
  });

  it("daily loss cap: 0 is off, turning it on is stricter", () => {
    expect(check("dailyLossCapUsdt", 0n)).toBe("tighten-only, 0 turns the daily loss cap off");
    const off = { ...cur, dailyLossCapUsdt: 0n };
    expect(check("dailyLossCapUsdt", 9_000_000n, off)).toBeNull();
    expect(check("dailyLossCapUsdt", 0n, off)).toBe("no change, the daily loss cap is already off");
  });

  it("pause tightens, unpause never passes", () => {
    expect(tighten(cur, false, { field: "paused", value: true })).toBeNull();
    expect(tighten(cur, true, { field: "paused", value: true })).toBe("no change, the vault is already paused");
    for (const p of [false, true]) expect(tighten(cur, p, { field: "paused", value: false })).toMatch(/^tighten-only, unpause/);
  });

  it("describes a change", () => {
    expect(describe({ field: "tradeUsdt", value: 3_000_000n })).toBe("set per-trade cap to 3 USDT");
    expect(describe({ field: "cooldown", value: 2700n })).toBe("set cooldown to 45 min");
    expect(describe({ field: "paused", value: true })).toBe("pause");
  });
});
