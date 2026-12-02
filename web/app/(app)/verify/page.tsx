"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { EXPLORER, LOG } from "@/lib/chain";
import { run, type Deep, type Report, type Totals } from "@/lib/verify";
import { Counter } from "@/components/counter";
import { Stamp, Tag } from "@/components/tag";

const mark = (ok?: boolean) => (ok === undefined ? "" : ok ? "ok" : "differs");
const deepMark: Record<Deep, string> = { pass: "ok", fail: "differs", skipped: "skipped", "not run": "" };
const mean = (t: Totals) => (t.resolved ? (t.sumBrier1e8 / t.resolved / 1e8).toFixed(4) : "n/a");

const keys: [keyof Totals, string][] = [
  ["committed", "Committed"],
  ["resolved", "Resolved"],
  ["void", "Void"],
  ["hits", "Hits"],
  ["sumBrier1e8", "Sum Brier (1e8)"],
];

export default function Verify() {
  const still = useReducedMotion();
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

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

  const go = async () => {
    setBusy(true);
    setError(undefined);
    try {
      setReport(await run());
    } catch (e) {
      setError((e as { shortMessage?: string }).shortMessage ?? String(e));
    }
    setBusy(false);
  };

  const verdict = report && (!report.match ? "mismatch" : report.mine.resolved ? "match" : "none");

  return (
    <div className="page">
      <div className="page-head">
        <h1>Verify</h1>
      </div>
      <p className="lede narrow">
        Your browser reads every PredictionLog event and the pool&apos;s own TWAP, recomputes each outcome and Brier score, then compares the totals with{" "}
        <code>scoreboard()</code>. Nothing comes from our server except the relayed chain reads.
      </p>
      <div className="actions">
        <button className="btn btn-primary" onClick={go} disabled={busy}>
          {busy ? "Reading the chain" : report ? "Run again" : "Run verification"}
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          The run stopped: {error}. Press Run again; the chain RPC sometimes rate-limits.
        </p>
      )}

      <AnimatePresence>
        {report && (
          <motion.div key={report.block.toString()} initial={still ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
            <div className={`verdict verdict-${verdict}`} role="status">
              <strong>{verdict === "mismatch" ? "Mismatch" : verdict === "match" ? "Match" : "Nothing resolved yet"}</strong>
              <span>
                {verdict === "mismatch"
                  ? "The recomputed record differs from scoreboard(). See the rows marked differs."
                  : verdict === "match"
                    ? `All ${report.mine.resolved} resolved scores recompute to the same totals.`
                    : "Events and totals agree. Scores start once the first call resolves."}
              </span>
              <Stamp block={Number(report.block)} />
              <Tag label="LIVE" />
            </div>

            <section className="panel">
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th scope="col"></th>
                      <th scope="col" className="r">
                        Recomputed
                      </th>
                      <th scope="col" className="r">
                        scoreboard()
                      </th>
                      <th scope="col">Check</th>
                    </tr>
                  </thead>
                  <tbody>
                    {keys.map(([k, label]) => (
                      <tr key={k}>
                        <th scope="row">{label}</th>
                        <td className="r">
                          <Counter value={report.mine[k]} />
                        </td>
                        <td className="r num">{report.board[k].toLocaleString("en-US")}</td>
                        <td className={report.mine[k] === report.board[k] ? "ok" : "bad"}>{mark(report.mine[k] === report.board[k])}</td>
                      </tr>
                    ))}
                    <tr>
                      <th scope="row">Mean Brier</th>
                      <td className="r num">{mean(report.mine)}</td>
                      <td className="r num">{mean(report.board)}</td>
                      <td></td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="caption">
                Climatology Brier, the in-sample base rate for reference only: {report.climatology === null ? "n/a" : report.climatology.toFixed(4)} <Tag label="LIVE" />
              </p>
              {report.deepNote && <p className="caption">Deep check skipped for some rows. {report.deepNote}</p>}
            </section>

            <section className="panel">
              <div className="panel-head">
                <h2>Every prediction</h2>
                <Tag label="LIVE" />
              </div>
              <p className="caption">
                UP hits when endTick − baseTick &gt; K, DOWN when baseTick − endTick &gt; K. Brier = (pBps − 10000·o)². The deep check on the last 10 resolutions reads the pool TWAP
                at the resolve block, floor-divides by 600 and compares with endTick.
              </p>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      {["Id", "Model", "Call", "pBps", "K", "Base", "End", "Status", "Outcome", "Brier", "Deep", "Commit"].map((h) => (
                        <th scope="col" key={h}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {report.rows.map((r) => (
                      <tr key={r.id.toString()}>
                        <td className="num">{r.id.toString()}</td>
                        <td>{r.model}</td>
                        <td>{r.dir === 0 ? "UP" : "DOWN"}</td>
                        <td className="num">{r.pBps}</td>
                        <td className="num">{r.k}</td>
                        <td className="num">{r.baseTick}</td>
                        <td className="num">{r.endTick ?? ""}</td>
                        <td>{r.status === "resolved" ? <span className={`result result-${r.hit ? "hit" : "miss"}`}>{r.hit ? "hit" : "miss"}</span> : r.status}</td>
                        <td className={r.outcomeOk === false ? "bad" : "ok"}>{mark(r.outcomeOk)}</td>
                        <td className="num">
                          {r.brier ?? ""} <span className={r.brierOk === false ? "bad" : "ok"}>{mark(r.brierOk)}</span>
                        </td>
                        <td className={r.deep === "fail" ? "bad" : "ok"} title={r.deepNote}>
                          {deepMark[r.deep]}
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
            </section>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
