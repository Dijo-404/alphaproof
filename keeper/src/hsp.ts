import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isAddress, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

export const MCP_URL = "https://mcp-qa.hashkeymerchant.com/";
export const TOOLS = [
  "get_chain_config",
  "create_order",
  "get_order",
  "prepare_payment",
  "finalize_payment",
  "estimate_fee",
  "submit_payment",
  "query_payment",
] as const;
export const SAFE = ["payment-safe", "payment-finalized"];
export const SENT = ["payment-submitted", "payment-verified", "payment-processing", "payment-included", ...SAFE];
export const LABEL = "LIVE (TESTNET)";
export const PERMIT2 = "0x000000000022D473030F116dDEE9F6B43aC78BA3";
const CHAINS: Record<string, number> = { "hashkey-testnet": 133, hashkey: 177, "hashkey-mainnet": 177 };

export type Tool = (typeof TOOLS)[number];
export type Schema = { type?: string | string[]; properties?: Record<string, Schema>; required?: string[]; items?: Schema };
export type Mcp = Pick<Client, "listTools" | "callTool">;
export type Call = (name: Tool, values: Record<string, unknown>) => Promise<any>;
export type Ref = { flow_id?: string; payment_request_id?: string };
export type Payer = { address: string; sign(eip712: unknown): Promise<Hex> };
export type Limits = { maxRaw: bigint; dayMax: bigint; allow: string[]; state: string };

function kind(v: unknown): string {
  if (Array.isArray(v)) return "array";
  if (v === null) return "null";
  if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
  return typeof v;
}

export function check(schema: Schema | undefined, value: unknown, path: string) {
  if (!schema) return;
  const k = kind(value);
  const types = schema.type === undefined ? [] : ([] as string[]).concat(schema.type);
  if (types.length && !types.includes(k) && !(k === "integer" && types.includes("number"))) {
    throw new Error(`${path}: schema wants ${types.join("|")}, got ${k}`);
  }
  if (k === "array") (value as unknown[]).forEach((v, i) => check(schema.items, v, `${path}[${i}]`));
  if (k !== "object" || !schema.properties) return;
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (!(key in schema.properties)) throw new Error(`${path}.${key}: not in the live schema`);
    check(schema.properties[key], obj[key], `${path}.${key}`);
  }
  const missing = (schema.required ?? []).filter((key) => obj[key] === undefined);
  if (missing.length) throw new Error(`${path}: missing ${missing.join(", ")}`);
}

export function pick(schema: Schema, values: Record<string, unknown>, name: string): Record<string, unknown> {
  const props = schema.properties ?? {};
  const args = Object.fromEntries(Object.entries(values).filter(([k, v]) => k in props && v !== undefined));
  check({ ...schema, type: "object" }, args, name);
  return args;
}

export class HspError extends Error {}

export function requote(e: unknown): boolean {
  return e instanceof HspError && /\b30043\b/.test(e.message);
}

export async function tools(client: Mcp): Promise<Call> {
  const { tools: listed } = await client.listTools();
  const schemas = new Map(listed.map((t) => [t.name, t.inputSchema as Schema]));
  const missing = TOOLS.filter((t) => !schemas.has(t));
  if (missing.length) throw new Error(`HSP MCP is missing tools: ${missing.join(", ")}`);
  return async (name, values) => {
    const r = await client.callTool({ name, arguments: pick(schemas.get(name)!, values, name) });
    const text = (r.content as { type: string; text?: string }[] | undefined)?.find((c) => c.type === "text")?.text ?? "";
    if (r.isError) throw new HspError(`${name}: ${text}`);
    if (r.structuredContent) return r.structuredContent;
    try {
      return JSON.parse(text);
    } catch {
      throw new HspError(`${name}: non-JSON result ${text.slice(0, 200)}`);
    }
  };
}

export async function connect(url = process.env.MCP_URL?.trim() || MCP_URL) {
  const client = new Client({ name: "alphaproof", version: "0.1.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(url)));
  return { call: await tools(client), close: () => client.close() };
}

export type Asset = { network: string; chain_id: number; token: string; coin: string; protocol: string };

export function asset(cfg: any, chainId = Number(process.env.HSP_CHAIN_ID || 133)): Asset {
  const net = (cfg?.networks ?? []).find((n: any) => n.chain_id === chainId);
  const toks = (cfg?.tokens ?? []).filter((t: any) => t.chain_id === chainId);
  const tok = toks.find((t: any) => t.payment_protocol === "eip3009") ?? toks[0];
  if (!net?.name || !tok?.address) throw new Error(`get_chain_config has no network or token for chain ${chainId}`);
  return { network: net.name, chain_id: chainId, token: tok.address, coin: tok.symbol, protocol: tok.payment_protocol };
}

export async function order(call: Call, merchant: string, payTo: string, id = randomUUID()) {
  const a = asset(await call("get_chain_config", {}));
  const usd = (label: string) => ({ label, amount: { currency: "USD", value: "1.00" } });
  const cart_mandate = {
    contents: {
      id: `ORDER-${id}`,
      user_cart_confirmation_required: true,
      cart_expiry: new Date(Date.now() + 30 * 60_000).toISOString(),
      payment_request: {
        method_data: [
          {
            supported_methods: "https://www.x402.org/",
            data: { x402Version: 2, network: a.network, chain_id: a.chain_id, contract_address: a.token, pay_to: payTo, coin: a.coin },
          },
        ],
        details: { id: `PAY-${id}`, display_items: [usd("AlphaProof signal")], total: usd("Total") },
      },
    },
  };
  return call("create_order", { merchant_name: merchant, pay_to: payTo, cart_mandate }) as Promise<
    Ref & { payment_url?: string }
  >;
}

export function paid(r: { status?: string; attribution_verified?: boolean }): boolean {
  return SAFE.includes(r.status ?? "") && r.attribution_verified === true;
}

export function done(status = ""): boolean {
  return SAFE.includes(status) || /failed|timeout/.test(status);
}

function when(at: unknown): number {
  const n = typeof at === "number" || /^\d+$/.test(String(at)) ? Number(at) : NaN;
  return Number.isFinite(n) ? (n < 1e12 ? n * 1000 : n) : Date.parse(String(at));
}

export function expired(at: unknown, now = Date.now()): boolean {
  const ms = when(at);
  return Number.isFinite(ms) && now >= ms;
}

export function payer(key: Hex): Payer {
  const account = privateKeyToAccount(key);
  return {
    address: account.address,
    sign(eip712) {
      const t = (typeof eip712 === "string" ? JSON.parse(eip712) : eip712) as any;
      const { EIP712Domain: _, ...types } = t.types;
      return account.signTypedData({ domain: t.domain, types, primaryType: t.primaryType, message: t.message });
    },
  };
}

export function limits(env = process.env, state = fileURLToPath(new URL("spend.json", import.meta.url))): Limits {
  const raw = (name: string) => {
    const v = env[name]?.trim();
    if (!v || !/^\d+$/.test(v)) throw new Error(`missing or bad ${name}: need a whole number of token base units`);
    return BigInt(v);
  };
  const allow = (env.PAY_TO_ALLOW ?? "").split(",").map((a) => a.trim().toLowerCase()).filter(Boolean);
  if (!allow.length || !allow.every((a) => isAddress(a))) throw new Error("missing or bad PAY_TO_ALLOW: need a comma list of addresses");
  return { maxRaw: raw("MAX_PAY_RAW"), dayMax: raw("MAX_PAY_RAW_PER_DAY"), allow, state };
}

const today = () => new Date().toISOString().slice(0, 10);

export function spent(state: string): bigint {
  let text: string;
  try {
    text = readFileSync(state, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return 0n;
    throw e;
  }
  const s = JSON.parse(text);
  return s.day === today() ? BigInt(s.raw) : 0n;
}

// shortcut: no file lock, two buyers running at once can each pass the cap; add a lock if that ever happens.
function spend(state: string, raw: bigint) {
  writeFileSync(state, JSON.stringify({ day: today(), raw: String(spent(state) + raw) }) + "\n");
}

const int = (v: unknown) => (/^\d+$/.test(String(v ?? "")) ? BigInt(String(v)) : undefined);
const same = (a: unknown, b: unknown) => typeof a === "string" && typeof b === "string" && a.toLowerCase() === b.toLowerCase();

export function refusal(q: any, eip712: any, chain: any, lim: Limits, now = Date.now()): string | undefined {
  const total = int(q?.token_total_raw);
  if (total === undefined) return "no token_total_raw";
  if (total > lim.maxRaw) return `token_total_raw ${total} is over MAX_PAY_RAW ${lim.maxRaw}`;
  if (spent(lim.state) + total > lim.dayMax) return `token_total_raw ${total} would pass MAX_PAY_RAW_PER_DAY ${lim.dayMax}`;
  const m = eip712?.message ?? {};
  const to = [q.pay_to, m.to, m.payTo, m.spender].filter((a) => a !== undefined);
  if (!to.length || !to.every((a) => lim.allow.some((b) => same(a, b)))) return `pay_to ${to.join(", ") || "missing"} is not in PAY_TO_ALLOW`;
  const token = typeof chain?.token === "string" ? chain.token : chain?.token?.address;
  const id = Number(chain?.chain_id ?? chain?.chainId ?? /^eip155:(\d+)$/.exec(String(chain?.network))?.[1] ?? CHAINS[String(chain?.network)]);
  if (!token || !Number.isInteger(id)) return "get_chain_config gave no token or chain id";
  if (Number(eip712?.domain?.chainId) !== id) return `eip712 chainId ${eip712?.domain?.chainId} is not ${id}`;
  let amount: unknown;
  if (eip712?.primaryType === "TransferWithAuthorization") {
    if (!same(eip712.domain.verifyingContract, token)) return `verifyingContract ${eip712.domain.verifyingContract} is not the token ${token}`;
    amount = m.value;
  } else if (eip712?.primaryType === "PermitTransferFrom") {
    if (!same(eip712.domain.verifyingContract, PERMIT2)) return `verifyingContract ${eip712.domain.verifyingContract} is not Permit2`;
    if (!same(m.permitted?.token, token)) return `permitted token ${m.permitted?.token} is not ${token}`;
    amount = m.permitted?.amount;
  } else return `primaryType ${eip712?.primaryType} is not TransferWithAuthorization or PermitTransferFrom`;
  if (int(amount) !== total) return `signed amount ${amount} is not token_total_raw ${total}`;
  if (!Number.isFinite(when(q.quote_expires_at))) return `quote_expires_at ${q.quote_expires_at} is missing or unreadable`;
  if (expired(q.quote_expires_at, now)) return "quote expired";
}

export function mask<T>(what: T): T {
  return JSON.parse(JSON.stringify(what).replace(/0x[0-9a-fA-F]{128,}/g, (s) => s.slice(0, 10)));
}

type Io = {
  ask(question: string): Promise<boolean>;
  show(what: object): void;
  sleep?(ms: number): Promise<void>;
  every?: number;
  tries?: number;
};

export async function pay(call: Call, ref: Ref, merchant: string, who: Payer, io: Io, lim: Limits) {
  const show = (what: object) => io.show(mask(what));
  const query = () => call("query_payment", { ...ref, expected_merchant_name: merchant });
  const sleep = io.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const before = await query().catch((e) => {
    show({ step: "resume-check", error: e instanceof Error ? e.message : String(e) });
    return undefined;
  });
  if (SENT.includes(before?.status)) {
    show({ step: "resume", status: before.status, note: "payment already submitted, polling only" });
  } else {
    const chain = asset(await call("get_chain_config", {}));
    for (;;) {
      const q = await call("prepare_payment", { ...ref, payer: who.address, protocol: chain.protocol });
      const eip712 = typeof q.eip712 === "string" ? JSON.parse(q.eip712) : q.eip712;
      const view = {
        label: LABEL,
        pay_to: q.pay_to ?? eip712?.message?.to ?? eip712?.message?.payTo ?? "see message",
        payer: who.address,
        token_total_raw: q.token_total_raw,
        quote_expires_at: q.quote_expires_at,
        message: eip712?.message,
      };
      show({ step: "prepare", ...view });
      const no = refusal(q, eip712, chain, lim);
      if (no) {
        show({ step: "refused", reason: no });
        return { status: "refused", reason: no };
      }
      if (!(await io.ask("Sign this payment? Type yes"))) return { status: "stopped-before-sign" };
      if (expired(q.quote_expires_at)) {
        show({ step: "requote", reason: "quote expired" });
        continue;
      }
      try {
        spend(lim.state, BigInt(q.token_total_raw));
        const signature = await who.sign(eip712);
        const f = await call("finalize_payment", {
          signature,
          payment_payload: q.payment_payload,
          payment_mandate_contents: q.payment_mandate_contents,
          cart_hash: q.cart_hash,
        });
        show({ step: "finalize", ...view, payment_mandate_json: f.payment_mandate_json });
        if (!(await io.ask("Submit this payment? Type yes"))) return { status: "stopped-before-submit" };
        if (expired(q.quote_expires_at)) {
          show({ step: "requote", reason: "quote expired" });
          continue;
        }
        show({ step: "submit", ...(await call("submit_payment", { payment_mandate_json: f.payment_mandate_json })) });
        break;
      } catch (e) {
        if (!requote(e)) throw e;
        show({ step: "requote", reason: "30043" });
      }
    }
  }
  for (let i = 0; i < (io.tries ?? 240); i++) {
    const r = await query();
    show({ step: "status", status: r.status, attribution_verified: r.attribution_verified, tx: r.payment?.tx_signature });
    if (done(r.status)) return r;
    await sleep(io.every ?? 15_000);
  }
  return { status: "poll-timeout" };
}
