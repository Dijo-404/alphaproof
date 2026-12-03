import { BaseError, ContractFunctionRevertedError, encodeFunctionData, formatUnits, maxUint256, parseUnits, type Abi, type Address, type Hex } from "viem";
import { DEPLOY_BLOCK, KEEPER, LIVE, LOG, VAULT, client, logAbi, vaultAbi } from "./chain";
import { KEYS, describe, parseSet, tighten, type Change, type Params } from "./risk";

export type Tag = "LIVE" | "SIMULATED" | "INFO" | "NOT LIVE YET" | "REFUSED";
export type Tx = { to: Address; data: Hex; owner: Address; field: Change["field"] };
export type Answer = { tag: Tag; text: string; tx?: Tx };
export type Intent =
  | { kind: "status" | "last" | "limits" | "risk" | "position" | "pnl" | "withdraw" | "help" | "unknown" }
  | { kind: "buy"; usdt: string }
  | { kind: "set"; change: Change };

export const QUICK = ["status", "last prediction", "limits", "risk", "position", "pnl", "set cap 3", "pause", "unpause", "buy 50 usdt", "buy 5 usdt", "withdraw everything"];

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
  "Commands: status, last prediction, limits, risk, position, pnl, buy N usdt, withdraw everything. Risk (tighten-only): set cap N, set cooldown N min, set min p N%, set stop N ticks, set slippage N%, set twap N ticks, set ref N%, set ref age N s, set loss cap N, set trades N, pause. Buys and withdraw are simulated from the keeper; risk changes are simulated from the owner and sent only if the owner signs in the wallet.";

export function parse(input: string): Intent {
  const s = input.trim().toLowerCase().replace(/\s+/g, " ");
  const buy = s.match(/^buy (\d+(?:\.\d{1,6})?)(?: usdt)?$/);
  if (buy) return { kind: "buy", usdt: buy[1] };
  if (["status", "score", "brier"].includes(s)) return { kind: "status" };
  if (["last prediction", "last", "why"].includes(s)) return { kind: "last" };
  if (["limits", "params", "rules"].includes(s)) return { kind: "limits" };
  if (s === "risk") return { kind: "risk" };
  if (s === "position") return { kind: "position" };
  if (["pnl", "p&l", "trades"].includes(s)) return { kind: "pnl" };
  const change = s === "pause" || s === "unpause" ? ({ field: "paused", value: s === "pause" } as const) : parseSet(s);
  if (change) return { kind: "set", change };
  if (s === "withdraw everything" || s === "withdraw") return { kind: "withdraw" };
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

async function simulate(functionName: "buy" | "withdraw" | "pause" | "setParams", args: readonly unknown[], vault: Address, from: Address) {
  try {
    await client.simulateContract({ address: vault, abi: simAbi, functionName, args, account: from });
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

export async function recheck(q: string, tx: Tx): Promise<string | null> {
  const again = await answer(q);
  return again.tx?.data === tx.data && again.tx.owner === tx.owner ? null : `Not sent: the vault changed since this reply. Now: ${again.text}`;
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

  const vault = VAULT;
  const read = <T,>(functionName: string) => client.readContract({ address: vault, abi: vaultAbi, functionName }) as Promise<T>;
  const params = async () => {
    const p = await read<readonly (bigint | number)[]>("params");
    return Object.fromEntries(KEYS.map((k, i) => [k, BigInt(p[i])])) as Params;
  };

  if (intent.kind === "set") {
    const [cur, paused, owner] = await Promise.all([params(), read<boolean>("paused"), read<Address>("owner")]);
    const what = describe(intent.change);
    const field = intent.change.field;
    const rule = tighten(cur, paused, intent.change);
    if (rule) return { tag: "REFUSED", text: `${what}: REFUSED: ${field}: ${rule}.` };
    const call = field === "paused" ? ({ functionName: "pause", args: [] } as const) : ({ functionName: "setParams", args: [{ ...cur, [field]: intent.change.value }] } as const);
    const sim = await simulate(call.functionName, call.args, vault, owner);
    const tx = sim.startsWith("would ACCEPT") ? { to: vault, data: encodeFunctionData({ abi: vaultAbi, ...call }), owner, field } : undefined;
    return { tag: "SIMULATED", text: `${what} from the owner ${owner}: ${sim}`, tx };
  }

  if (intent.kind === "pnl") {
    if (!DEPLOY_BLOCK) return notLive("Vault deploy block");
    const head = await client.getBlockNumber();
    const abi = vaultAbi.filter((x) => x.type === "event" && ["TradeExecuted", "PositionClosed"].includes(x.name));
    const evs: { eventName: string; args: Record<string, any>; blockNumber: bigint }[] = [];
    for (let from = DEPLOY_BLOCK; from <= head; from += 4000n) {
      const to = from + 3999n < head ? from + 3999n : head;
      evs.push(...((await client.getContractEvents({ address: vault, abi, fromBlock: from, toBlock: to })) as unknown as typeof evs));
    }
    const trades = evs.filter((e) => e.eventName === "TradeExecuted").length;
    const closed = evs.filter((e) => e.eventName === "PositionClosed");
    if (!evs.length) return { tag: "LIVE", text: `0 trades, ${LIVE}. No TradeExecuted or PositionClosed events on chain yet.` };
    const sum = closed.reduce((t, e) => t + BigInt(e.args.pnlUsdt), 0n);
    const list = evs.slice(-8).map((e) =>
      e.eventName === "PositionClosed"
        ? `Block ${e.blockNumber} close #${e.args.predId} (${["", "horizon", "stop", "manual"][Number(e.args.reason)] || `reason ${e.args.reason}`}) out ${usd(e.args.usdtOut)} USDT for P&L ${usd(e.args.pnlUsdt)} USDT.`
        : `Block ${e.blockNumber} ${Number(e.args.side) === 0 ? `buy #${e.args.predId} ${usd(e.args.amountIn)} USDT for ${formatUnits(e.args.amountOut, 18)} WHSK` : `sell #${e.args.predId} ${formatUnits(e.args.amountIn, 18)} WHSK for ${usd(e.args.amountOut)} USDT`}.`,
    );
    return { tag: "LIVE", text: `${trades} trades, ${closed.length} closed, summed P&L ${usd(sum)} USDT (${LIVE}). ${list.join(" ")}` };
  }

  if (intent.kind === "limits" || intent.kind === "risk") {
    const [p, hard] = await Promise.all([read<readonly (bigint | number)[]>("params"), read<bigint>("HARD_MAX_TRADE_USDT")]);
    const [tradeUsdt, cooldown, minPBps, stopTicks, maxSlipBps, maxTwapDevTicks, maxRefDevBps, refMaxAge, dailyLossCap, maxTrades] = p;
    return {
      tag: "LIVE",
      text: `Max ${usd(BigInt(tradeUsdt))} USDT per trade (hard cap ${usd(hard)} USDT, fixed at deploy). Cooldown ${Number(cooldown) / 60} min. Min p ${pct(minPBps)}. Stop ${stopTicks} ticks below entry. Max slippage ${pct(maxSlipBps)}. Max spot vs TWAP ${maxTwapDevTicks} ticks. Max pool vs reference ${pct(maxRefDevBps)}, reference max age ${refMaxAge} s. Daily loss cap ${BigInt(dailyLossCap) === 0n ? "off" : `${usd(BigInt(dailyLossCap))} USDT`}. Max ${maxTrades} trades per day.${intent.kind === "risk" ? ` Paused ${(await read<boolean>("paused")) ? "YES" : "NO"}. Tighten-only, the console accepts only stricter values and never unpauses.` : ""}`,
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

  const token = (await client.readContract({ address: VAULT, abi: vaultAbi, functionName: "usdt" })) as Address;
  return { tag: "SIMULATED", text: `withdraw(USDT, all) from the keeper: ${await simulate("withdraw", [token, KEEPER, maxUint256], VAULT, KEEPER)}` };
}
