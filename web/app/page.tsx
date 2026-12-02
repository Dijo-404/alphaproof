import Link from "next/link";
import { EXPLORER, hsk, KEEPER, LOG, NETWORK, POOL, REPO_URL, V0_HASH, V1_HASH, VAULT } from "@/lib/chain";
import { feed, REASONS, type Abstain, type Call } from "@/lib/feed";
import { Hero } from "@/components/hero";
import { Mark } from "@/components/mark";
import type { Slab } from "@/components/register";
import { Tag, short } from "@/components/tag";

export const revalidate = 30;

const pct = (bps: number) => `${(bps / 100).toFixed(bps % 100 ? 2 : 0)}%`;

function slabs(calls: Call[], abstains: Abstain[]): Slab[] {
  const c: Slab[] = calls.map((x) => ({
    key: `c${x.id}`,
    at: x.at,
    kind: x.dir === 0 ? "UP" : "DOWN",
    status: x.status,
    id: x.id,
    p: x.pBps / 10000,
    k: x.k,
    horizon: x.horizon,
    hash: x.predHash,
    href: `${EXPLORER}/tx/${x.tx}`,
  }));
  const a: Slab[] = abstains.map((x, i) => ({
    key: `a${i}`,
    at: x.at,
    kind: "ABSTAIN",
    status: "abstain",
    note: REASONS[x.reason] ?? `reason ${x.reason}`,
    href: `${EXPLORER}/tx/${x.tx}`,
  }));
  const all = [...c, ...a].sort((x, y) => x.at - y.at).slice(-30);
  if (all.length) return all;
  return Array.from({ length: 9 }, (_, i) => ({ key: `e${i}`, at: 0, kind: "EMPTY", status: "empty", note: "Waiting for the first commit" }));
}

const steps = [
  {
    name: "Commit",
    text: "Every 10 minutes the keeper commits a direction and a probability for the next 30 minutes, with a hash of its model, features and a secret nonce. When it sees no edge it records an abstention instead.",
    code: "commit(predHash, pBps, horizon, dir, thresholdTicks)",
  },
  {
    name: "Resolve",
    text: "After the horizon anyone can resolve the call. The contract reads the pool's 10-minute TWAP and counts a hit only if the tick moved more than K in the called direction.",
    code: "resolve(id)",
  },
  {
    name: "Reveal",
    text: "The keeper reveals the model hash, features hash and nonce. The contract checks them against the commit, so the record shows which model made each call.",
    code: "reveal(id, modelHash, featuresHash, nonce)",
  },
  {
    name: "Trade",
    text: "Trades go only through the vault. It needs a fresh UP call and checks size, cooldown, daily loss, TWAP and reference deviation, and slippage on chain. The keeper key cannot withdraw.",
    code: "buy(predId, usdtIn)",
  },
];

export default async function Home() {
  const f = await feed();
  const b = f.board;
  const v = f.vault;
  const gates: [string, string][] = v
    ? [
        ["Per trade", `${v.params.tradeUsdt} USDT`],
        ["Cooldown", `${v.params.cooldown / 60} min`],
        ["Minimum p for a buy", pct(v.params.minPBps)],
        ["Slippage", pct(v.params.maxSlipBps)],
        ["Spot vs TWAP", `${v.params.maxTwapDevTicks} ticks`],
        ["Pool vs reference price", pct(v.params.maxRefDevBps)],
        ["Daily loss cap", v.params.dailyLossCap ? `${v.params.dailyLossCap} USDT` : "off"],
        ["Trades per day", String(v.params.maxTrades)],
      ]
    : [];

  return (
    <div className="site">
      <header className="topbar">
        <Link href="/" className="brand">
          <Mark /> AlphaProof
        </Link>
        <nav aria-label="Main">
          <a href="#how">
            <i>[01]</i> How it works
          </a>
          <a href="#limits">
            <i>[02]</i> Limits
          </a>
          <a href="#check">
            <i>[03]</i> Check it
          </a>
          <Link href="/model">
            <i>[04]</i> Model
          </Link>
        </nav>
        <div className="topbar-end">
          {NETWORK === "TESTNET" && <span className="net">Testnet</span>}
          <Link href="/login" className="quiet-link">
            Sign in
          </Link>
          <Link href="/dashboard" className="btn btn-small">
            Dashboard
          </Link>
        </div>
      </header>

      <Hero slabs={slabs(f.calls, f.abstains)} block={f.block} lastAt={Math.max(0, ...f.calls.map((c) => c.at), ...f.abstains.map((a) => a.at))} chain={`Chain ${hsk.id} ${NETWORK === "TESTNET" ? "testnet" : "mainnet"}`}>
        {b ? (
          <div className="hero-meta">
            <Tag label="LIVE" />
            <span>
              <b className="num">{b.committed}</b> calls
            </span>
            <span>
              <b className="num">{b.abstained}</b> abstentions
            </span>
            <span>
              <b className="num">{b.resolved}</b> resolved
            </span>
          </div>
        ) : (
          <div className="hero-meta">
            <Tag label="NOT LIVE YET" />
            <span>{LOG ? "The chain did not answer. The record will load on the next visit." : "PredictionLog is not deployed yet."}</span>
          </div>
        )}
      </Hero>

      <p className="legend">Each card is one record from PredictionLog, newest in front. Scroll to go back in time, click a card to open its transaction.</p>

      <section id="how" className="band how">
        <div className="how-head">
          <h2>How a call becomes a record</h2>
          <p>Four steps, each one a transaction you can open on the explorer.</p>
        </div>
        <ol className="how-steps">
          {steps.map((s, i) => (
            <li key={s.name}>
              <span className="how-n num">{i + 1}</span>
              <div>
                <h3>{s.name}</h3>
                <p>{s.text}</p>
                <code>{s.code}</code>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section id="limits" className="band gates">
        <div className="gates-head">
          <h2>What the vault refuses</h2>
          <p>
            These limits live in AgentVault. A trade that breaks one reverts, even when the keeper signs it. Try{" "}
            <Link href="/agent">asking the agent to withdraw everything</Link>.
          </p>
        </div>
        {v ? (
          <dl className="gate-list">
            {gates.map(([k, val]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd className="num">{val}</dd>
              </div>
            ))}
            <p className="caption">
              <Tag label="LIVE" /> Read from params() at block {f.block.toLocaleString("en-US")}
            </p>
          </dl>
        ) : (
          <p className="caption">
            <Tag label="NOT LIVE YET" /> AgentVault {VAULT ? "did not answer" : "is not deployed yet"}.
          </p>
        )}
      </section>

      <section id="check" className="band check">
        <h2>Check it yourself</h2>
        <div className="check-grid">
          <div className="check-card">
            <h3>In the browser</h3>
            <p>Recompute every score from chain events and pool state, then compare with scoreboard().</p>
            <Link href="/verify" className="btn btn-small">
              Run verification
            </Link>
          </div>
          <div className="check-card">
            <h3>From a terminal</h3>
            <p>The same check with no web app in between.</p>
            <code className="block">node scripts/verify.mjs --log {LOG ? short(LOG, 4) : "<address>"} --from &lt;deploy block&gt;</code>
          </div>
        </div>
        <ul className="evidence">
          {(
            [
              ["PredictionLog", LOG],
              ["AgentVault", VAULT],
              ["Keeper", KEEPER],
              ["WHSK/USDT pool", POOL],
            ] as const
          ).map(([name, a]) => (
            <li key={name}>
              <span>{name}</span>
              {a ? (
                <a href={`${EXPLORER}/address/${a}`} target="_blank" rel="noreferrer" className="mono">
                  {short(a)}
                </a>
              ) : (
                <Tag label="NOT LIVE YET" />
              )}
            </li>
          ))}
          <li>
            <span>
              v0 rule <Tag label="BASELINE" />
            </span>
            <span className="mono">{V0_HASH ? short(V0_HASH) : "not published"}</span>
          </li>
          <li>
            <span>
              v1 logistic <Tag label={V1_HASH ? "BACKTEST" : "NOT LIVE YET"} />
            </span>
            <span className="mono">{V1_HASH ? short(V1_HASH) : "not published"}</span>
          </li>
        </ul>
      </section>

      <footer className="foot">
        <span>
          <Mark /> AlphaProof. A verifiable record, not a performance claim. Nothing here is financial advice.
        </span>
        <span className="foot-links">
          {REPO_URL && (
            <a href={REPO_URL} target="_blank" rel="noreferrer">
              Source
            </a>
          )}
          {REPO_URL && (
            <a href={`${REPO_URL}/blob/main/docs/JUDGE.md`} target="_blank" rel="noreferrer">
              Judge guide
            </a>
          )}
        </span>
      </footer>
    </div>
  );
}
