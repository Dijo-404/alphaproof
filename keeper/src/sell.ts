import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import { isAddress } from "viem";
import { cfg, logAbi, pub } from "./config.js";
import { connect, LABEL, order, paid, type Call } from "./hsp.js";

const env = process.env;
const merchant = env.HSP_MERCHANT?.trim();
const payTo = env.HSP_PAY_TO?.trim();
if (!merchant) throw new Error("missing HSP_MERCHANT");
if (!payTo || !isAddress(payTo)) throw new Error("missing or bad HSP_PAY_TO");
const port = Number(env.SIGNAL_PORT?.trim() || 8787);
const host = env.SIGNAL_HOST?.trim() || "127.0.0.1";
const MAX_BODY = 1024;
const VERIFY = "https://alphaproof.vercel.app/verify?auto=1";
const commits = new URL("../../evidence/commits.jsonl", import.meta.url);
const receipts = new URL("receipts.jsonl", import.meta.url);

function rows(file: URL): Record<string, any>[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .flatMap((l) => {
      try {
        return [JSON.parse(l)];
      } catch {
        return [];
      }
    });
}

const sold = new Map(rows(receipts).filter((r) => r.event === "paid").map((r) => [r.flow_id as string, r]));
const issued = new Set(rows(receipts).filter((r) => r.event === "order").map((r) => r.flow_id as string));

function receipt(row: Record<string, unknown>) {
  appendFileSync(receipts, JSON.stringify({ ts: new Date().toISOString(), network: cfg.network, ...row }) + "\n");
}

let mcp: Promise<Call> | undefined;
function hsp(): Promise<Call> {
  return (mcp ??= connect().then((c) => c.call));
}

async function latest() {
  const count = (await pub.readContract({ address: cfg.log, abi: logAbi, functionName: "count" })) as bigint;
  if (count === 0n) throw new Error("no committed prediction yet");
  const id = count - 1n;
  const p = (await pub.readContract({ address: cfg.log, abi: logAbi, functionName: "getPrediction", args: [id] })) as {
    pBps: number;
    dir: number;
    committedAt: number;
    horizon: number;
  };
  const tx = rows(commits).filter((r) => r.id === id.toString()).pop()?.tx ?? null;
  return {
    id: id.toString(),
    dir: p.dir === 0 ? "up" : "down",
    pBps: p.pBps,
    committedAt: Number(p.committedAt),
    horizon: Number(p.horizon),
    commitTx: tx,
    verify: VERIFY,
    label: cfg.network === "TESTNET" ? "LIVE (TESTNET)" : "LIVE",
  };
}

function reply(res: ServerResponse, code: number, body: object, close = false) {
  res.writeHead(code, { "content-type": "application/json", ...(close ? { connection: "close" } : {}) }).end(JSON.stringify(body));
}

export function limiter(cap = 10, perMs = 60_000, now = Date.now) {
  const seen = new Map<string, { n: number; t: number }>();
  return (ip: string) => {
    const t = now();
    // shortcut: a flood of new IPs resets every bucket; use an LRU if that ever matters.
    if (seen.size > 10_000) seen.clear();
    const b = seen.get(ip) ?? { n: cap, t };
    b.n = Math.min(cap, b.n + ((t - b.t) * cap) / perMs);
    b.t = t;
    seen.set(ip, b);
    if (b.n < 1) return false;
    b.n -= 1;
    return true;
  };
}

const allow = limiter();

export const server = createServer(async (req, res) => {
  const path = new URL(req.url ?? "/", "http://x").pathname;
  if (!allow(req.socket.remoteAddress ?? "")) return reply(res, 429, { error: "too many requests" });
  if (req.headers["transfer-encoding"] || Number(req.headers["content-length"] ?? 0) > MAX_BODY) {
    return reply(res, 413, { error: "body too large" }, true);
  }
  try {
    if (req.method === "POST" && path === "/signal/order") {
      const o = await order(await hsp(), merchant, payTo);
      receipt({ event: "order", flow_id: o.flow_id, payment_request_id: o.payment_request_id });
      if (o.flow_id) issued.add(o.flow_id);
      return reply(res, 200, {
        flow_id: o.flow_id,
        payment_request_id: o.payment_request_id,
        payment_url: o.payment_url,
        merchant_name: merchant,
        price: "1 USD",
        label: LABEL,
      });
    }
    const m = req.method === "GET" && /^\/signal\/([\w-]{1,128})$/.exec(path);
    if (m) {
      const flow_id = m[1];
      const known = sold.get(flow_id);
      if (known) return reply(res, 200, known);
      if (!issued.has(flow_id)) return reply(res, 404, { error: "unknown order" });
      const r = await (await hsp())("query_payment", { flow_id, expected_merchant_name: merchant });
      if (!paid(r)) return reply(res, 402, { flow_id, status: r.status, attribution_verified: r.attribution_verified ?? false });
      if (String(r.payment?.to_pay_address ?? "").toLowerCase() !== payTo.toLowerCase()) return reply(res, 402, { flow_id, error: "recipient mismatch" });
      const row = { event: "paid", flow_id, status: r.status, paymentTx: r.payment?.tx_signature ?? null, prediction: await latest() };
      receipt(row);
      sold.set(flow_id, row);
      return reply(res, 200, row);
    }
    reply(res, 404, { error: "use POST /signal/order or GET /signal/:flow_id" });
  } catch (e) {
    mcp = undefined;
    console.error(`${new Date().toISOString()} signal error`, e);
    reply(res, 502, { error: "upstream error" });
  }
});

server.listen(port, host, () => console.log(`${new Date().toISOString()} ${cfg.network} signal seller on ${host}:${port} merchant ${merchant} ${LABEL}`));
