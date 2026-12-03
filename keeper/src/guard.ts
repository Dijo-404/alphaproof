import { existsSync, statSync } from "node:fs";
import { BaseError, ContractFunctionRevertedError, type Address, type Hex } from "viem";

export type Budget = { day: string; txs: number; gasWei: bigint };

const PRIVATE_KEY = /(?<!(?:tx|[hH]ash)[ =:"]{1,3})\b0x[0-9a-fA-F]{64}\b/g;

export function redact(msg: string, env: NodeJS.ProcessEnv = process.env): string {
  let out = msg.replace(PRIVATE_KEY, "0x[REDACTED]");
  for (const [name, value] of Object.entries(env)) {
    const v = value?.trim();
    if (v && v.length >= 6 && /KEY|SECRET/i.test(name)) out = out.split(v).join("[REDACTED]");
  }
  return out;
}

export function errorName(e: unknown): string {
  if (e instanceof BaseError) {
    const r = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (r instanceof ContractFunctionRevertedError) return r.data?.errorName ?? r.reason ?? r.shortMessage;
    return e.shortMessage;
  }
  return e instanceof Error ? e.message : String(e);
}

export function killed(file: string, env: NodeJS.ProcessEnv = process.env): boolean {
  return env.KILL?.trim() === "1" || existsSync(file);
}

export function utcDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function overBudget(b: Budget, nowMs: number, maxTx: number, maxGasWei: bigint): boolean {
  const day = utcDay(nowMs);
  if (b.day !== day) Object.assign(b, { day, txs: 0, gasWei: 0n });
  return b.txs >= maxTx || b.gasWei >= maxGasWei;
}

export const EXEMPT = new Set(["close", "resolve"]);

export function gasReserve(gas: bigint, fees: { maxFeePerGas?: bigint; gasPrice?: bigint }): bigint {
  const price = fees.maxFeePerGas ?? fees.gasPrice;
  if (price === undefined) throw new Error("no gas price for the budget reservation");
  return gas * price;
}

export function budgetFrom(rows: { ts: string; tx: string | null; result: string }[], nowMs: number): Budget {
  const b: Budget = { day: utcDay(nowMs), txs: 0, gasWei: 0n };
  for (const r of rows) {
    if ((!r.tx && !r.result.startsWith("send failed")) || !r.ts.startsWith(b.day)) continue;
    b.txs++;
    b.gasWei += BigInt(/gasWei (\d+)/.exec(r.result)?.[1] ?? 0);
  }
  return b;
}

export async function preflight<R>(
  client: { simulateContract: (p: any) => Promise<{ request: R }> },
  params: Record<string, unknown>,
): Promise<{ request: R; error?: undefined } | { request?: undefined; error: string }> {
  try {
    return { request: (await client.simulateContract({ ...params, blockTag: "latest" })).request };
  } catch (e) {
    return { error: errorName(e) };
  }
}

export async function pinChain(
  client: { getChainId: () => Promise<number>; getCode: (p: { address: Address }) => Promise<Hex | undefined> },
  chainId: number,
  addresses: (Address | undefined)[],
) {
  const got = await client.getChainId();
  if (got !== chainId) throw new Error(`RPC chainId ${got} differs from CHAIN_ID ${chainId}`);
  for (const address of addresses) {
    if (!address) continue;
    const code = await client.getCode({ address });
    if (!code || code === "0x") throw new Error(`no contract code at ${address}`);
  }
}

export function checkEnvFile(path: string, platform: string = process.platform): string | undefined {
  if (!existsSync(path)) return undefined;
  const mode = statSync(path).mode & 0o044;
  if (!mode) return undefined;
  if (platform === "win32") return `${path} permissions not checked on ${platform}`;
  throw new Error(`${path} is group- or world-readable, run chmod 600 ${path}`);
}
