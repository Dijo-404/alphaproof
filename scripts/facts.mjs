const RPC = process.env.HSK_MAINNET_RPC ?? "https://mainnet.hsk.xyz";
const KLINES = "https://api-glb.hashkey.com/quote/v1/klines?symbol=HSKUSDT&interval=5m&limit=1000";
const UA = "alphaproof-facts/1.0";

const POOL = "0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC";
const WHSK = "0xB210D2120d57b758EE163cFfb43e73728c471Cf1";
const USDT = "0xF1B50eD67A9e2CC94Ad3c477779E2d4cBfFf9029";
const CODE = {
  factory: "0x972cA9D1662F5e029cD18327D29026532E84c742",
  router: "0x2c16f75b95Cf1390c328aB70e2CEE7f4b80bD8F3",
  quoter: "0x603f70466fDdbE3F238220B9a74FFF419a2BbFDD",
};

const rows = [];
let failed = false;
const row = (check, value, status) => {
  rows.push([check, String(value), status]);
  if (status === "FAIL") failed = true;
};
const hard = (check, value, ok) => row(check, value, ok ? "ok" : "FAIL");
const info = (check, value) => row(check, value, "info");

let id = 0;
async function rpc(method, params = []) {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": UA },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.json();
  if (body.error) throw new Error(body.error.message ?? JSON.stringify(body.error));
  return body.result;
}

async function call(data, block = "latest", to = POOL) {
  const out = await rpc("eth_call", [{ to, data }, block]);
  if (out === "0x") throw new Error("empty result (no code at address)");
  return out;
}
const words = (hex) => hex.slice(2).match(/.{64}/g) ?? [];
const int = (word) => BigInt.asIntN(256, BigInt("0x" + word));
const addr = (hex) => "0x" + words(hex)[0].slice(24);
const u32 = (n) => n.toString(16).padStart(64, "0");
const observe = (agos) => "0x883bdbfd" + u32(32) + u32(agos.length) + agos.map(u32).join("");
const err = (e) => e.message.split("\n")[0].slice(0, 80);
const hexBlock = (n) => "0x" + n.toString(16);
const tooBig = (e) => /range|limit|exceed|too (large|many)/i.test(e.message);

async function tryCheck(name, fn) {
  try {
    await fn();
  } catch (e) {
    row(name, err(e), "FAIL");
  }
}

let poolPrice;

await tryCheck("chain id", async () => {
  const chain = Number(await rpc("eth_chainId"));
  hard("chain id", chain, chain === 177);
});

await tryCheck("pool tokens", async () => {
  const t0 = addr(await call("0x0dfe1681"));
  const t1 = addr(await call("0xd21220a7"));
  const fee = Number(BigInt(await call("0xddca3f43")));
  hard("token0 = WHSK", t0, t0 === WHSK.toLowerCase());
  hard("token1 = USDT", t1, t1 === USDT.toLowerCase());
  hard("fee = 3000", fee, fee === 3000);
});

await tryCheck("decimals", async () => {
  for (const [name, a, want] of [["WHSK", WHSK, 18], ["USDT", USDT, 6]]) {
    const dec = Number(BigInt(await call("0x313ce567", "latest", a)));
    hard(`${name} decimals = ${want}`, dec, dec === want);
  }
});

await tryCheck("slot0", async () => {
  const w = words(await call("0x3850c7bd"));
  const tick = Number(int(w[1]));
  poolPrice = 1.0001 ** tick * 1e12;
  info("slot0 tick LIVE", tick);
  info("pool price LIVE", `${poolPrice.toFixed(6)} USDT/WHSK`);
  info("cardinality LIVE", Number(int(w[3])));
});

await tryCheck("observe([600, 0])", async () => {
  const w = words(await call(observe([600, 0])));
  const twap = Number(int(w[4]) - int(w[3])) / 600;
  hard("observe([600, 0])", `ok, 10 min TWAP tick ${twap.toFixed(1)} LIVE`, true);
});

for (const [name, secs, expect] of [
  ["observe 3 d back", 3 * 86400, true],
  ["observe 7 d back", 7 * 86400, false],
]) {
  try {
    if (words(await call(observe([secs, 0]))).length < 4) throw new Error("short result");
    row(name, "ok", expect ? "ok" : "info");
  } catch (e) {
    row(name, err(e), expect || !/OLD/.test(e.message) ? "warn" : "ok");
  }
}

await tryCheck("code", async () => {
  for (const [name, a] of Object.entries(CODE)) {
    const code = await rpc("eth_getCode", [a, "latest"]);
    hard(`code at ${name}`, `${(code.length - 2) / 2} bytes`, code.length > 2);
  }
});

try {
  const res = await fetch(KLINES, { headers: { "user-agent": UA } });
  const candles = await res.json();
  if (!Array.isArray(candles)) throw new Error(`HTTP ${res.status} ${JSON.stringify(candles).slice(0, 60)}`);
  info("klines limit=1000 LIVE", `${candles.length} candles (${((candles.length * 5) / 1440).toFixed(2)} d of 5 m)`);
  const close = Number(candles.at(-1)[4]);
  info("klines latest close LIVE", `${close} USDT/HSK`);
  if (poolPrice) info("CEX vs pool gap LIVE", `${Math.round(((close - poolPrice) / poolPrice) * 1e4)} bps (close has 4 decimals)`);
} catch (e) {
  row("klines reachable", err(e), "warn");
}

let latest = 0;
await tryCheck("eth_blockNumber", async () => {
  latest = Number(await rpc("eth_blockNumber"));
});

if (latest) {
  const logs = (span) =>
    rpc("eth_getLogs", [{ address: POOL, fromBlock: hexBlock(latest - span + 1), toBlock: hexBlock(latest) }]);
  let ok = 0;
  let bad = 0;
  let other;
  for (const span of [50000, 10000, 5000, 4000, 2000, 1000, 500, 100]) {
    try {
      await logs(span);
      ok = span;
      break;
    } catch (e) {
      if (!tooBig(e)) {
        other = e;
        break;
      }
      bad = span;
    }
  }
  while (ok && bad && bad - ok > 1) {
    const mid = Math.floor((ok + bad) / 2);
    try {
      await logs(mid);
      ok = mid;
    } catch (e) {
      if (!tooBig(e)) {
        other = e;
        break;
      }
      bad = mid;
    }
  }
  const value = other ? `error: ${err(other)}` : ok ? `${ok} blocks${bad ? `, ${bad} rejected` : ""}` : "none accepted";
  row("eth_getLogs largest range LIVE", value, ok >= 4000 ? "ok" : "warn");

  for (const [name, back] of [
    ["eth_call 1 d back", 43200],
    ["eth_call 30 d back", 30 * 43200],
  ]) {
    try {
      await call("0x0dfe1681", hexBlock(latest - back));
      info(name, "ok");
    } catch (e) {
      info(name, `fails: ${err(e)}`);
    }
  }

  await tryCheck("block time", async () => {
    const [a, b] = await Promise.all([
      rpc("eth_getBlockByNumber", [hexBlock(latest), false]),
      rpc("eth_getBlockByNumber", [hexBlock(latest - 100), false]),
    ]);
    info("block time LIVE (last 100)", `${(Number(a.timestamp) - Number(b.timestamp)) / 100} s, latest block ${latest}`);
  });
}

const width = [0, 1].map((i) => Math.max(...rows.map((r) => r[i].length)));
console.log(`RPC ${RPC}\n`);
for (const [c, v, s] of rows) console.log(`${c.padEnd(width[0])}  ${v.padEnd(width[1])}  ${s}`);
console.log(failed ? "\nhard fact mismatch" : "\nall hard facts match");
process.exit(failed ? 1 : 0);
