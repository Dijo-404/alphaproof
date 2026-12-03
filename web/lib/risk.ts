import { formatUnits } from "viem";

export const KEYS = ["tradeUsdt", "cooldown", "minPBps", "stopTicks", "maxSlipBps", "maxTwapDevTicks", "maxRefDevBps", "refMaxAge", "dailyLossCapUsdt", "maxTradesPerDay"] as const;
export type Field = (typeof KEYS)[number];
export type Params = Record<Field, bigint>;
export type Change = { field: Field; value: bigint } | { field: "paused"; value: boolean };

type Rule = { name: string; show: (v: bigint) => string; up?: true; min?: bigint; max?: bigint; off?: true };

const usd = (v: bigint) => `${formatUnits(v, 6)} USDT`;
const pct = (v: bigint) => `${formatUnits(v, 2)}%`;
const ticks = (v: bigint) => `${v} ticks`;

export const RULES: Record<Field, Rule> = {
  tradeUsdt: { name: "per-trade cap", show: usd },
  cooldown: { name: "cooldown", show: (v) => `${Number(v) / 60} min`, up: true, max: 2n ** 32n - 1n },
  minPBps: { name: "min p", show: pct, up: true, max: 10_000n },
  stopTicks: { name: "stop", show: ticks, min: 1n },
  maxSlipBps: { name: "max slippage", show: pct },
  maxTwapDevTicks: { name: "max spot vs TWAP", show: ticks },
  maxRefDevBps: { name: "max pool vs reference", show: pct },
  refMaxAge: { name: "reference max age", show: (v) => `${v} s`, min: 30n },
  dailyLossCapUsdt: { name: "daily loss cap", show: (v) => (v === 0n ? "off" : usd(v)), off: true },
  maxTradesPerDay: { name: "trades per day", show: String, min: 1n },
};

const WORDS: Record<string, [Field, number, bigint, string]> = {
  trade: ["tradeUsdt", 6, 1n, "usdt"],
  cap: ["tradeUsdt", 6, 1n, "usdt"],
  cooldown: ["cooldown", 0, 60n, "min"],
  "min p": ["minPBps", 2, 1n, "%"],
  stop: ["stopTicks", 0, 1n, "ticks"],
  slippage: ["maxSlipBps", 2, 1n, "%"],
  twap: ["maxTwapDevTicks", 0, 1n, "ticks"],
  ref: ["maxRefDevBps", 2, 1n, "%"],
  "ref age": ["refMaxAge", 0, 1n, "s"],
  "loss cap": ["dailyLossCapUsdt", 6, 1n, "usdt"],
  trades: ["maxTradesPerDay", 0, 1n, ""],
};

export function parseSet(s: string): Change | null {
  const m = s.match(/^set (trade|cap|cooldown|min p|stop|slippage|twap|ref age|ref|loss cap|trades) (\d{1,30})(?:\.(\d+))? ?(usdt|min|%|ticks|s)?$/);
  if (!m) return null;
  const [field, decimals, mul, unit] = WORDS[m[1]];
  const frac = m[3] ?? "";
  if (frac.length > decimals || (m[4] && m[4] !== unit)) return null;
  return { field, value: BigInt(m[2] + frac.padEnd(decimals, "0")) * mul };
}

export const describe = (c: Change) => (c.field === "paused" ? (c.value ? "pause" : "unpause") : `set ${RULES[c.field].name} to ${RULES[c.field].show(c.value)}`);

export function tighten(cur: Params, paused: boolean, c: Change): string | null {
  if (c.field === "paused") {
    if (!c.value) return "tighten-only, unpause loosens risk so the console never sends it; the owner unpauses outside the console";
    return paused ? "no change, the vault is already paused" : null;
  }
  const r = RULES[c.field];
  const now = cur[c.field];
  const v = c.value;
  if (v === now) return `no change, the ${r.name} is already ${r.show(now)}`;
  if (r.min !== undefined && v < r.min) return `the ${r.name} cannot go below ${r.show(r.min)}`;
  if (r.max !== undefined && v > r.max) return `the ${r.name} cannot go above ${r.show(r.max)}`;
  if (r.off && v === 0n) return `tighten-only, 0 turns the ${r.name} off`;
  if (r.off && now === 0n) return null;
  if (r.up ? v < now : v > now) return `tighten-only, the ${r.name} may only go ${r.up ? "up" : "down"} from ${r.show(now)}`;
  return null;
}
