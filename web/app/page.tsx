import Link from "next/link";
import { DEPLOY_BLOCK, EXPLORER, hsk, KEEPER, LOG, NETWORK, POOL, REPO_URL, V0_HASH, V1_HASH, VAULT } from "@/lib/chain";
import { feed, REASONS, type Abstain, type Call } from "@/lib/feed";
import { Gates } from "@/components/gates";
import { Hero } from "@/components/hero";
import { Ink } from "@/components/ink";
import { Mark } from "@/components/mark";
import type { Slab } from "@/components/register";
import { Steps } from "@/components/steps";
import { Tag, short } from "@/components/tag";
import { Topbar } from "@/components/topbar";

export const revalidate = 30;

const pct = (bps: number) => `${(bps / 100).toFixed(bps % 100 ? 2 : 0)}%`;
const hhmm = (at: number) => new Date(at * 1000).toISOString().slice(11, 16);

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
    brier: x.brier,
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

function events(calls: Call[], abstains: Abstain[]) {
  return [
    ...calls.map((c) => ({ at: c.at, tx: c.tx, text: `Call #${c.id} ${c.dir === 0 ? "UP" : "DOWN"} > ${c.k} ticks ${(c.pBps / 100).toFixed(1)}% ${c.status}` })),
    ...abstains.map((a) => ({ at: a.at, tx: a.tx, text: `Abstain ${REASONS[a.reason] ?? `reason ${a.reason}`}` })),
  ]
    .sort((x, y) => y.at - x.at)
    .slice(0, 8);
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
  const count = f.calls.length + f.abstains.length;
  const brier = b && b.resolved ? (b.sumBrier1e8 / b.resolved / 1e8).toFixed(4) : null;
  const ticker = events(f.calls, f.abstains);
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
      <a href="#main" className="skip">
        Skip to content
      </a>
      <Topbar testnet={NETWORK === "TESTNET"} />

      <main id="main">
        <Hero
          slabs={slabs(f.calls, f.abstains)}
          count={count}
          live={!!b}
          block={f.block}
          lastAt={Math.max(0, ...f.calls.map((c) => c.at), ...f.abstains.map((a) => a.at))}
          chain={`Chain ${hsk.id} ${NETWORK === "TESTNET" ? "testnet" : "mainnet"}`}
          testnet={NETWORK === "TESTNET"}
        >
          {b ? (
            <div className="hero-meta">
              <Tag label="LIVE" />
              <span>
                <b className="num">{b.committed + b.abstained}</b> entries on chain, newest in front
              </span>
            </div>
          ) : (
            <div className="hero-meta">
              <Tag label="NOT LIVE YET" />
              <span>{LOG ? "The chain did not answer. The record will load on the next visit." : "PredictionLog is not deployed yet."}</span>
            </div>
          )}
        </Hero>

        <div className="seam" aria-hidden="true" />
        <section className="tally" aria-label="Scoreboard">
          <dl>
            {(
              [
                ["Calls", b?.committed],
                ["Abstentions", b?.abstained],
                ["Resolved", b?.resolved],
                ["Mean Brier", brier ?? (b ? "n/a" : undefined)],
              ] as const
            ).map(([k, val]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd className="num">{val ?? "--"}</dd>
              </div>
            ))}
          </dl>
          <p className="caption">
            {b ? (
              <>
                <Tag label="LIVE" /> scoreboard() at block {f.block.toLocaleString("en-US")}. Lower Brier is better.
              </>
            ) : (
              <>
                <Tag label="NOT LIVE YET" /> PredictionLog {LOG ? "did not answer" : "is not deployed yet"}.
              </>
            )}
          </p>
        </section>

        <section id="how" className="band how">
          <div className="band-head">
            <p className="eyebrow">[01] How it works</p>
            <h2>
              How a call becomes a <Ink>record</Ink>
            </h2>
            <p className="lede two">
              <b>Four steps, each one a transaction you can open on the explorer.</b> Nothing is scored until it is sealed on chain.
            </p>
          </div>
          <Steps steps={steps} />
        </section>

        <section id="limits" className="band gates">
          <div className="band-head">
            <p className="eyebrow">[02] The vault</p>
            <h2>
              What the vault <Ink>refuses</Ink>
            </h2>
            <p className="lead">
              <span className="leader" aria-hidden="true" />
              <b>The vault –</b> These limits live in AgentVault. A trade that breaks one reverts, even when the keeper signs it. Try{" "}
              <Link href="/agent">asking the agent to withdraw everything</Link>.
            </p>
          </div>
          {v ? (
            <Gates gates={gates}>
              <div className="caption">
                <Tag label="LIVE" /> Read from params() at block {f.block.toLocaleString("en-US")}
              </div>
            </Gates>
          ) : (
            <p className="caption">
              <Tag label="NOT LIVE YET" /> AgentVault {VAULT ? "did not answer" : "is not deployed yet"}.
            </p>
          )}
        </section>

        <section id="check" className="band check">
          <div className="band-head">
            <p className="eyebrow">[03] Check it</p>
            <h2>
              Check it <Ink>yourself</Ink>
            </h2>
            <p className="lead">
              <span className="leader" aria-hidden="true" />
              <b>The record –</b> Every score comes from public chain events and pool state. You do not have to trust this site to read it.
            </p>
          </div>
          <div className="check-grid">
            <div className="check-card">
              <h3>In the browser</h3>
              <p>Recompute every score from chain events and pool state, then compare with scoreboard().</p>
              <Link href="/verify" className="btn btn-primary btn-small">
                Run verification
              </Link>
            </div>
            <div className="check-card">
              <h3>From a terminal</h3>
              <p>The same check with no web app in between.</p>
              <code className="block">node scripts/verify.mjs --log {LOG ?? "<address>"} --from {String(DEPLOY_BLOCK)} --rpc {hsk.rpcUrls.default.http[0]}</code>
            </div>
          </div>
          <ul className="evidence">
            {(
              [
                ["PredictionLog", LOG],
                ["AgentVault", VAULT],
                ["Keeper", KEEPER],
                [NETWORK === "TESTNET" ? "tWHSK/tUSDT test pool" : "WHSK/USDT pool", POOL],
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

        <section className="trust" aria-label="What AlphaProof never does">
          <div>
            <h3>Never asks for a seed phrase</h3>
            <p>Connect a wallet to sign, or continue as a guest.</p>
          </div>
          <div>
            <h3>Keeper key cannot withdraw</h3>
            <p>A trade that breaks a vault limit reverts on chain.</p>
          </div>
          <Link href="/verify" className="trust-go">
            [ Run verification → ]
          </Link>
        </section>
      </main>

      <footer className="foot">
        {ticker.length > 0 && (
          <div className="ticker">
            <Tag label="LIVE" />
            <div className="ticker-win">
            <div className="ticker-track" style={{ "--dur": `${Math.max(20, ticker.reduce((n, e) => n + e.text.length + 14, 0) * 0.2)}s` } as never}>
              {[0, 1].map((k) => (
                <ul key={k} aria-hidden={k === 1 || undefined}>
                  {ticker.map((e) => (
                    <li key={e.tx}>
                      <a href={`${EXPLORER}/tx/${e.tx}`} target="_blank" rel="noreferrer" tabIndex={k ? -1 : undefined}>
                        <span>{hhmm(e.at)}</span> {e.text}
                      </a>
                    </li>
                  ))}
                </ul>
              ))}
            </div>
            </div>
          </div>
        )}
        <div className="foot-cols">
          <div>
            <h3>Record</h3>
            <Link href="/dashboard">Dashboard</Link>
            <Link href="/verify">Verify</Link>
            <Link href="/agent">Agent</Link>
            <Link href="/signals">Signals</Link>
            <Link href="/model">Model</Link>
          </div>
          <div>
            <h3>Contracts</h3>
            {LOG && (
              <a href={`${EXPLORER}/address/${LOG}`} target="_blank" rel="noreferrer">
                PredictionLog
              </a>
            )}
            {VAULT && (
              <a href={`${EXPLORER}/address/${VAULT}`} target="_blank" rel="noreferrer">
                AgentVault
              </a>
            )}
            {!LOG && !VAULT && <span>Not deployed yet</span>}
          </div>
          <div>
            <h3>Source</h3>
            {REPO_URL && (
              <a href={REPO_URL} target="_blank" rel="noreferrer">
                Repository
              </a>
            )}
            {REPO_URL && (
              <a href={`${REPO_URL}/blob/main/docs/JUDGE.md`} target="_blank" rel="noreferrer">
                Judge guide
              </a>
            )}
          </div>
        </div>
        <p className="foot-note">
          <Mark /> AlphaProof. A verifiable record, not a performance claim. Nothing here is financial advice.
        </p>
      </footer>
    </div>
  );
}
