import { parseAbi, type Hash } from "viem";
import { client, logAbi, LOG, POOL, DEPLOY_BLOCK, V0_HASH, V1_HASH } from "./chain";

export const CHUNK = 4000n;
export const WINDOW = 600;
export const DEEP = 10;
export const EVENTS = ["PredictionCommitted", "PredictionResolved", "PredictionRevealed", "PredictionVoid"];
const eventAbi = logAbi.filter((x) => x.type === "event" && EVENTS.includes(x.name));

const poolAbi = parseAbi([
  "function observe(uint32[] secondsAgos) view returns (int56[] tickCumulatives, uint160[] secondsPerLiquidityCumulativeX128s)",
]);

export type Log = { eventName: string; args: Record<string, any>; blockNumber: bigint; transactionHash: Hash };

export type Deep = "pass" | "fail" | "skipped" | "not run";

export type Row = {
  id: bigint;
  tx: Hash;
  dir: number;
  pBps: number;
  k: number;
  baseTick: number;
  endTs: number;
  model: string;
  status: "open" | "resolved" | "void";
  endTick?: number;
  outcome?: boolean;
  brier1e8?: number;
  hit?: boolean;
  brier?: number;
  outcomeOk?: boolean;
  brierOk?: boolean;
  resolveBlock?: bigint;
  deep: Deep;
  deepNote?: string;
};

export type Totals = { committed: number; resolved: number; void: number; hits: number; sumBrier1e8: number };

export type Report = {
  block: bigint;
  rows: Row[];
  mine: Totals;
  board: Totals;
  match: boolean;
  climatology: number | null;
  deepNote?: string;
};

export const isHit = (dir: number, baseTick: number, endTick: number, k: number) =>
  dir === 0 ? endTick - baseTick > k : baseTick - endTick > k;

export const brier = (pBps: number, o: boolean) => (pBps - (o ? 10000 : 0)) ** 2;

export function meanTick(delta: bigint, window = WINDOW) {
  const w = BigInt(window);
  let t = delta / w;
  if (delta < 0n && delta % w !== 0n) t--;
  return Number(t);
}

export function modelLabel(hash?: string) {
  const h = hash?.toLowerCase();
  if (h && h === V0_HASH?.toLowerCase()) return "v0 BASELINE";
  if (h && h === V1_HASH?.toLowerCase()) return "v1";
  return "not revealed";
}

export const climatology = (t: Totals) => (t.resolved ? (t.hits * (t.resolved - t.hits)) / t.resolved ** 2 : null);

export function recompute(logs: Log[]) {
  const rows = new Map<bigint, Row>();
  const orphans: bigint[] = [];
  for (const { eventName, args, blockNumber, transactionHash } of logs) {
    if (!EVENTS.includes(eventName)) continue;
    if (eventName === "PredictionCommitted") {
      rows.set(args.id, {
        id: args.id,
        tx: transactionHash,
        dir: Number(args.dir),
        pBps: Number(args.pBps),
        k: Number(args.thresholdTicks),
        baseTick: Number(args.baseTick),
        endTs: Number(args.committedAt) + Number(args.horizon),
        model: "not revealed",
        status: "open",
        deep: "not run",
      });
      continue;
    }
    const r = rows.get(args.id);
    if (!r) {
      if (eventName !== "PredictionRevealed") orphans.push(args.id);
      continue;
    }
    if (eventName === "PredictionRevealed") r.model = modelLabel(args.modelHash);
    if (eventName === "PredictionVoid") r.status = "void";
    if (eventName === "PredictionResolved") {
      r.status = "resolved";
      r.endTick = Number(args.endTick);
      r.outcome = args.outcome;
      r.brier1e8 = Number(args.brier1e8);
      r.resolveBlock = blockNumber;
      r.hit = isHit(r.dir, r.baseTick, r.endTick, r.k);
      r.brier = brier(r.pBps, r.hit);
      r.outcomeOk = r.hit === r.outcome;
      r.brierOk = r.brier === r.brier1e8;
    }
  }
  const list = [...rows.values()];
  const done = list.filter((r) => r.status === "resolved");
  const mine: Totals = {
    committed: list.length,
    resolved: done.length,
    void: list.filter((r) => r.status === "void").length,
    hits: done.filter((r) => r.hit).length,
    sumBrier1e8: done.reduce((s, r) => s + r.brier!, 0),
  };
  return { rows: list, mine, orphans };
}

export const sameTotals = (a: Totals, b: Totals) =>
  a.committed === b.committed &&
  a.resolved === b.resolved &&
  a.void === b.void &&
  a.hits === b.hits &&
  a.sumBrier1e8 === b.sumBrier1e8;

export const rowsOk = (rows: Row[]) =>
  rows.every((r) => r.status !== "resolved" || (r.outcomeOk && r.brierOk && r.deep !== "fail"));

async function deepCheck(rows: Row[]) {
  const last = rows.filter((r) => r.status === "resolved").sort((a, b) => Number(a.resolveBlock! - b.resolveBlock!)).slice(-DEEP);
  let note: string | undefined;
  for (const r of last) {
    try {
      const { timestamp } = await client.getBlock({ blockNumber: r.resolveBlock! });
      // the contract reads the window ending at committedAt + horizon, which is 0 s ago only when resolved on time
      const endAgo = Number(timestamp) - r.endTs;
      const [cum] = await client.readContract({
        address: POOL,
        abi: poolAbi,
        functionName: "observe",
        args: [[endAgo + WINDOW, endAgo]],
        blockNumber: r.resolveBlock,
      });
      r.deep = meanTick(cum[1] - cum[0]) === r.endTick ? "pass" : "fail";
    } catch (e) {
      r.deep = "skipped";
      r.deepNote = (e as { shortMessage?: string }).shortMessage ?? String(e);
      note ??= `Deep check could not run: ${r.deepNote}`;
    }
  }
  return note;
}

export async function run(): Promise<Report> {
  if (!LOG) throw new Error("NEXT_PUBLIC_LOG_ADDRESS is not set");
  const block = await client.getBlockNumber();
  const logs: Log[] = [];
  for (let from = DEPLOY_BLOCK; from <= block; from += CHUNK) {
    const to = from + CHUNK - 1n < block ? from + CHUNK - 1n : block;
    const part = await client.getContractEvents({ address: LOG, abi: eventAbi, fromBlock: from, toBlock: to });
    logs.push(...(part as unknown as Log[]));
  }
  const { rows, mine, orphans } = recompute(logs);
  const deepNote = await deepCheck(rows);
  const s = (await client.readContract({ address: LOG, abi: logAbi, functionName: "scoreboard", blockNumber: block })) as readonly bigint[];
  const board: Totals = {
    committed: Number(s[0]),
    resolved: Number(s[1]),
    void: Number(s[2]),
    hits: Number(s[4]),
    sumBrier1e8: Number(s[5]),
  };
  return {
    block,
    rows,
    mine,
    board,
    match: !orphans.length && sameTotals(mine, board) && rowsOk(rows),
    climatology: climatology(mine),
    deepNote,
  };
}
