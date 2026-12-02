import { createPublicClient, defineChain, http, type Abi, type Address } from "viem";
import logJson from "./abi/PredictionLog.json";
import vaultJson from "./abi/AgentVault.json";

export const logAbi = logJson as Abi;
export const vaultAbi = vaultJson as Abi;

const CHAIN_ID = Number(process.env.NEXT_PUBLIC_CHAIN_ID || "177");
if (CHAIN_ID !== 177 && CHAIN_ID !== 133) throw new Error("NEXT_PUBLIC_CHAIN_ID must be 177 or 133");
const testnet = CHAIN_ID === 133;

export const NETWORK: "MAINNET" | "TESTNET" = testnet ? "TESTNET" : "MAINNET";
export const LIVE = testnet ? "LIVE (TESTNET)" : "LIVE";
export const EXPLORER = testnet ? "https://testnet-explorer.hskchain.net" : "https://hashkey.blockscout.com";
const defaultRpc = testnet ? "https://testnet.hsk.xyz" : "https://mainnet.hsk.xyz";
export const UPSTREAM = process.env.HSK_RPC_UPSTREAM || defaultRpc;

export const hsk = defineChain({
  id: CHAIN_ID,
  name: testnet ? "HashKey Chain Testnet" : "HashKey Chain",
  nativeCurrency: { name: "HSK", symbol: "HSK", decimals: 18 },
  rpcUrls: { default: { http: [defaultRpc] } },
  blockExplorers: { default: { name: "Explorer", url: EXPLORER } },
});

const rpc = typeof window === "undefined" ? UPSTREAM : "/api/rpc";

export const client = createPublicClient({ chain: hsk, transport: http(rpc) });

const addr = (v?: string) => (v ? (v as Address) : undefined);

export const LOG = addr(process.env.NEXT_PUBLIC_LOG_ADDRESS);
export const VAULT = addr(process.env.NEXT_PUBLIC_VAULT_ADDRESS);
export const KEEPER = addr(process.env.NEXT_PUBLIC_KEEPER_ADDRESS);
export const POOL = (process.env.NEXT_PUBLIC_POOL_ADDRESS || "0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC") as Address;
export const DEPLOY_BLOCK = BigInt(process.env.NEXT_PUBLIC_DEPLOY_BLOCK ?? "0");
export const V0_HASH = process.env.NEXT_PUBLIC_V0_HASH;
export const V1_HASH = process.env.NEXT_PUBLIC_V1_HASH;
export const REPO_URL = process.env.NEXT_PUBLIC_REPO_URL;
