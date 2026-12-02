import { createPublicClient, defineChain, http, type Abi, type Address } from "viem";
import logJson from "./abi/PredictionLog.json";
import vaultJson from "./abi/AgentVault.json";

export const logAbi = logJson as Abi;
export const vaultAbi = vaultJson as Abi;

export const hsk = defineChain({
  id: 177,
  name: "HashKey Chain",
  nativeCurrency: { name: "HSK", symbol: "HSK", decimals: 18 },
  rpcUrls: { default: { http: ["https://mainnet.hsk.xyz"] } },
  blockExplorers: { default: { name: "Blockscout", url: "https://hashkey.blockscout.com" } },
});

const rpc = typeof window === "undefined" ? process.env.HSK_RPC_UPSTREAM ?? "https://mainnet.hsk.xyz" : "/api/rpc";

export const client = createPublicClient({ chain: hsk, transport: http(rpc) });

const addr = (v?: string) => (v ? (v as Address) : undefined);

export const LOG = addr(process.env.NEXT_PUBLIC_LOG_ADDRESS);
export const VAULT = addr(process.env.NEXT_PUBLIC_VAULT_ADDRESS);
export const KEEPER = addr(process.env.NEXT_PUBLIC_KEEPER_ADDRESS);
export const POOL: Address = "0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC";
export const DEPLOY_BLOCK = BigInt(process.env.NEXT_PUBLIC_DEPLOY_BLOCK ?? "0");
export const V0_HASH = process.env.NEXT_PUBLIC_V0_HASH;
export const V1_HASH = process.env.NEXT_PUBLIC_V1_HASH;
export const REPO_URL = process.env.NEXT_PUBLIC_REPO_URL;
export const EXPLORER = "https://hashkey.blockscout.com";
