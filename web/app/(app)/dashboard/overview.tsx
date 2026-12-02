"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { encodeFunctionData } from "viem";
import { EXPLORER, LOG, logAbi } from "@/lib/chain";
import { REASONS, type Call, type Feed } from "@/lib/feed";
import { eth, ensureChain, useSession } from "@/lib/session";
import { Counter } from "@/components/counter";
import { Stamp, Tag, short } from "@/components/tag";

const pct = (bps: number) => `${(bps / 100).toFixed(1)}%`;
const hhmm = (t: number) => new Date(t * 1000).toISOString().slice(11, 16);
const ago = (s: number) => (s < 90 ? `${Math.round(s)} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);

function Chart({ calls, abstains }: { calls: Call[]; abstains: Feed["abstains"] }) {
  const still = useReducedMotion();
  const w = 960;
  const h = 300;
  const m = { l: 44, r: 16, t: 16, b: 44 };
  const times = [...calls.map((c) => c.at), ...abstains.map((a) => a.at)];
  if (!times.length) return <p className="empty">No calls yet. The keeper commits every 10 minutes; the first one appears here.</p>;
  const t0 = Math.min(...times);
  const t1 = Math.max(...times, t0 + 600);
  const top = Math.max(0.6, ...calls.map((c) => c.pBps / 10000));
  const x = (t: number) => m.l + ((t - t0) / (t1 - t0)) * (w - m.l - m.r);
  const y = (p: number) => m.t + (1 - p / top) * (h - m.t - m.b - 16);
  const base = h - m.b;
  const grid = [0, 0.2, 0.4, 0.6].filter((g) => g <= top);
  const hours = Array.from({ length: 6 }, (_, i) => t0 + ((t1 - t0) * i) / 5);
  const tri = (cx: number, cy: number, up: boolean) => (up ? `M${cx} ${cy - 6}L${cx + 6} ${cy + 4}L${cx - 6} ${cy + 4}Z` : `M${cx} ${cy + 6}L${cx + 6} ${cy - 4}L${cx - 6} ${cy - 4}Z`);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="chart" role="img" aria-label={`${calls.length} calls and ${abstains.length} abstentions over time, probability on the vertical axis`}>
      {grid.map((g) => (
        <g key={g}>
          <line x1={m.l} x2={w - m.r} y1={y(g)} y2={y(g)} className="grid-line" />
          <text x={m.l - 8} y={y(g) + 4} textAnchor="end" className="axis">
            {g * 100}%
          </text>
        </g>
      ))}
      {hours.map((t) => (
        <text key={t} x={x(t)} y={h - 12} textAnchor="middle" className="axis">
          {hhmm(t)}
        </text>
      ))}
      <line x1={m.l} x2={w - m.r} y1={base} y2={base} className="grid-line" />
      {abstains.map((a, i) => (
        <line key={`a${i}`} x1={x(a.at)} x2={x(a.at)} y1={base - 2} y2={base + 6} className="mark-abstain">
          <title>{`Abstention at ${hhmm(a.at)} UTC: ${REASONS[a.reason] ?? `reason ${a.reason}`}`}</title>
        </line>
      ))}
      <motion.g initial={still ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6 }}>
        {calls.map((c) => (
          <path key={c.id} d={tri(x(c.at), y(c.pBps / 10000), c.dir === 0)} className={`mark-${c.status}`}>
            <title>{`#${c.id} ${c.dir === 0 ? "UP" : "DOWN"} p ${pct(c.pBps)} at ${hhmm(c.at)} UTC, ${c.status}`}</title>
          </path>
        ))}
      </motion.g>
    </svg>
  );
}

function Resolve({ c, now, wallet }: { c: Call; now: number; wallet?: `0x${string}` }) {
  const [state, setState] = useState<{ busy?: boolean; tx?: string; error?: string }>({});
  const due = c.at + c.horizon - now;
  if (c.status !== "open") return null;
  if (!now) return <span className="muted">open</span>;
  if (due > 0) return <span className="muted">due in {ago(due)}</span>;
  if (!wallet) return <span className="muted">due now</span>;
  if (state.tx)
    return (
      <a href={`${EXPLORER}/tx/${state.tx}`} target="_blank" rel="noreferrer">
        Sent
      </a>
    );
  const go = async () => {
    const p = eth();
    if (!p || !LOG) return;
    setState({ busy: true });
    try {
      await ensureChain(p);
      const tx = await p.request({ method: "eth_sendTransaction", params: [{ from: wallet, to: LOG, data: encodeFunctionData({ abi: logAbi, functionName: "resolve", args: [BigInt(c.id)] }) }] });
      setState({ tx });
    } catch (e) {
      setState({ error: (e as { code?: number }).code === 4001 ? "Declined" : "Failed" });
    }
  };
  return (
    <button type="button" className="btn btn-small" onClick={go} disabled={state.busy} title={state.error}>
      {state.busy ? "Confirm in wallet" : state.error ?? "Resolve"}
    </button>
  );
}

export function Overview({ feed: f }: { feed: Feed }) {
  const router = useRouter();
  const { session } = useSession();
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now() / 1000);
    const a = setInterval(() => setNow(Date.now() / 1000), 15_000);
    const b = setInterval(() => router.refresh(), 30_000);
    return () => {
      clearInterval(a);
      clearInterval(b);
    };
  }, [router]);

  const b = f.board;
  const v = f.vault;
  const wallet = session?.mode === "wallet" ? session.address : undefined;
  const meanBrier = b && b.resolved ? b.sumBrier1e8 / b.resolved / 1e8 : null;
  const clim = b && b.resolved ? (b.hits * (b.resolved - b.hits)) / b.resolved ** 2 : null;
  const latest = [...f.calls].reverse().slice(0, 12);
  const reasons = Object.entries(f.abstains.reduce<Record<number, number>>((acc, a) => ({ ...acc, [a.reason]: (acc[a.reason] ?? 0) + 1 }), {})).sort((x, y) => y[1] - x[1]);
  const maxReason = Math.max(1, ...reasons.map((r) => r[1]));

  if (!b)
    return (
      <div className="page">
        <h1>Record</h1>
        <p className="empty">
          <Tag label="NOT LIVE YET" /> {LOG ? `The chain did not answer${f.error ? ` (${f.error})` : ""}. This page retries every 30 seconds.` : "PredictionLog is not deployed yet."}
        </p>
      </div>
    );

  return (
    <div className="page">
      <div className="page-head">
        <h1>Record</h1>
        <Tag label="LIVE" />
        <Stamp block={f.block} />
      </div>

      <dl className="stats">
        <div>
          <dt>Calls committed</dt>
          <dd>
            <Counter value={b.committed} />
          </dd>
          <p>UP and DOWN each cycle</p>
        </div>
        <div>
          <dt>Abstentions</dt>
          <dd>
            <Counter value={b.abstained} />
          </dd>
          <p>Recorded on chain like calls</p>
        </div>
        <div>
          <dt>Resolved</dt>
          <dd>
            <Counter value={b.resolved} />
          </dd>
          <p>
            {b.hits} hits, {b.resolved - b.hits} misses{b.void ? `, ${b.void} void` : ""}
          </p>
        </div>
        <div>
          <dt>Mean Brier</dt>
          <dd>{meanBrier === null ? <span className="num">n/a</span> : <Counter value={meanBrier} digits={4} />}</dd>
          <p>{clim === null ? "No resolved calls yet" : `vs ${clim.toFixed(4)} for the in-sample base rate`}</p>
        </div>
      </dl>
      <p className="caption">Small sample. Not evidence of skill. Lower Brier is better.</p>

      <section className="panel chart-panel">
        <div className="panel-head">
          <h2>Calls over time</h2>
          <div className="chart-key" aria-hidden="true">
            <span>
              <i className="key key-hit" /> Hit
            </span>
            <span>
              <i className="key key-miss" /> Miss
            </span>
            <span>
              <i className="key key-open" /> Open
            </span>
            <span>
              <i className="key key-abstain" /> Abstention
            </span>
          </div>
        </div>
        <Chart calls={f.calls} abstains={f.abstains} />
        <p className="caption">Points up for UP calls, down for DOWN calls. Height is the committed probability. Times in UTC.</p>
      </section>

      <div className="split">
        <section className="panel">
          <div className="panel-head">
            <h2>Latest calls</h2>
            {!wallet && (
              <Link href="/login" className="quiet-link">
                Connect a wallet to resolve due calls
              </Link>
            )}
          </div>
          {latest.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Id</th>
                    <th scope="col">Call</th>
                    <th scope="col" className="r">
                      p
                    </th>
                    <th scope="col">Committed</th>
                    <th scope="col">Result</th>
                    <th scope="col" className="r">
                      Brier
                    </th>
                    <th scope="col">Commit</th>
                  </tr>
                </thead>
                <tbody>
                  {latest.map((c) => (
                    <tr key={c.id}>
                      <td className="num">{c.id}</td>
                      <td>
                        {c.dir === 0 ? "UP" : "DOWN"} &gt; {c.k} ticks
                      </td>
                      <td className="r num">{pct(c.pBps)}</td>
                      <td className="num">{hhmm(c.at)} UTC</td>
                      <td>{c.status === "open" ? <Resolve c={c} now={now} wallet={wallet} /> : <span className={`result result-${c.status}`}>{c.status}</span>}</td>
                      <td className="r num">{c.brier === undefined ? "" : c.brier.toFixed(4)}</td>
                      <td>
                        <a href={`${EXPLORER}/tx/${c.tx}`} target="_blank" rel="noreferrer" className="mono">
                          {short(c.predHash, 4)}
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty">No calls committed yet.</p>
          )}
        </section>

        <div className="stack">
          <section className="panel">
            <div className="panel-head">
              <h2>Vault</h2>
              {v ? <Tag label="LIVE" /> : <Tag label="NOT LIVE YET" />}
            </div>
            {v ? (
              <dl className="rows">
                <div>
                  <dt>State</dt>
                  <dd>{v.paused ? "Paused" : "Accepting trades"}</dd>
                </div>
                <div>
                  <dt>USDT held</dt>
                  <dd className="num">{v.usdt.toFixed(2)}</dd>
                </div>
                <div>
                  <dt>Pool spot</dt>
                  <dd className="num">{v.spot.toFixed(4)} USDT</dd>
                </div>
                <div>
                  <dt>Reference price</dt>
                  <dd className="num">
                    {v.ref.toFixed(4)} USDT{now && v.refTs ? <span className="muted">, {ago(now - v.refTs)} old</span> : null}
                  </dd>
                </div>
                <div>
                  <dt>Trades today</dt>
                  <dd className="num">
                    {v.tradesToday} of {v.params.maxTrades}
                  </dd>
                </div>
                <div>
                  <dt>Position</dt>
                  <dd>{v.position.open ? `Open for #${v.position.predId}, ${v.position.usdtIn} USDT in` : "None"}</dd>
                </div>
              </dl>
            ) : (
              <p className="empty">AgentVault did not answer.</p>
            )}
            <Link href="/agent" className="quiet-link">
              Ask the agent about its limits
            </Link>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Why it abstained</h2>
            </div>
            {reasons.length ? (
              <ul className="bars">
                {reasons.map(([r, n]) => (
                  <li key={r}>
                    <span>{REASONS[Number(r)] ?? `reason ${r}`}</span>
                    <span className="num">{n}</span>
                    <i style={{ transform: `scaleX(${n / maxReason})` }} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty">No abstentions yet.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
