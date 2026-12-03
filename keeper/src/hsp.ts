import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Hex } from "viem";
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
export const LABEL = "NOT LIVE YET";

export type Tool = (typeof TOOLS)[number];
export type Schema = { type?: string | string[]; properties?: Record<string, Schema>; required?: string[]; items?: Schema };
export type Mcp = Pick<Client, "listTools" | "callTool">;
export type Call = (name: Tool, values: Record<string, unknown>) => Promise<any>;
export type Ref = { flow_id?: string; payment_request_id?: string };
export type Payer = { address: string; sign(eip712: unknown): Promise<Hex> };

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

export async function order(call: Call, merchant: string, payTo: string) {
  const { network, token } = await call("get_chain_config", {});
  if (!network || !token) throw new Error("get_chain_config gave no network or token");
  const cart_mandate = {
    amount: { currency: "USD", value: 1 },
    method_data: [{ supported_methods: ["https://www.x402.org/"], data: { x402Version: 2, network, token } }],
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

export function expired(at: unknown, now = Date.now()): boolean {
  const ms = typeof at === "number" ? (at < 1e12 ? at * 1000 : at) : Date.parse(String(at));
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

type Io = {
  ask(question: string): Promise<boolean>;
  show(what: object): void;
  sleep?(ms: number): Promise<void>;
  every?: number;
  tries?: number;
};

export async function pay(call: Call, ref: Ref, merchant: string, who: Payer, io: Io) {
  const query = () => call("query_payment", { ...ref, expected_merchant_name: merchant });
  const sleep = io.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const before = await query().catch((e) => {
    io.show({ step: "resume-check", error: e instanceof Error ? e.message : String(e) });
    return undefined;
  });
  if (SENT.includes(before?.status)) {
    io.show({ step: "resume", status: before.status, note: "payment already submitted, polling only" });
  } else {
    for (;;) {
      const q = await call("prepare_payment", { ...ref, payer: who.address, payer_address: who.address });
      const eip712 = typeof q.eip712 === "string" ? JSON.parse(q.eip712) : q.eip712;
      const view = {
        label: LABEL,
        pay_to: q.pay_to ?? eip712?.message?.to ?? eip712?.message?.payTo ?? "see message",
        payer: who.address,
        token_total_raw: q.token_total_raw,
        quote_expires_at: q.quote_expires_at,
        message: eip712?.message,
      };
      io.show({ step: "prepare", ...view });
      if (!(await io.ask("Sign this payment? Type yes"))) return { status: "stopped-before-sign" };
      if (expired(q.quote_expires_at)) {
        io.show({ step: "requote", reason: "quote expired" });
        continue;
      }
      try {
        const signature = await who.sign(eip712);
        const f = await call("finalize_payment", {
          signature,
          payment_payload: q.payment_payload,
          payment_mandate_contents: q.payment_mandate_contents,
          cart_hash: q.cart_hash,
        });
        io.show({ step: "finalize", ...view, payment_mandate_json: f.payment_mandate_json });
        if (!(await io.ask("Submit this payment? Type yes"))) return { status: "stopped-before-submit" };
        if (expired(q.quote_expires_at)) {
          io.show({ step: "requote", reason: "quote expired" });
          continue;
        }
        io.show({ step: "submit", ...(await call("submit_payment", { payment_mandate_json: f.payment_mandate_json })) });
        break;
      } catch (e) {
        if (!requote(e)) throw e;
        io.show({ step: "requote", reason: "30043" });
      }
    }
  }
  for (let i = 0; i < (io.tries ?? 240); i++) {
    const r = await query();
    io.show({ step: "status", status: r.status, attribution_verified: r.attribution_verified, tx: r.payment?.tx_signature });
    if (done(r.status)) return r;
    await sleep(io.every ?? 15_000);
  }
  return { status: "poll-timeout" };
}
