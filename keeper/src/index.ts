import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import {
  bytesToBigInt,
  parseEventLogs,
  type Abi,
  type Address,
  type Hex,
  type TransactionReceipt,
} from "viem";
import { appendAudit, readAudit } from "./audit.js";
import { account, cfg, checkModel, logAbi, pub, vaultAbi, wallet } from "./config.js";
import { cexCandles, poolTwapGrid } from "./data.js";
import { liveFeatures } from "./features.js";
import { gateAbstains, readGate } from "./gate.js";
import { budgetFrom, checkEnvFile, errorName, EXEMPT, gasReserve, killed, overBudget, pinChain, preflight, redact } from "./guard.js";
import { DIR, featuresHash, predHash } from "./hash.js";
import { loadModel } from "./model.js";
import { toReveal } from "./reveal.js";
import type { Features } from "./types.js";

const evidence = new URL("../../evidence/", import.meta.url);
const RESOLVE_GRACE = 15n;
let cursor = 0n;
let queue: Promise<unknown> = Promise.resolve();
let historyMin = 0;
const revealed = new Set<string>();
const budget = budgetFrom(readAudit(cfg.auditFile), Date.now());

function log(msg: string) {
  const line = redact(`${new Date().toISOString()} ${cfg.network}${cfg.minHistoryMin ? " SHORT_HISTORY" : ""} ${msg}`);
  console.log(line);
  if (!cfg.dryRun) appendFileSync(new URL("keeper.log", evidence), line + "\n");
}

function record(row: object) {
  appendFileSync(new URL("commits.jsonl", evidence), JSON.stringify({ network: cfg.network, ...row, ...(cfg.minHistoryMin ? { shortHistory: true, historyMin } : {}) }) + "\n");
}

function audit(action: string, args: string, tx: string | null, result: string) {
  appendAudit(cfg.auditFile, action, redact(args), tx, redact(result));
}

function send(
  address: Address,
  abi: Abi,
  functionName: string,
  args: unknown[],
  onHash?: (tx: Hex) => void,
): Promise<TransactionReceipt | undefined> {
  const run = queue.then(() => sendNow(address, abi, functionName, args, onHash));
  queue = run.catch(() => undefined);
  return run;
}

async function sendNow(
  address: Address,
  abi: Abi,
  functionName: string,
  args: unknown[],
  onHash?: (tx: Hex) => void,
): Promise<TransactionReceipt | undefined> {
  const summary = args.map(String).join(", ");
  if (cfg.dryRun || !wallet || !account) {
    log(`dry ${functionName}(${summary})`);
    return undefined;
  }
  const { request, error } = await preflight(pub, { account, address, abi, functionName, args });
  if (error !== undefined) {
    log(`${functionName} refused (simulation) ${error} args ${summary}`);
    audit(functionName, summary, null, `refused ${error}`);
    return undefined;
  }
  const over = overBudget(budget, Date.now(), cfg.maxTxPerDay, cfg.maxGasWeiPerDay);
  const stop = killed(cfg.killFile) ? "KILLED" : over && !EXEMPT.has(functionName) ? "BUDGET" : undefined;
  if (stop) {
    log(`${stop} ${functionName}(${summary}) not sent, txs today ${budget.txs} gasWei ${budget.gasWei}`);
    audit(functionName, summary, null, stop);
    return undefined;
  }
  let reserve: bigint;
  let gas: bigint;
  try {
    gas = (request as { gas?: bigint }).gas ?? (await pub.estimateContractGas({ ...(request as object), account } as never));
    reserve = gasReserve(gas, await pub.estimateFeesPerGas().catch(async () => ({ gasPrice: await pub.getGasPrice() })));
  } catch (e) {
    log(`${functionName} not sent, gas reservation failed ${errorName(e)}`);
    audit(functionName, summary, null, `refused reserve ${errorName(e)}`);
    return undefined;
  }
  budget.txs++;
  budget.gasWei += reserve;
  let hash: Hex;
  try {
    hash = await wallet.writeContract({ ...request, gas } as typeof request);
  } catch (e) {
    audit(functionName, summary, null, `send failed ${errorName(e)} gasWei ${reserve}`);
    throw e;
  }
  onHash?.(hash);
  let receipt: TransactionReceipt;
  try {
    receipt = await pub.waitForTransactionReceipt({ hash });
  } catch (e) {
    audit(functionName, summary, hash, `unknown ${errorName(e)} gasWei ${reserve}`);
    throw e;
  }
  const gasWei = receipt.gasUsed * receipt.effectiveGasPrice;
  budget.gasWei += gasWei - reserve;
  audit(functionName, summary, hash, `${receipt.status} gasWei ${gasWei}`);
  log(`${functionName} tx ${hash} status ${receipt.status} gasUsed ${receipt.gasUsed}`);
  if (receipt.status !== "success") throw new Error(`${functionName} reverted in ${hash}`);
  return receipt;
}

async function features(): Promise<Features | null> {
  try {
    const [candles, grid] = await Promise.all([cexCandles("5m", 20), poolTwapGrid(cfg.minHistoryMin)]);
    if (!cfg.minHistoryMin) return liveFeatures(candles, grid, grid[grid.length - 1].ts);
    historyMin = (grid[grid.length - 1].ts - grid[0].ts) / 60;
    log(`historyMin ${historyMin}`);
    return liveFeatures(candles, grid, grid[grid.length - 1].ts, { minHistoryMin: cfg.minHistoryMin });
  } catch (e) {
    log(`features failed: ${errorName(e)}`);
    return null;
  }
}

async function postRef() {
  if (!cfg.vault) return;
  const [candles, block] = await Promise.all([cexCandles("1m", 1), pub.getBlock()]);
  const c = candles[candles.length - 1];
  const ts = BigInt(Math.floor(c.openMs / 1000));
  await send(cfg.vault, vaultAbi, "postRef", [BigInt(Math.round(c.close * 1e6)), ts < block.timestamp ? ts : block.timestamp]);
}

async function buy(id: bigint) {
  if (!cfg.vault) return;
  await postRef();
  const params = (await pub.readContract({ address: cfg.vault, abi: vaultAbi, functionName: "params" })) as readonly unknown[];
  const tradeUsdt = params[0] as bigint;
  await send(cfg.vault, vaultAbi, "buy", [id, tradeUsdt]);
}

async function cycle() {
  const gate = readGate(cfg.newsGate, cfg.newsEveryMin);
  if (gate === null) log("GATE_STALE ignored");
  if (gate) log(`GATE regime ${gate.regime} risk_event ${gate.riskEvent} hash ${gate.hash}`);
  const abstains = gateAbstains(gate);
  for (const a of abstains) {
    log(`abstain ${a.dir} reason ${a.reason}`);
    await send(cfg.log, logAbi, "abstain", [a.featuresHash, a.reason]);
  }
  if (abstains.length) return;
  const f = await features();
  const fh = featuresHash(f);
  log(`features ${JSON.stringify(f)} hash ${fh}`);
  if (!f) {
    await send(cfg.log, logAbi, "abstain", [fh, 3]);
    return;
  }
  checkModel(cfg.model, cfg.horizon, cfg.k);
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
    const material = { modelHash: model.hash, featuresHash: fh, features: f, nonce: nonce.toString(), ...(gate ? { gate: { regime: gate.regime, hash: gate.hash } } : {}) };
    const args = [ph, d.pBps, cfg.horizon, DIR[d.dir], cfg.k];
    const receipt = await send(cfg.log, logAbi, "commit", args, (tx) => record({ id: null, tx, ...material }));
    let id: bigint;
    if (receipt) {
      const [ev] = parseEventLogs({ abi: logAbi, logs: receipt.logs, eventName: "PredictionCommitted" }) as unknown as {
        args: { id: bigint };
      }[];
      id = ev.args.id;
      record({ id: id.toString(), tx: receipt.transactionHash, ...material });
    } else {
      if (!cfg.vault || !cfg.dryRun) continue;
      id = (await pub.readContract({ address: cfg.log, abi: logAbi, functionName: "count" }).catch(() => 0n)) as bigint;
    }
    if (d.dir === "up") await buy(id).catch((e) => log(`buy error: ${errorName(e)}`));
  }
}

async function housekeeping() {
  const now = (await pub.getBlock()).timestamp;
  if (cfg.vault) {
    try {
      const pos = (await pub.readContract({ address: cfg.vault, abi: vaultAbi, functionName: "position" })) as readonly unknown[];
      if (pos[0] === true && now >= BigInt(pos[6] as number)) {
        log(`closing position predId ${pos[1]}`);
        await send(cfg.vault, vaultAbi, "close", [1]);
      }
    } catch (e) {
      log(`close error: ${errorName(e)}`);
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
      if (!(await send(cfg.log, logAbi, "resolve", [cursor]))) break;
    }
    cursor++;
  }
  const commits = new URL("commits.jsonl", evidence);
  if (!existsSync(commits)) return;
  for (const r of toReveal(readFileSync(commits, "utf8"), cfg.network, cursor, revealed)) {
    log(`reveal ${r.id}`);
    const receipt = await send(cfg.log, logAbi, "reveal", [r.id, r.modelHash, r.featuresHash, r.nonce]);
    if (receipt) record({ revealed: r.id.toString(), tx: receipt.transactionHash });
  }
}

function every(ms: number, name: string, fn: () => Promise<void>) {
  let busy = false;
  const run = async () => {
    if (busy) return;
    if (killed(cfg.killFile)) {
      log(`KILLED ${name} skipped`);
      return;
    }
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

try {
  checkModel(cfg.model, cfg.horizon, cfg.k);
  const warning = checkEnvFile(cfg.envFile);
  if (warning) log(`warning ${warning}`);
  await pinChain(pub, cfg.chainId, [cfg.log, cfg.vault]);
} catch (e) {
  console.error(redact(`${new Date().toISOString()} ${cfg.network}${cfg.minHistoryMin ? " SHORT_HISTORY" : ""} keeper refused to start: ${errorName(e)}`));
  process.exit(1);
}

log(`keeper start model ${cfg.model} horizon ${cfg.horizon} k ${cfg.k} log ${cfg.log} vault ${cfg.vault ?? "none"}${cfg.dryRun ? " DRY_RUN" : ""}`);

if (process.argv.includes("--once")) {
  await cycle();
} else {
  every(600_000, "cycle", cycle);
  every(60_000, "housekeeping", housekeeping);
  if (cfg.vault) every(120_000, "postRef", postRef);
}
