import { createPublicClient, http, parseAbi, type Address } from "viem";
import { DEPLOY_BLOCK, hsk, LOG, logAbi, UPSTREAM, VAULT, vaultAbi } from "./chain";
import { UA } from "./proxy";
import { modelLabel } from "./verify";

const CHUNK = 4000n;
const EVENTS = ["PredictionCommitted", "PredictionResolved", "PredictionRevealed", "PredictionVoid", "Abstained"];
const eventAbi = logAbi.filter((x) => x.type === "event" && EVENTS.includes(x.name));
const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)"]);

const client = createPublicClient({ chain: hsk, transport: http(UPSTREAM, { fetchOptions: { headers: { "user-agent": UA } } }) });

export type Call = {
  id: number;
  dir: 0 | 1;
  pBps: number;
  horizon: number;
  k: number;
  baseTick: number;
  at: number;
  block: number;
  tx: string;
  predHash: string;
  status: "open" | "hit" | "miss" | "void";
  endTick?: number;
  brier?: number;
  model?: string;
};

export type Abstain = { at: number; reason: number; block: number; tx: string };

export type Board = { committed: number; resolved: number; void: number; abstained: number; hits: number; sumBrier1e8: number };

export type Vault = {
  paused: boolean;
  usdt: number;
  spot: number;
  ref: number;
  refTs: number;
  tradesToday: number;
  lossToday: number;
  lastTradeAt: number;
  params: { tradeUsdt: number; cooldown: number; minPBps: number; stopTicks: number; maxSlipBps: number; maxTwapDevTicks: number; maxRefDevBps: number; refMaxAge: number; dailyLossCap: number; maxTrades: number };
  position: { open: boolean; predId: number; usdtIn: number; entryTick: number; closeAfter: number };
};

export type Feed = { block: number; board: Board | null; calls: Call[]; abstains: Abstain[]; vault: Vault | null; error?: string };

type Ev = { eventName: string; args: Record<string, any>; blockNumber: bigint; transactionHash: string };

const n = (v: unknown) => Number(v as bigint);

async function events(head: bigint) {
  const out: Ev[] = [];
  for (let from = DEPLOY_BLOCK; from <= head; from += CHUNK) {
    const to = from + CHUNK - 1n < head ? from + CHUNK - 1n : head;
    out.push(...((await client.getContractEvents({ address: LOG!, abi: eventAbi, fromBlock: from, toBlock: to })) as unknown as Ev[]));
  }
  return out;
}

function build(evs: Ev[]) {
  const calls = new Map<number, Call>();
  const abstains: Abstain[] = [];
  for (const e of evs) {
    const a = e.args;
    if (e.eventName === "PredictionCommitted")
      calls.set(n(a.id), {
        id: n(a.id),
        dir: Number(a.dir) as 0 | 1,
        pBps: Number(a.pBps),
        horizon: Number(a.horizon),
        k: Number(a.thresholdTicks),
        baseTick: Number(a.baseTick),
        at: Number(a.committedAt),
        block: Number(e.blockNumber),
        tx: e.transactionHash,
        predHash: a.predHash,
        status: "open",
      });
    else if (e.eventName === "Abstained") abstains.push({ at: Number(a.at), reason: Number(a.reason), block: Number(e.blockNumber), tx: e.transactionHash });
    else {
      const c = calls.get(n(a.id));
      if (!c) continue;
      if (e.eventName === "PredictionResolved") Object.assign(c, { status: a.outcome ? "hit" : "miss", endTick: Number(a.endTick), brier: Number(a.brier1e8) / 1e8 });
      else if (e.eventName === "PredictionVoid") c.status = "void";
      else c.model = modelLabel(a.modelHash);
    }
  }
  return { calls: [...calls.values()].sort((x, y) => x.id - y.id), abstains };
}

async function vault(): Promise<Vault | null> {
  const address = VAULT;
  if (!address) return null;
  const read = (functionName: string) => client.readContract({ address, abi: vaultAbi, functionName }) as Promise<any>;
  const [paused, spot, ref, refTs, tradesToday, lossToday, lastTradeAt, p, pos, usdtAddr] = await Promise.all(
    ["paused", "currentSpot1e6", "refPrice1e6", "refTs", "tradesToday", "lossToday", "lastTradeAt", "params", "position", "usdt"].map(read),
  );
  const usdt = await client.readContract({ address: usdtAddr as Address, abi: erc20, functionName: "balanceOf", args: [address] });
  return {
    paused,
    usdt: n(usdt) / 1e6,
    spot: n(spot) / 1e6,
    ref: n(ref) / 1e6,
    refTs: Number(refTs),
    tradesToday: Number(tradesToday),
    lossToday: n(lossToday) / 1e6,
    lastTradeAt: Number(lastTradeAt),
    params: {
      tradeUsdt: n(p[0]) / 1e6,
      cooldown: Number(p[1]),
      minPBps: Number(p[2]),
      stopTicks: Number(p[3]),
      maxSlipBps: Number(p[4]),
      maxTwapDevTicks: Number(p[5]),
      maxRefDevBps: Number(p[6]),
      refMaxAge: Number(p[7]),
      dailyLossCap: n(p[8]) / 1e6,
      maxTrades: Number(p[9]),
    },
    position: { open: pos[0], predId: n(pos[1]), usdtIn: n(pos[3]) / 1e6, entryTick: Number(pos[4]), closeAfter: Number(pos[6]) },
  };
}

export async function feed(): Promise<Feed> {
  if (!LOG) return { block: 0, board: null, calls: [], abstains: [], vault: null };
  try {
    const head = await client.getBlockNumber();
    const [evs, s, v] = await Promise.all([
      events(head),
      client.readContract({ address: LOG, abi: logAbi, functionName: "scoreboard", blockNumber: head }) as Promise<readonly bigint[]>,
      vault().catch(() => null),
    ]);
    const board = { committed: n(s[0]), resolved: n(s[1]), void: n(s[2]), abstained: n(s[3]), hits: n(s[4]), sumBrier1e8: n(s[5]) };
    return { block: Number(head), board, ...build(evs), vault: v };
  } catch (e) {
    return { block: 0, board: null, calls: [], abstains: [], vault: null, error: (e as { shortMessage?: string }).shortMessage ?? String(e) };
  }
}

export const REASONS: Record<number, string> = { 1: "gap under 10 bps", 2: "inside the abstain band", 3: "features unavailable", 4: "news risk event (Firecrawl + Laya)" };
