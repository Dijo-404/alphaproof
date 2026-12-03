#!/usr/bin/env node
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";

const HELP = `usage: node --env-file=keeper/.env scripts/pay.mjs (--seller URL | --flow ID | --request ID) [--merchant NAME]

Pays 1 USD (LIVE (TESTNET), HSP QA) over HSP Agentic Payment for the current AlphaProof call,
then fetches that call's PredictionLog id from the seller so you can check it on /verify.

  --seller URL    seller base URL; creates one order with POST /signal/order (never retried)
  --flow ID       pay or resume an existing order by flow_id (no new order)
  --request ID    pay or resume an existing order by payment_request_id (no new order)
  --merchant NAME expected merchant name (default: seller reply, then HSP_MERCHANT)
  --help          show this text

Asks for a typed "yes" before signing and again before submitting.
Refuses to sign a quote over MAX_PAY_RAW, past MAX_PAY_RAW_PER_DAY (keeper/dist/spend.json), to a pay_to (or permit2
spender) outside PAY_TO_ALLOW, with a chain, token, amount or type that does not match get_chain_config, or past its expiry.
Never approves tokens and never funds the wallet: those are human steps.
env: PAYER_KEY (test burner, read from env only), MAX_PAY_RAW, MAX_PAY_RAW_PER_DAY, PAY_TO_ALLOW (required),
     MCP_URL (default https://mcp-qa.hashkeymerchant.com/), HSP_MERCHANT`;

const { values: opt } = parseArgs({
  options: {
    seller: { type: "string" },
    flow: { type: "string" },
    request: { type: "string" },
    merchant: { type: "string" },
    help: { type: "boolean" },
  },
});

if (opt.help || (!opt.seller && !opt.flow && !opt.request)) {
  console.log(HELP);
  process.exit(opt.help ? 0 : 1);
}

const key = process.env.PAYER_KEY?.trim();
if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) {
  console.error("PAYER_KEY is missing or not a 0x-prefixed 32-byte hex key");
  process.exit(1);
}

const hsp = await import("../keeper/dist/hsp.js").catch(() => {
  console.error("keeper/dist/hsp.js not found: run cd keeper && npm ci && npm run build");
  process.exit(1);
});

let limits;
try {
  limits = hsp.limits();
} catch (e) {
  console.error(e.message);
  process.exit(1);
}

const show = (what) => console.log(JSON.stringify(hsp.mask(what), null, 2));
const seller = opt.seller?.replace(/\/+$/, "");
let ref = { flow_id: opt.flow, payment_request_id: opt.request };
let merchant = opt.merchant ?? process.env.HSP_MERCHANT?.trim();

if (seller && !opt.flow && !opt.request) {
  const res = await fetch(`${seller}/signal/order`, { method: "POST", signal: AbortSignal.timeout(30_000) });
  const o = await res.json();
  if (!res.ok) throw new Error(`seller refused the order: ${JSON.stringify(o)}`);
  show({ step: "order", ...o });
  ref = { flow_id: o.flow_id, payment_request_id: o.payment_request_id };
  merchant = opt.merchant ?? o.merchant_name ?? merchant;
}
if (!merchant) throw new Error("no merchant name: pass --merchant or set HSP_MERCHANT");

const rl = createInterface({ input: process.stdin, output: process.stdout });
const lines = [];
const waiting = [];
let ended = false;
rl.on("line", (l) => (waiting.length ? waiting.shift()(l) : lines.push(l)));
rl.on("close", () => {
  ended = true;
  waiting.splice(0).forEach((r) => r(""));
});
// piped answers arrive before the question, so queue them instead of using rl.question
const ask = async (q) => {
  process.stdout.write(`${q}: `);
  const a = lines.length ? lines.shift() : ended ? "" : await new Promise((r) => waiting.push(r));
  if (!process.stdin.isTTY) console.log(a);
  return a.trim() === "yes";
};
const { call, close } = await hsp.connect();
try {
  const r = await hsp.pay(call, ref, merchant, hsp.payer(key), { ask, show }, limits);
  if (r.status === "refused") {
    process.exitCode = 1;
  } else if (r.status === "poll-timeout") {
    console.log(`still pending: resume with ${ref.flow_id ? `--flow ${ref.flow_id}` : `--request ${ref.payment_request_id}`} (no new order)`);
  } else if (seller && ref.flow_id && hsp.paid(r)) {
    const res = await fetch(`${seller}/signal/${ref.flow_id}`);
    show({ step: "signal", ...(await res.json()) });
  }
} catch (e) {
  console.error(hsp.mask(String(e?.message ?? e)));
  process.exitCode = 1;
} finally {
  rl.close();
  await close();
}
