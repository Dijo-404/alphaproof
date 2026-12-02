import { parseArgs } from "node:util";

const USAGE = "usage: node scripts/verify.mjs --log <address> --from <block> [--rpc <url>]";
process.on("uncaughtException", (e) => {
  console.error(`error: ${e.message}`);
  process.exit(2);
});
let flags;
try {
  flags = parseArgs({ options: { log: { type: "string" }, from: { type: "string" }, rpc: { type: "string" } } }).values;
} catch (e) {
  console.error(`${e.message}\n${USAGE}`);
  process.exit(2);
}
const env = process.env;
const LOG = flags.log ?? env.LOG_ADDRESS ?? env.NEXT_PUBLIC_LOG_ADDRESS;
const FROM_RAW = flags.from ?? env.NEXT_PUBLIC_DEPLOY_BLOCK;
const RPC = flags.rpc ?? env.HSK_MAINNET_RPC ?? env.HSK_RPC_UPSTREAM ?? "https://mainnet.hsk.xyz";
const V0 = env.NEXT_PUBLIC_V0_HASH?.toLowerCase();
const V1 = env.NEXT_PUBLIC_V1_HASH?.toLowerCase();
const NETS = {
  133: { label: "TESTNET", explorer: "https://testnet-explorer.hskchain.net" },
  177: { label: "LIVE", explorer: "https://hashkey.blockscout.com" },
};
const UA = "alphaproof-verify/1.0";
const CHUNK = 4000n;
const WINDOW = 600n;
const DEEP = 10;

const TOPIC = {
  "0x9812ec3e6b4b1e3c68695764d3f473d7c54089eac2bd158fd9b2552481af934c": "committed",
  "0x23632ca8ae16d33879903bd5392f26b84d2508d52d5d97c567802a7b3d16f641": "resolved",
  "0x354aa6d7777298a278db17cbfba77a127eb31493d46096d945dda73d69feb08f": "revealed",
  "0x2338c68428af14ed1bce1190a0e1a4ca025a0658da3ca21dece282b3d02b4908": "void",
};

if (!LOG || !/^0x[0-9a-fA-F]{40}$/.test(LOG) || !FROM_RAW || !/^(\d+|0x[0-9a-fA-F]+)$/.test(FROM_RAW)) {
  console.error(USAGE);
  process.exit(2);
}
const FROM = BigInt(FROM_RAW);

let id = 0;
async function rpc(method, params = []) {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": UA },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`${method}: HTTP ${res.status}`);
  const body = await res.json();
  if (body.error) throw new Error(`${method}: ${body.error.message ?? JSON.stringify(body.error)}`);
  return body.result;
}

const hex = (n) => "0x" + n.toString(16);
const words = (data) => data.slice(2).match(/.{64}/g) ?? [];
const uint = (w) => BigInt("0x" + w);
const int = (w) => BigInt.asIntN(256, uint(w));
const pad = (n) => BigInt.asUintN(256, BigInt(n)).toString(16).padStart(64, "0");
async function call(to, data, block) {
  const out = await rpc("eth_call", [{ to, data }, hex(block)]);
  if (out === "0x") throw new Error(`eth_call: empty result from ${to} (no contract there?)`);
  return out;
}

const isHit = (dir, base, end, k) => (dir === 0 ? end - base > k : base - end > k);
const brier = (pBps, o) => (pBps - (o ? 10000 : 0)) ** 2;
function meanTick(delta) {
  let t = delta / WINDOW;
  if (delta < 0n && delta % WINDOW !== 0n) t--;
  return Number(t);
}
const model = (h) => (V0 && h === V0 ? "v0 BASELINE" : V1 && h === V1 ? "v1" : "not revealed");

const chainId = Number(await rpc("eth_chainId"));
const NET = NETS[chainId];
if (!NET) throw new Error(`unsupported chain id ${chainId}, expected 133 or 177`);
const { label: LABEL, explorer: EXPLORER } = NET;
const latest = BigInt(await rpc("eth_blockNumber"));
const logs = [];
for (let from = FROM; from <= latest; from += CHUNK) {
  const to = from + CHUNK - 1n < latest ? from + CHUNK - 1n : latest;
  logs.push(...(await rpc("eth_getLogs", [{ address: LOG, fromBlock: hex(from), toBlock: hex(to), topics: [Object.keys(TOPIC)] }])));
}

const rows = new Map();
const orphans = [];
for (const log of logs) {
  const kind = TOPIC[log.topics[0]];
  const pid = uint(log.topics[1].slice(2));
  const w = words(log.data);
  if (kind === "committed") {
    rows.set(pid, {
      id: pid,
      tx: log.transactionHash,
      pBps: Number(uint(w[1])),
      endTs: Number(uint(w[6]) + uint(w[2])),
      dir: Number(uint(w[3])),
      k: Number(uint(w[4])),
      base: Number(int(w[5])),
      model: "not revealed",
      status: "open",
      deep: "",
    });
    continue;
  }
  const r = rows.get(pid);
  if (!r) {
    if (kind !== "revealed") orphans.push(pid);
    continue;
  }
  if (kind === "revealed") r.model = model("0x" + w[0]);
  if (kind === "void") r.status = "void";
  if (kind === "resolved") {
    r.status = "resolved";
    r.outcome = uint(w[0]) === 1n;
    r.end = Number(int(w[1]));
    r.brier1e8 = Number(uint(w[2]));
    r.block = BigInt(log.blockNumber);
    r.hit = isHit(r.dir, r.base, r.end, r.k);
    r.brier = brier(r.pBps, r.hit);
    r.ok = r.hit === r.outcome && r.brier === r.brier1e8;
  }
}

const list = [...rows.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
const done = list.filter((r) => r.status === "resolved");
let deepNote;
const pool = "0x" + words(await call(LOG, "0x16f0115b", latest))[0].slice(24);
for (const r of [...done].sort((a, b) => (a.block < b.block ? -1 : 1)).slice(-DEEP)) {
  try {
    const { timestamp } = await rpc("eth_getBlockByNumber", [hex(r.block), false]);
    const ago = BigInt(timestamp) - BigInt(r.endTs);
    const out = words(await call(pool, "0x883bdbfd" + pad(32) + pad(2) + pad(ago + WINDOW) + pad(ago), r.block));
    const at = Number(uint(out[0])) / 32 + 1;
    r.deep = meanTick(int(out[at + 1]) - int(out[at])) === r.end ? "ok" : "FAIL";
  } catch (e) {
    r.deep = "skipped";
    deepNote ??= `deep check skipped: ${e.message.split("\n")[0].slice(0, 120)}`;
  }
}

const s = words(await call(LOG, "0xad5412af", latest)).map((w) => Number(uint(w)));
const board = { committed: s[0], resolved: s[1], void: s[2], hits: s[4], sumBrier1e8: s[5] };
const mine = {
  committed: list.length,
  resolved: done.length,
  void: list.filter((r) => r.status === "void").length,
  hits: done.filter((r) => r.hit).length,
  sumBrier1e8: done.reduce((t, r) => t + r.brier, 0),
};
const totalsOk = Object.keys(board).every((k) => board[k] === mine[k]);
const match = totalsOk && !orphans.length && done.every((r) => r.ok && r.deep !== "FAIL");

const table = (head, body) => {
  const all = [head, ...body].map((r) => r.map(String));
  const w = head.map((_, i) => Math.max(...all.map((r) => r[i].length)));
  for (const r of all) console.log(r.map((c, i) => c.padEnd(w[i])).join("  ").trimEnd());
};
const mark = (ok) => (ok ? "ok" : "FAIL");

console.log(`RPC ${RPC}, chain ${chainId} (${LABEL})\nPredictionLog ${LOG}, blocks ${FROM} to ${latest}, ${logs.length} events\n`);
console.log(`Totals (${LABEL}, on-chain)`);
table(
  ["field", "recomputed", "scoreboard()", "check"],
  Object.keys(board).map((k) => [k, mine[k], board[k], mark(mine[k] === board[k])]),
);
if (mine.resolved) {
  const rate = ((mine.hits / mine.resolved) * 100).toFixed(1);
  const mean = (mine.sumBrier1e8 / 1e8 / mine.resolved).toFixed(4);
  const clim = ((mine.hits * (mine.resolved - mine.hits)) / mine.resolved ** 2).toFixed(4);
  console.log(`\n${LABEL} hit rate ${rate}%, mean Brier ${mean} over ${mine.resolved} (small sample, not evidence of skill)`);
  console.log(`${LABEL} in-sample climatology Brier ${clim} (reference only)`);
}
if (orphans.length) console.log(`\nevents for unknown ids: ${orphans.join(", ")}`);

console.log(`\nPredictions (${LABEL}, on-chain)`);
table(
  ["id", "status", "dir", "pBps", "K", "base", "end", "outcome", "recomputed", "brier1e8", "recomputed", "check", "deep", "model", "commit tx"],
  list.map((r) => [
    r.id,
    r.status,
    r.dir === 0 ? "UP" : "DOWN",
    r.pBps,
    r.k,
    r.base,
    r.end ?? "-",
    r.outcome === undefined ? "-" : r.outcome ? "hit" : "miss",
    r.hit === undefined ? "-" : r.hit ? "hit" : "miss",
    r.brier1e8 ?? "-",
    r.brier ?? "-",
    r.status === "resolved" ? mark(r.ok) : "-",
    r.deep || "-",
    r.model,
    `${EXPLORER}/tx/${r.tx}`,
  ]),
);
if (deepNote) console.log(`\n${deepNote}`);

console.log(`\n${!match ? "MISMATCH" : mine.resolved ? "MATCH" : "NOTHING RESOLVED YET"}`);
process.exit(match ? 0 : 1);
