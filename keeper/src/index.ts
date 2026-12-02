import { randomBytes } from "node:crypto";
import { appendFileSync } from "node:fs";
import {
  BaseError,
  ContractFunctionRevertedError,
  bytesToBigInt,
  parseEventLogs,
  type Abi,
  type Address,
  type Hex,
  type TransactionReceipt,
} from "viem";
import { account, cfg, logAbi, pub, vaultAbi, wallet } from "./config.js";
import { cexCandles, poolTwapGrid } from "./data.js";
import { liveFeatures } from "./features.js";
import { DIR, featuresHash, predHash } from "./hash.js";
import { loadModel } from "./model.js";
import type { Features } from "./types.js";

const evidence = new URL("../../evidence/", import.meta.url);
const RESOLVE_GRACE = 15n;
let cursor = 0n;

function log(msg: string) {
  const line = `${new Date().toISOString()} ${msg}`;
  console.log(line);
  if (!cfg.dryRun) appendFileSync(new URL("keeper.log", evidence), line + "\n");
}

function record(row: object) {
  appendFileSync(new URL("commits.jsonl", evidence), JSON.stringify(row) + "\n");
}

function errorName(e: unknown): string {
  if (e instanceof BaseError) {
    const r = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (r instanceof ContractFunctionRevertedError) return r.data?.errorName ?? r.reason ?? r.shortMessage;
    return e.shortMessage;
  }
  return e instanceof Error ? e.message : String(e);
}

async function send(address: Address, abi: Abi, functionName: string, args: unknown[]): Promise<TransactionReceipt | undefined> {
  if (cfg.dryRun || !wallet || !account) {
    log(`dry ${functionName}(${args.map(String).join(", ")})`);
    return undefined;
  }
  const { request } = await pub.simulateContract({ account, address, abi, functionName, args });
  const hash = await wallet.writeContract(request);
  const receipt = await pub.waitForTransactionReceipt({ hash });
  log(`${functionName} tx ${hash} status ${receipt.status} gasUsed ${receipt.gasUsed}`);
  if (receipt.status !== "success") throw new Error(`${functionName} reverted in ${hash}`);
  return receipt;
}

async function features(): Promise<Features | null> {
  try {
    const [candles, grid] = await Promise.all([cexCandles("5m", 20), poolTwapGrid()]);
    return liveFeatures(candles, grid, grid[grid.length - 1].ts);
  } catch (e) {
    // an unfinished stub is a bug, not stale data
    if (e instanceof Error && e.message === "todo") throw e;
    log(`features failed: ${errorName(e)}`);
    return null;
  }
}

async function postRef() {
  if (!cfg.vault) return;
  const [c] = (await cexCandles("1m", 1)).slice(-1);
  await send(cfg.vault, vaultAbi, "postRef", [BigInt(Math.round(c.close * 1e6)), BigInt(Math.floor(c.openMs / 1000))]);
}

async function buy(id: bigint) {
  if (!cfg.vault) return;
  await postRef();
  const params = (await pub.readContract({ address: cfg.vault, abi: vaultAbi, functionName: "params" })) as readonly unknown[];
  const tradeUsdt = params[0] as bigint;
  if (cfg.dryRun || !account) {
    log(`dry buy(${id}, ${tradeUsdt})`);
    return;
  }
  try {
    await pub.simulateContract({ account, address: cfg.vault, abi: vaultAbi, functionName: "buy", args: [id, tradeUsdt] });
  } catch (e) {
    log(`buy refused (simulation) ${errorName(e)} predId ${id}`);
    return;
  }
  await send(cfg.vault, vaultAbi, "buy", [id, tradeUsdt]);
}

async function cycle() {
  const f = await features();
  const fh = featuresHash(f);
  log(`features ${JSON.stringify(f)} hash ${fh}`);
  if (!f) {
    await send(cfg.log, logAbi, "abstain", [fh, 3]);
    return;
  }
  const model = loadModel(cfg.model);
  for (const d of model.decide(f)) {
    if (d.kind === "abstain") {
      log(`abstain ${d.dir} reason ${d.reason}`);
      await send(cfg.log, logAbi, "abstain", [fh, d.reason]);
      continue;
    }
    const nonce = bytesToBigInt(randomBytes(32));
    const ph = predHash(model.hash, fh, d.pBps, cfg.horizon, DIR[d.dir], cfg.k, nonce);
    log(`commit ${d.dir} pBps ${d.pBps} predHash ${ph}`);
    const receipt = await send(cfg.log, logAbi, "commit", [ph, d.pBps, cfg.horizon, DIR[d.dir], cfg.k]);
    if (!receipt) continue;
    const [ev] = parseEventLogs({ abi: logAbi, logs: receipt.logs, eventName: "PredictionCommitted" }) as unknown as {
      args: { id: bigint };
    }[];
    record({
      id: ev.args.id.toString(),
      tx: receipt.transactionHash,
      modelHash: model.hash,
      featuresHash: fh,
      features: f,
      nonce: nonce.toString(),
    });
    if (d.dir === "up") await buy(ev.args.id).catch((e) => log(`buy error: ${errorName(e)}`));
  }
}

async function housekeeping() {
  const now = (await pub.getBlock()).timestamp;
  if (cfg.vault) {
    const pos = (await pub.readContract({ address: cfg.vault, abi: vaultAbi, functionName: "position" })) as readonly unknown[];
    if (pos[0] === true && now >= BigInt(pos[6] as number)) {
      log(`closing position predId ${pos[1]}`);
      await send(cfg.vault, vaultAbi, "close", [1]);
    }
  }
  const count = (await pub.readContract({ address: cfg.log, abi: logAbi, functionName: "count" })) as bigint;
  while (cursor < count) {
    const p = (await pub.readContract({
      address: cfg.log,
      abi: logAbi,
      functionName: "getPrediction",
      args: [cursor],
    })) as { committedAt: number; horizon: number; status: number };
    if (p.status === 0) {
      if (now < BigInt(p.committedAt) + BigInt(p.horizon) + RESOLVE_GRACE) break;
      log(`resolve ${cursor}`);
      await send(cfg.log, logAbi, "resolve", [cursor]);
      if (cfg.dryRun) break;
    }
    cursor++;
  }
}

function every(ms: number, name: string, fn: () => Promise<void>) {
  let busy = false;
  const run = async () => {
    if (busy) return;
    busy = true;
    try {
      await fn();
    } catch (e) {
      log(`${name} error: ${errorName(e)}`);
    } finally {
      busy = false;
    }
  };
  void run();
  setInterval(run, ms);
}

log(`keeper start model ${cfg.model} horizon ${cfg.horizon} k ${cfg.k} log ${cfg.log} vault ${cfg.vault ?? "none"}${cfg.dryRun ? " DRY_RUN" : ""}`);

if (process.argv.includes("--once")) {
  await cycle();
} else {
  every(600_000, "cycle", cycle);
  every(60_000, "housekeeping", housekeeping);
  if (cfg.vault) every(120_000, "postRef", postRef);
}
