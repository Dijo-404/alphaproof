export const UPSTREAM = process.env.HSK_RPC_UPSTREAM ?? "https://mainnet.hsk.xyz";
export const UA = "alphaproof-web/1.0";

export const ALLOWED = new Set([
  "eth_chainId",
  "eth_blockNumber",
  "eth_call",
  "eth_getLogs",
  "eth_getBlockByNumber",
  "eth_estimateGas",
]);

export const MAX_BATCH = 20;

export function check(body: unknown): string | null {
  const calls = Array.isArray(body) ? body : [body];
  if (calls.length === 0) return "empty batch";
  if (calls.length > MAX_BATCH) return `batch over ${MAX_BATCH} requests`;
  for (const call of calls) {
    const method = typeof call === "object" && call !== null ? (call as { method?: unknown }).method : undefined;
    if (typeof method !== "string" || !ALLOWED.has(method)) return `method not allowed: ${String(method)}`;
  }
  return null;
}
