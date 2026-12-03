"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { encodeFunctionData } from "viem";
import { EXPLORER, LOG, logAbi } from "@/lib/chain";
import type { Abstain, Call, Feed } from "@/lib/feed";
import { eth, ensureChain, useSession } from "@/lib/session";
import { Counter } from "@/components/counter";
import { Stamp, Tag, short } from "@/components/tag";

type Reasons = Record<number, string>;

const pct = (bps: number) => `${(bps / 100).toFixed(1)}%`;
const hhmm = (t: number) => new Date(t * 1000).toISOString().slice(11, 16);
const mmdd = (t: number) => new Date(t * 1000).toISOString().slice(5, 10);
const ago = (s: number) => (s < 90 ? `${Math.round(s)} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);
const why = (reasons: Reasons, r: number) => reasons[r] ?? `reason ${r}`;

const TIME_STEPS = [600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800, 604800];
const P_STEPS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.25];

function Chart({ calls, abstains, reasons }: { calls: Call[]; abstains: Abstain[]; reasons: Reasons }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const times = [...calls.map((c) => c.at), ...abstains.map((a) => a.at)];
  if (!times.length) return <p className="empty">No calls yet. The keeper commits every 10 minutes; the first one appears here.</p>;

  const { w, h } = size;
  const small = w < 640;
  const m = { l: 44, r: 12, t: 12, b: 48 };
  const t0 = Math.min(...times);
  const t1 = Math.max(...times, t0 + 600);
  const maxP = Math.max(0, ...calls.map((c) => c.pBps / 10000));
  const top = Math.min(1, Math.max(0.05, Math.ceil((maxP * 1.3) / 0.05) * 0.05));
  const pStep = P_STEPS.find((s) => top / s <= (small ? 4 : 5)) ?? 0.25;
  const pTicks = Array.from({ length: Math.floor(top / pStep + 1e-9) + 1 }, (_, i) => i * pStep);
  const tStep = TIME_STEPS.find((s) => (t1 - t0) / s <= (small ? 4 : 6)) ?? 604800;
  const tTicks: number[] = [];
  for (let t = Math.ceil(t0 / tStep) * tStep; t <= t1; t += tStep) tTicks.push(t);
  const x = (t: number) => m.l + ((t - t0) / (t1 - t0)) * (w - m.l - m.r);
  const y = (p: number) => m.t + (1 - p / top) * (h - m.t - m.b);
  const base = h - m.b;
  const lane = base + 12;
  const tri = (cx: number, cy: number, up: boolean) => (up ? `M${cx} ${cy - 5}L${cx + 5} ${cy + 4}L${cx - 5} ${cy + 4}Z` : `M${cx} ${cy + 5}L${cx + 5} ${cy - 4}L${cx - 5} ${cy - 4}Z`);

  return (
    <div ref={box} className="chart-box">
      {w > 0 && (
        <svg width={w} height={h} className="chart" role="img" aria-label={`${calls.length} calls and ${abstains.length} abstentions over time, committed probability on the vertical axis from 0 to ${Math.round(top * 100)}%`}>
          {pTicks.map((g) => (
            <g key={g}>
              <line x1={m.l} x2={w - m.r} y1={y(g)} y2={y(g)} className="grid-line" />
              <text x={m.l - 8} y={y(g) + 4} textAnchor="end" className="axis">
                {Math.round(g * 100)}%
              </text>
            </g>
          ))}
          {tTicks.map((t) => (
            <g key={t}>
              <line x1={x(t)} x2={x(t)} y1={base} y2={base + 4} className="tick" />
              <text x={x(t)} y={h - 8} textAnchor="middle" className="axis">
                {tStep >= 86400 ? mmdd(t) : hhmm(t)}
              </text>
            </g>
          ))}
          <line x1={m.l} x2={w - m.r} y1={base} y2={base} className="base-line" />
          {abstains.map((a, i) => (
            <line key={`a${i}`} x1={x(a.at)} x2={x(a.at)} y1={lane} y2={lane + 6} className="mark-abstain">
              <title>{`Abstention at ${hhmm(a.at)} UTC: ${why(reasons, a.reason)}`}</title>
            </line>
          ))}
          {calls.map((c, i) => (
            <motion.path
              key={c.id}
              d={tri(x(c.at), y(c.pBps / 10000), c.dir === 0)}
              className={`mark-${c.status}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.3, delay: Math.min(0.6, (i / Math.max(1, calls.length)) * 0.6) }}
            >
              <title>{`#${c.id} ${c.dir === 0 ? "UP" : "DOWN"} p ${pct(c.pBps)} at ${hhmm(c.at)} UTC, ${c.status}`}</title>
            </motion.path>
          ))}
        </svg>
      )}
    </div>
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

type Row = { kind: "call"; at: number; block: number; c: Call } | { kind: "abstain"; at: number; block: number; a: Abstain };
type Filter = "all" | "calls" | "abstains";
const FILTERS: [Filter, string][] = [
  ["all", "All"],
  ["calls", "Calls"],
  ["abstains", "Abstentions"],
];

const reveal = (c: Call) => (!c.model ? (c.status === "open" ? "–" : "not revealed") : c.model === "not revealed" ? "revealed" : `revealed, ${c.model}`);

function Latest({ f, reasons, now, wallet }: { f: Feed; reasons: Reasons; now: number; wallet?: `0x${string}` }) {
  const [filter, setFilter] = useState<Filter>("all");
  const rows: Row[] = [
    ...(filter === "abstains" ? [] : f.calls.map((c) => ({ kind: "call" as const, at: c.at, block: c.block, c }))),
    ...(filter === "calls" ? [] : f.abstains.map((a) => ({ kind: "abstain" as const, at: a.at, block: a.block, a }))),
  ]
    .sort((p, q) => q.block - p.block || q.at - p.at)
    .slice(0, 12);

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Latest calls</h2>
        <div className="seg" role="group" aria-label="Show">
          {FILTERS.map(([k, name]) => (
            <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>
              {name}
            </button>
          ))}
        </div>
      </div>
      {rows.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Id</th>
                <th scope="col">Call</th>
                <th scope="col" className="r">
                  p
                </th>
                <th scope="col" className="opt">
                  Committed
                </th>
                <th scope="col">Result</th>
                <th scope="col" className="opt">
                  Reveal
                </th>
                <th scope="col" className="r opt">
                  Brier
                </th>
                <th scope="col" className="opt">
                  Commit
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) =>
                r.kind === "call" ? (
                  <tr key={`c${r.c.id}`}>
                    <td className="num">{r.c.id}</td>
                    <td>
                      {r.c.dir === 0 ? "UP" : "DOWN"} &gt; {r.c.k} ticks
                      <span className="sub num">
                        {hhmm(r.c.at)} UTC,{" "}
                        <a href={`${EXPLORER}/tx/${r.c.tx}`} target="_blank" rel="noreferrer">
                          {short(r.c.predHash, 4)}
                        </a>
                      </span>
                    </td>
                    <td className="r num">{pct(r.c.pBps)}</td>
                    <td className="num opt">{hhmm(r.c.at)} UTC</td>
                    <td>{r.c.status === "open" ? <Resolve c={r.c} now={now} wallet={wallet} /> : <span className={`result result-${r.c.status}`}>{r.c.status}</span>}</td>
                    <td className={r.c.model ? "opt" : "opt muted"}>{reveal(r.c)}</td>
                    <td className="r num opt">{r.c.brier === undefined ? "" : r.c.brier.toFixed(4)}</td>
                    <td className="opt">
                      <a href={`${EXPLORER}/tx/${r.c.tx}`} target="_blank" rel="noreferrer" className="mono">
                        {short(r.c.predHash, 4)}
                      </a>
                    </td>
                  </tr>
                ) : (
                  <tr key={`a${r.a.tx}${r.a.at}`} className="row-abstain">
                    <td className="muted">–</td>
                    <td>
                      Abstained: {why(reasons, r.a.reason)}
                      <span className="sub num">
                        {hhmm(r.a.at)} UTC,{" "}
                        <a href={`${EXPLORER}/tx/${r.a.tx}`} target="_blank" rel="noreferrer">
                          {short(r.a.tx, 4)}
                        </a>
                      </span>
                    </td>
                    <td className="r muted">–</td>
                    <td className="num opt">{hhmm(r.a.at)} UTC</td>
                    <td>
                      <span className="result result-abstain">abstained</span>
                    </td>
                    <td className="opt muted">–</td>
                    <td className="opt" />
                    <td className="opt">
                      <a href={`${EXPLORER}/tx/${r.a.tx}`} target="_blank" rel="noreferrer" className="mono">
                        {short(r.a.tx, 4)}
                      </a>
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty">{filter === "abstains" ? "No abstentions yet." : "No calls committed yet."}</p>
      )}
      {!wallet && (
        <Link href="/login" className="quiet-link panel-foot">
          Connect a wallet to resolve due calls
        </Link>
      )}
    </section>
  );
}

function Brier({ b, mean }: { b: NonNullable<Feed["board"]>; mean: number | null }) {
  if (mean === null) return <p>No resolved calls yet</p>;
  const base = `Base rate ${b.hits} of ${b.resolved} resolved`;
  if (b.resolved < 30) return <p>{base}; comparison not meaningful yet</p>;
  const clim = (b.hits * (b.resolved - b.hits)) / b.resolved ** 2;
  const d = mean - clim;
  return (
    <p>
      {base}. Climatology <span className="num">{clim.toFixed(4)}</span> <Tag label="BASELINE" />{" "}
      <span className={`delta ${d < 0 ? "delta-good" : "delta-bad"}`}>
        {d < 0 ? "−" : "+"}
        {Math.abs(d).toFixed(4)}
      </span>
    </p>
  );
}

export function Overview({ feed: f, reasons }: { feed: Feed; reasons: Reasons }) {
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
  const counts = Object.entries(f.abstains.reduce<Record<number, number>>((acc, a) => ({ ...acc, [a.reason]: (acc[a.reason] ?? 0) + 1 }), {})).sort((x, y) => y[1] - x[1]);
  const maxReason = Math.max(1, ...counts.map((r) => r[1]));

  if (!b)
    return (
      <div className="page">
        <div className="page-head">
          <h1>Record</h1>
        </div>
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
        <Link href="/verify?auto=1" className="btn btn-small btn-brass">
          Verify these numbers
        </Link>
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
          <dt>
            Mean Brier <Tag label="LIVE" />
          </dt>
          <dd>{meanBrier === null ? <span className="num">n/a</span> : <Counter value={meanBrier} digits={4} />}</dd>
          <Brier b={b} mean={meanBrier} />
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
        <Chart calls={f.calls} abstains={f.abstains} reasons={reasons} />
        <p className="caption">Points up for UP calls, down for DOWN calls. Height is the committed probability. Abstentions sit on the lane under the axis. Times in UTC.</p>
      </section>

      <div className="split">
        <Latest f={f} reasons={reasons} now={now} wallet={wallet} />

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
            {counts.length ? (
              <ul className="bars">
                {counts.map(([r, n]) => (
                  <li key={r}>
                    <span>{why(reasons, Number(r))}</span>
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
