import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  isAddress,
  type Abi,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

const env = process.env;

function address(name: string, required: boolean): Address | undefined {
  const v = env[name]?.trim();
  if (!v) {
    if (required) throw new Error(`missing ${name}`);
    return undefined;
  }
  if (!isAddress(v)) throw new Error(`bad address in ${name}`);
  return v;
}

function int(name: string, fallback: number, min: number, max: number): number {
  const v = env[name]?.trim();
  const n = v ? Number(v) : fallback;
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`bad ${name}: need an integer in ${min}..${max}`);
  return n;
}

function wei(name: string, fallback: bigint): bigint {
  const v = env[name]?.trim();
  if (v && !/^\d+$/.test(v)) throw new Error(`bad ${name}: need a whole number of wei`);
  const n = v ? BigInt(v) : fallback;
  if (n <= 0n) throw new Error(`bad ${name}: need more than 0`);
  return n;
}

function abi(name: string): Abi {
  return JSON.parse(readFileSync(new URL(`../../abi/${name}.json`, import.meta.url), "utf8"));
}

const model = env.MODEL?.trim() || "v0";
if (model !== "v0" && model !== "v1") throw new Error("MODEL must be v0 or v1");

const chainId = int("CHAIN_ID", 177, 133, 177);
if (chainId !== 177 && chainId !== 133) throw new Error("CHAIN_ID must be 177 or 133");
const testnet = chainId === 133;
const MAINNET_POOL = "0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC" as Address;
const pool = address("POOL_ADDRESS", testnet) ?? MAINNET_POOL;
if (testnet && pool.toLowerCase() === MAINNET_POOL.toLowerCase()) throw new Error("POOL_ADDRESS is the mainnet pool on chain 133");
const shortHistory = !!env.MIN_HISTORY_MIN?.trim();
if (shortHistory && !testnet) throw new Error("MIN_HISTORY_MIN is TESTNET only (CHAIN_ID 133)");
if (shortHistory && model !== "v0") throw new Error("MIN_HISTORY_MIN is v0 only");

export const cfg = {
  chainId,
  network: testnet ? ("TESTNET" as const) : ("MAINNET" as const),
  rpc: testnet
    ? env.HSK_TESTNET_RPC?.trim() || "https://testnet.hsk.xyz"
    : env.HSK_MAINNET_RPC?.trim() || "https://mainnet.hsk.xyz",
  explorer: testnet ? "https://testnet-explorer.hskchain.net" : "https://hashkey.blockscout.com",
  log: address("LOG_ADDRESS", true)!,
  vault: address("VAULT_ADDRESS", false),
  pool,
  model: model as "v0" | "v1",
  horizon: int("HORIZON", 1800, 900, 86_400),
  k: int("K_TICKS", 10, 1, 65_535),
  dryRun: env.DRY_RUN?.trim() === "1",
  minHistoryMin: shortHistory ? int("MIN_HISTORY_MIN", 0, 40, 360) : undefined,
  newsGate: env.NEWS_GATE?.trim() || undefined,
  newsEveryMin: env.NEWS_GATE?.trim() ? int("NEWS_EVERY_MIN", 30, 1, 1440) : 30,
  killFile: env.KILL_FILE?.trim() || fileURLToPath(new URL("../STOP", import.meta.url)),
  maxTxPerDay: int("MAX_TX_PER_DAY", 2000, 1, 100_000),
  maxGasWeiPerDay: wei("MAX_GAS_WEI_PER_DAY", 10n ** 18n),
  auditFile: env.AUDIT_FILE?.trim() || fileURLToPath(new URL("../../evidence/audit.jsonl", import.meta.url)),
  envFile: fileURLToPath(new URL("../.env", import.meta.url)),
};

export function checkModel(name: "v0" | "v1", horizon: number, k: number, path?: string | URL) {
  if (name !== "v1") return;
  const m = JSON.parse(readFileSync(path ?? new URL("../../model/model_v1.json", import.meta.url), "utf8"));
  if (m?.horizon !== horizon || m?.k !== k) {
    throw new Error(`model_v1.json has horizon ${JSON.stringify(m?.horizon)} k ${JSON.stringify(m?.k)} but env has HORIZON ${horizon} K_TICKS ${k}`);
  }
}

const key = env.KEEPER_PRIVATE_KEY?.trim();
if (!key && !cfg.dryRun) throw new Error("missing KEEPER_PRIVATE_KEY");

export const hsk = defineChain({
  id: cfg.chainId,
  name: testnet ? "HashKey Chain Testnet" : "HashKey Chain",
  nativeCurrency: { name: "HashKey", symbol: "HSK", decimals: 18 },
  rpcUrls: { default: { http: [cfg.rpc] } },
  blockExplorers: { default: { name: "Explorer", url: cfg.explorer } },
});

export const logAbi = abi("PredictionLog");
export const vaultAbi = abi("AgentVault");

export const account = key ? privateKeyToAccount(key as Hex) : undefined;
export const pub = createPublicClient({ chain: hsk, transport: http(cfg.rpc) });
export const wallet = account ? createWalletClient({ account, chain: hsk, transport: http(cfg.rpc) }) : undefined;
