import { BaseError, ContractFunctionRevertedError, formatUnits, maxUint256, parseUnits, type Abi, type Address } from "viem";
import { KEEPER, LOG, VAULT, client, logAbi, vaultAbi } from "./chain";

export type Tag = "LIVE" | "SIMULATED" | "INFO" | "NOT LIVE YET";
export type Answer = { tag: Tag; text: string };
export type Intent =
  | { kind: "status" | "last" | "limits" | "position" | "withdraw" | "pause" | "help" | "unknown" }
  | { kind: "buy"; usdt: string };

export const QUICK = ["status", "last prediction", "limits", "buy 50 usdt", "buy 5 usdt", "withdraw everything"];

export const REASONS: Record<string, string> = {
  NotKeeper: "only the keeper address may call this",
  OverTradeCap: "the amount is zero or above the per-trade cap (params or the hard cap fixed at deploy)",
  Cooldown: "the vault traded too recently; the cooldown has not passed",
  DailyLossCap: "today's loss cap is used up; no more buys until tomorrow (UTC)",
  TooManyTrades: "the maximum number of trades for today is reached",
  PositionOpen: "a position is already open; the vault holds one at a time",
  NoPosition: "there is no open position",
  PredNotFresh: "the latest prediction is older than 5 minutes",
  PredNotOpen: "the latest prediction is already resolved or void",
  PredNotUp: "the latest prediction does not call UP, so the vault will not buy",
  PredBelowMinP: "the latest prediction's probability is below the vault's minimum",
  PredictorNotAllowed: "the prediction came from an address that is not an allowed predictor",
  TwapDeviation: "spot price is too far from the 10-minute TWAP (possible manipulation)",
  RefStale: "the reference price is missing or too old",
  RefDeviation: "pool price is too far from the reference price",
  PostTradeDeviation: "the swap would move the pool price too much",
  OverHardLimit: "the value is above a hard limit fixed at deploy",
  BadRef: "the reference price is zero or in the future",
  StopNotHit: "the price has not fallen to the stop level",
  RenounceDisabled: "ownership cannot be renounced",
  NotPredictor: "only an allowed predictor may commit",
  BadHorizon: "the horizon is outside 15 minutes to 24 hours",
  BadProbability: "the probability is above 100%",
  BadThreshold: "the threshold must be above zero ticks",
  NotOpen: "the prediction is not open",
  TooEarly: "the horizon has not passed yet",
  HashMismatch: "the revealed data does not match the committed hash",
  UnknownId: "no prediction with that id exists yet",
  OwnableUnauthorizedAccount: "only the owner can do that; the agent cannot",
  OwnableInvalidOwner: "that owner address is not valid",
  EnforcedPause: "the vault is paused by the owner",
  ExpectedPause: "the vault is not paused",
  ReentrancyGuardReentrantCall: "a re-entrant call was blocked",
  SafeERC20FailedOperation: "a token transfer failed",
  "Too little received": "the swap fill is worse than the reference price minus the max slippage",
};

export const HELP =
  "Commands: status, last prediction, limits, position, buy N usdt, withdraw everything, pause. Buys and admin actions are simulated from the keeper address; nothing is sent.";

export function parse(input: string): Intent {
  const s = input.trim().toLowerCase().replace(/\s+/g, " ");
  const buy = s.match(/^buy (\d+(?:\.\d{1,6})?)(?: usdt)?$/);
  if (buy) return { kind: "buy", usdt: buy[1] };
  if (["status", "score", "brier"].includes(s)) return { kind: "status" };
  if (["last prediction", "last", "why"].includes(s)) return { kind: "last" };
  if (["limits", "params", "rules"].includes(s)) return { kind: "limits" };
  if (s === "position") return { kind: "position" };
  if (s === "withdraw everything" || s === "withdraw") return { kind: "withdraw" };
  if (s === "pause") return { kind: "pause" };
  if (s === "help" || s === "?") return { kind: "help" };
  return { kind: "unknown" };
}

export function refusal(err: unknown): string {
  const reverted = err instanceof BaseError ? err.walk((e) => e instanceof ContractFunctionRevertedError) : null;
  if (reverted instanceof ContractFunctionRevertedError) {
    const name = reverted.data?.errorName ?? reverted.signature;
    const reason = reverted.reason?.replace(/\.$/, "");
    if (name && REASONS[name]) return `REFUSED: ${name}: ${REASONS[name]}.`;
    if (reason) return `REFUSED: ${name ?? "revert"}: ${reason}${REASONS[reason] ? `, ${REASONS[reason]}` : ""}.`;
    if (name) return `REFUSED: ${name}: no plain-English reason on file.`;
  }
  return `Could not simulate: ${err instanceof BaseError ? err.shortMessage : String(err)}`;
}

const simAbi = [...vaultAbi, ...logAbi.filter((x) => x.type === "error")] as Abi;
const usd = (v: bigint) => formatUnits(v, 6);
const pct = (bps: number | bigint) => `${Number(bps) / 100}%`;
const notLive = (what: string): Answer => ({ tag: "NOT LIVE YET", text: `${what} is not deployed or not configured yet.` });

async function simulate(functionName: "buy" | "withdraw" | "pause", args: readonly unknown[], vault: Address, keeper: Address) {
  try {
    await client.simulateContract({ address: vault, abi: simAbi, functionName, args, account: keeper });
    return "would ACCEPT, nothing sent.";
  } catch (e) {
    return refusal(e);
  }
}

export async function answer(input: string): Promise<Answer> {
  const intent = parse(input);
  if (intent.kind === "help") return { tag: "INFO", text: HELP };
  if (intent.kind === "unknown") return { tag: "INFO", text: "Type help" };
  try {
    return await run(intent);
  } catch (e) {
    return { tag: "INFO", text: `Chain read failed: ${e instanceof BaseError ? e.shortMessage : String(e)}` };
  }
}

async function run(intent: Intent): Promise<Answer> {
  if (intent.kind === "status") {
    if (!LOG) return notLive("PredictionLog");
    const [committed, resolved, nVoid, abstained, hits, sumBrier] = (await client.readContract({
      address: LOG,
      abi: logAbi,
      functionName: "scoreboard",
    })) as readonly bigint[];
    const head = `committed ${committed}, resolved ${resolved}, void ${nVoid}, abstained ${abstained}.`;
    if (resolved === 0n) return { tag: "LIVE", text: `${head} No resolved predictions yet.` };
    const rate = ((Number(hits) / Number(resolved)) * 100).toFixed(1);
    const brier = (Number(sumBrier) / Number(resolved) / 1e8).toFixed(4);
    return { tag: "LIVE", text: `${head} Hit rate ${rate}% (${hits}/${resolved}), mean Brier ${brier}. Small sample, not evidence of skill.` };
  }

  if (intent.kind === "last") {
    if (!LOG) return notLive("PredictionLog");
    const n = (await client.readContract({ address: LOG, abi: logAbi, functionName: "count" })) as bigint;
    if (n === 0n) return { tag: "LIVE", text: "No predictions committed yet." };
    const p = (await client.readContract({ address: LOG, abi: logAbi, functionName: "getPrediction", args: [n - 1n] })) as {
      committedAt: number;
      horizon: number;
      pBps: number;
      dir: number;
      thresholdTicks: number;
      baseTick: number;
      status: number;
      outcome: boolean;
      brier1e8: number;
    };
    const status = ["OPEN", "RESOLVED", "VOID"][p.status];
    const result = p.status === 1 ? ` Outcome ${p.outcome ? "hit" : "miss"}, Brier ${(p.brier1e8 / 1e8).toFixed(4)}.` : "";
    return {
      tag: "LIVE",
      text: `#${n - 1n}: ${p.dir === 0 ? "UP" : "DOWN"}: 10-min TWAP tick at +${p.horizon / 60} min more than ${p.thresholdTicks} ticks ${p.dir === 0 ? "above" : "below"} base tick ${p.baseTick}, p = ${pct(p.pBps)}. Committed ${new Date(Number(p.committedAt) * 1000).toISOString()}. Status ${status}.${result}`,
    };
  }

  if (!VAULT) return notLive("AgentVault");

  if (intent.kind === "limits") {
    const [p, hard] = await Promise.all([
      client.readContract({ address: VAULT, abi: vaultAbi, functionName: "params" }) as Promise<readonly (bigint | number)[]>,
      client.readContract({ address: VAULT, abi: vaultAbi, functionName: "HARD_MAX_TRADE_USDT" }) as Promise<bigint>,
    ]);
    const [tradeUsdt, cooldown, minPBps, stopTicks, maxSlipBps, maxTwapDevTicks, maxRefDevBps, refMaxAge, dailyLossCap, maxTrades] = p;
    return {
      tag: "LIVE",
      text: `Max ${usd(BigInt(tradeUsdt))} USDT per trade (hard cap ${usd(hard)} USDT, fixed at deploy). Cooldown ${Number(cooldown) / 60} min. Min p ${pct(minPBps)}. Stop ${stopTicks} ticks below entry. Max slippage ${pct(maxSlipBps)}. Max spot vs TWAP ${maxTwapDevTicks} ticks. Max pool vs reference ${pct(maxRefDevBps)}, reference max age ${refMaxAge} s. Daily loss cap ${BigInt(dailyLossCap) === 0n ? "off" : `${usd(BigInt(dailyLossCap))} USDT`}. Max ${maxTrades} trades per day.`,
    };
  }

  if (intent.kind === "position") {
    const [open, predId, whsk, usdtIn, entryTick, openedAt, closeAfter] = (await client.readContract({
      address: VAULT,
      abi: vaultAbi,
      functionName: "position",
    })) as readonly [boolean, bigint, bigint, bigint, number, number, number];
    if (!open) return { tag: "LIVE", text: "No open position." };
    const at = (t: number) => new Date(t * 1000).toISOString();
    return {
      tag: "LIVE",
      text: `Open for prediction #${predId}: ${formatUnits(whsk, 18)} WHSK bought with ${usd(usdtIn)} USDT at TWAP tick ${entryTick}. Opened ${at(openedAt)}, closes after ${at(closeAfter)}.`,
    };
  }

  if (!KEEPER) return notLive("Keeper address");

  if (intent.kind === "buy") {
    if (!LOG) return notLive("PredictionLog");
    const amount = parseUnits(intent.usdt, 6);
    const n = (await client.readContract({ address: LOG, abi: logAbi, functionName: "count" })) as bigint;
    const id = n > 0n ? n - 1n : 0n;
    return { tag: "SIMULATED", text: `buy(#${id}, ${usd(amount)} USDT) from the keeper: ${await simulate("buy", [id, amount], VAULT, KEEPER)}` };
  }

  if (intent.kind === "withdraw") {
    const token = (await client.readContract({ address: VAULT, abi: vaultAbi, functionName: "usdt" })) as Address;
    return { tag: "SIMULATED", text: `withdraw(USDT, all) from the keeper: ${await simulate("withdraw", [token, KEEPER, maxUint256], VAULT, KEEPER)}` };
  }

  return { tag: "SIMULATED", text: `pause() from the keeper: ${await simulate("pause", [], VAULT, KEEPER)}` };
}
