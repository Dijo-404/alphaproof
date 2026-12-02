"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { animate } from "animejs";
import { DEPLOY_BLOCK, EXPLORER, LOG } from "@/lib/chain";
import { DEEP, run, type Report, type Row, type Totals } from "@/lib/verify";
import { Counter } from "@/components/counter";
import { Stamp, Tag } from "@/components/tag";

const mean = (t: Totals) => (t.resolved ? (t.sumBrier1e8 / t.resolved / 1e8).toFixed(4) : "n/a");
const n = (v: number | bigint) => v.toLocaleString("en-US");

const keys: [keyof Totals, string][] = [
  ["committed", "Committed"],
  ["resolved", "Resolved"],
  ["void", "Void"],
  ["hits", "Hits"],
  ["sumBrier1e8", "Sum Brier (1e8)"],
];

const deepRows = (rows: Row[]) => rows.filter((r) => r.deep === "pass" || r.deep === "fail");

const steps: [string, (r: Report) => string][] = [
  ["read block height", (r) => `block ${n(r.block)}`],
  [`fetch PredictionLog events from block ${n(DEPLOY_BLOCK)}`, (r) => `${r.rows.length} predictions`],
  ["recompute outcome and Brier", (r) => (r.rows.length ? `#${r.rows[0].id} … #${r.rows[r.rows.length - 1].id}` : "none")],
  [`deep TWAP check, last ${DEEP} resolutions`, (r) => `${deepRows(r.rows).filter((x) => x.deep === "pass").length}/${deepRows(r.rows).length} pass`],
  ["read scoreboard() and compare", (r) => (r.match ? "match" : "differs")],
];

function Glyph({ ok, why }: { ok?: boolean; why?: string }) {
  if (ok === undefined) return null;
  if (ok)
    return (
      <svg className="g g-ok" width="14" height="14" viewBox="0 0 14 14" role="img" aria-label="matches">
        <path d="M2.5 7.5l3 3L11.5 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  return (
    <svg className="g g-bad" width="14" height="14" viewBox="0 0 14 14" role="img" aria-label={why ?? "differs"}>
      <title>{why ?? "differs"}</title>
      <circle cx="7" cy="7" r="7" fill="currentColor" />
      <path d="M4.5 4.5l5 5M9.5 4.5l-5 5" stroke="#13171d" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function Verdict({ report }: { report: Report }) {
  const still = useReducedMotion();
  const word = useRef<HTMLSpanElement>(null);
  const sweep = useRef<HTMLElement>(null);
  const v = !report.match ? "mismatch" : report.mine.resolved ? "match" : "none";

  useEffect(() => {
    if (still || !word.current || !sweep.current) return;
    const a = animate(word.current, { scale: [1.08, 1], opacity: [0, 1], duration: 420, ease: "outBack" });
    const b = animate(sweep.current, { translateX: ["-100%", "100%"], opacity: [0.9, 0], duration: 700, delay: 180, ease: "inOutQuad" });
    return () => {
      a.pause();
      b.pause();
    };
  }, [report, still]);

  return (
    <div className={`vstamp vstamp-${v}`} role="status">
      {["tl", "tr", "bl", "br"].map((c) => (
        <i key={c} className={`hud hud-${c}`} aria-hidden="true" />
      ))}
      <i ref={sweep} className="vstamp-sweep" aria-hidden="true" />
      <span ref={word} className="vstamp-word">
        {v === "mismatch" ? "Mismatch" : v === "match" ? "Match" : "No scores yet"}
      </span>
      <p className="vstamp-text">
        {v === "mismatch"
          ? "The recomputed record differs from scoreboard(). See the rows marked with a cross."
          : v === "match"
            ? `All ${report.mine.resolved} resolved scores recompute to the same totals.`
            : "Events and totals agree. Scores start once the first call resolves."}
      </p>
      <div className="vstamp-meta">
        <Stamp block={Number(report.block)} />
        <Tag label="LIVE" />
      </div>
    </div>
  );
}

function RunLog({ busy, report, error }: { busy: boolean; report?: Report; error?: string }) {
  const still = useReducedMotion();
  const [t, setT] = useState(0);

  useEffect(() => {
    if (!busy) return;
    const start = Date.now();
    setT(0);
    const id = setInterval(() => setT((Date.now() - start) / 1000), 100);
    return () => clearInterval(id);
  }, [busy]);

  return (
    <section className={`runlog${busy ? " is-busy" : ""}`} aria-label="Run log">
      <i className="runlog-rule" style={{ transform: busy ? undefined : `scaleX(${report ? 1 : 0})` }} aria-hidden="true" />
      <div className="runlog-head">
        <span>{busy ? "Reading the chain" : error ? "Run stopped" : "Run complete"}</span>
        <span className="num">{t.toFixed(1)} s</span>
        {report && !busy && <Tag label="LIVE" />}
      </div>
      <ol>
        {steps.map(([label, out], i) => (
          <motion.li
            key={label}
            initial={still ? false : { opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.18, delay: busy ? i * 0.12 : 0 }}
          >
            <span aria-hidden="true">›</span> {label}
            <b>{busy ? <span className="dots" aria-hidden="true" /> : report ? out(report) : error ? "stopped" : ""}</b>
          </motion.li>
        ))}
      </ol>
    </section>
  );
}

export default function Verify() {
  const still = useReducedMotion();
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [runs, setRuns] = useState(0);
  const auto = useRef(false);

  const go = async () => {
    setBusy(true);
    setRuns((x) => x + 1);
    setError(undefined);
    setReport(undefined);
    try {
      setReport(await run());
    } catch (e) {
      setError((e as { shortMessage?: string }).shortMessage ?? String(e));
    }
    setBusy(false);
  };

  useEffect(() => {
    if (auto.current || !LOG) return;
    auto.current = true;
    if (new URLSearchParams(window.location.search).get("auto") === "1") go();
  }, []);

  if (!LOG)
    return (
      <div className="page">
        <div className="page-head">
          <h1>Verify</h1>
          <Tag label="NOT LIVE YET" />
        </div>
        <p className="empty">The PredictionLog address is not set, so there is nothing on chain to recompute yet.</p>
      </div>
    );

  const ran = busy || report || error;

  return (
    <div className="page verify">
      <div className="page-head">
        <h1>Verify</h1>
      </div>
      <p className="lede narrow">
        Your browser reads every PredictionLog event and the pool&apos;s own TWAP, recomputes each outcome and Brier score, then compares the totals with{" "}
        <code>scoreboard()</code>. Nothing comes from our server except the relayed chain reads.
      </p>
      <div className="actions">
        <button className={`btn ${report ? "btn-quiet" : "btn-primary"}`} onClick={go} disabled={busy}>
          {busy ? (
            <>
              Reading the chain<span className="dots" aria-hidden="true" />
            </>
          ) : report || error ? (
            "Run again"
          ) : (
            "Run verification"
          )}
        </button>
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {busy ? "Reading PredictionLog events" : report ? "Verification finished" : ""}
      </p>
      {ran && <RunLog key={runs} busy={busy} report={report} error={error} />}
      {error && (
        <p role="alert" className="error">
          The run stopped: {error}. Press Run again; the chain RPC sometimes rate-limits.
        </p>
      )}

      <AnimatePresence>
        {report && (
          <motion.div key={report.block.toString()} initial={still ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
            <Verdict report={report} />

            <section className="panel">
              <div className="table-wrap cmp-table">
                <table className="table cmp">
                  <thead>
                    <tr>
                      <th scope="col">
                        <span className="sr-only">Total</span>
                      </th>
                      <th scope="col" className="r mine">
                        Recomputed
                      </th>
                      <th scope="col" className="r">
                        scoreboard()
                      </th>
                      <th scope="col" className="c">
                        Check
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {keys.map(([k, label]) => (
                      <tr key={k}>
                        <th scope="row">{label}</th>
                        <td className="n mine">
                          <Counter value={report.mine[k]} />
                        </td>
                        <td className="n">{n(report.board[k])}</td>
                        <td className="c">
                          <Glyph ok={report.mine[k] === report.board[k]} />
                        </td>
                      </tr>
                    ))}
                    <tr>
                      <th scope="row">Mean Brier</th>
                      <td className="n mine">{mean(report.mine)}</td>
                      <td className="n">{mean(report.board)}</td>
                      <td className="c">
                        <Glyph ok={mean(report.mine) === mean(report.board)} />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <dl className="cmp-list">
                {keys.map(([k, label]) => (
                  <div key={k}>
                    <dt>{label}</dt>
                    <dd>
                      <span className="num">
                        {n(report.mine[k])} {report.mine[k] === report.board[k] ? "=" : "≠"} {n(report.board[k])}
                      </span>
                      <Glyph ok={report.mine[k] === report.board[k]} />
                    </dd>
                  </div>
                ))}
                <div>
                  <dt>Mean Brier</dt>
                  <dd>
                    <span className="num">
                      {mean(report.mine)} {mean(report.mine) === mean(report.board) ? "=" : "≠"} {mean(report.board)}
                    </span>
                    <Glyph ok={mean(report.mine) === mean(report.board)} />
                  </dd>
                </div>
              </dl>
              <p className="caption">
                Left: recomputed in this browser. Right: <code>scoreboard()</code> at the stamped block. Climatology Brier, the in-sample base rate for reference only:{" "}
                <span className="num">{report.climatology === null ? "n/a" : report.climatology.toFixed(4)}</span> <Tag label="BASELINE" />
              </p>
            </section>

            <section className="panel">
              <div className="panel-head">
                <h2>Every prediction</h2>
                <Tag label="LIVE" />
              </div>
              <p className="caption">
                UP hits when endTick − baseTick &gt; K, DOWN when baseTick − endTick &gt; K. Brier = (pBps − 10000·o)². The deep check on the last {DEEP} resolutions reads the
                pool TWAP at the resolve block, floor-divides by 600 and compares with endTick. Rows with a brass rule were deep-checked.
              </p>
              <div className="table-wrap vrows">
                <table className="table vtable">
                  <thead>
                    <tr>
                      {["Id", "Model", "Call", "pBps", "K", "Base", "End", "Status", "Outcome", "Brier", "Deep", "Commit"].map((h, i) => (
                        <th scope="col" key={h} className={[0, 3, 4, 5, 6, 9].includes(i) ? "r" : [8, 10].includes(i) ? "c" : undefined}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {report.rows.map((r) => (
                      <tr key={r.id.toString()} className={r.deep === "pass" || r.deep === "fail" ? "deeprow" : undefined}>
                        <td className="n">{r.id.toString()}</td>
                        <td>{r.model === "not revealed" ? <span className="muted">unrevealed</span> : r.model}</td>
                        <td>{r.dir === 0 ? "UP" : "DOWN"}</td>
                        <td className="n">{r.pBps}</td>
                        <td className="n">{r.k}</td>
                        <td className="n">{r.baseTick}</td>
                        <td className="n">{r.endTick ?? ""}</td>
                        <td>{r.status === "resolved" ? <span className={`result result-${r.hit ? "hit" : "miss"}`}>{r.hit ? "hit" : "miss"}</span> : r.status}</td>
                        <td className="c">
                          <Glyph ok={r.outcomeOk} why="recomputed outcome differs from the on-chain outcome" />
                        </td>
                        <td className="n">
                          {r.brier ?? ""} <Glyph ok={r.brierOk} why={`on chain ${r.brier1e8}`} />
                        </td>
                        <td className="c">
                          {r.deep === "skipped" ? (
                            <span className="muted" aria-describedby="deep-note" title={r.deepNote}>
                              skipped
                            </span>
                          ) : (
                            <Glyph ok={r.deep === "not run" ? undefined : r.deep === "pass"} why="pool TWAP at the resolve block differs from endTick" />
                          )}
                        </td>
                        <td>
                          <a href={`${EXPLORER}/tx/${r.tx}`} target="_blank" rel="noreferrer">
                            Explorer
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {report.deepNote && (
                <p id="deep-note" className="caption">
                  Deep check skipped for some rows. {report.deepNote}
                </p>
              )}
            </section>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
