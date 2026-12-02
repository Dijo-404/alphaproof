"use client";

import { useState } from "react";
import { EXPLORER, LOG } from "../../lib/chain";
import { run, type Deep, type Report, type Totals } from "../../lib/verify";

const mark = (ok?: boolean) => (ok === undefined ? "-" : ok ? "✓" : "✗");
const deepMark: Record<Deep, string> = { pass: "✓", fail: "✗", skipped: "skipped", "not run": "-" };
const mean = (t: Totals) => (t.resolved ? (t.sumBrier1e8 / t.resolved / 1e8).toFixed(4) : "-");
const tag = (s: string) => <span style={{ fontSize: 12, border: "1px solid", padding: "0 4px", marginLeft: 6 }}>{s}</span>;
const cell = { border: "1px solid #ccc", padding: "2px 6px" };

export default function Verify() {
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  if (!LOG)
    return (
      <main style={{ padding: 16 }}>
        <h1>Verify {tag("NOT LIVE YET")}</h1>
        <p>The PredictionLog address is not set, so there is nothing on chain to recompute yet.</p>
      </main>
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

  const keys: [keyof Totals, string][] = [
    ["committed", "Committed"],
    ["resolved", "Resolved"],
    ["void", "Void"],
    ["hits", "Hits"],
    ["sumBrier1e8", "Sum Brier (1e8)"],
  ];

  return (
    <main style={{ padding: 16, maxWidth: 960, overflowX: "auto" }}>
      <h1>Verify</h1>
      <p>
        Recomputes every score in your browser from PredictionLog events and the pool&apos;s own TWAP, then compares the
        result with <code>scoreboard()</code>.
      </p>
      <button onClick={go} disabled={busy}>
        {busy ? "Running..." : "Run verification"}
      </button>
      {error && <p style={{ color: "#b00" }}>Error: {error}</p>}
      {report && (
        <>
          <h2 style={{ padding: 8, color: "#fff", background: !report.match ? "#b00" : report.mine.resolved ? "#070" : "#555" }}>
            {!report.match ? "MISMATCH" : report.mine.resolved ? "MATCH" : "NOTHING RESOLVED YET"} at block{" "}
            {report.block.toString()} {tag("LIVE")}
          </h2>
          <table style={{ borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={cell}></th>
                <th style={cell}>Recomputed {tag("LIVE")}</th>
                <th style={cell}>scoreboard() {tag("LIVE")}</th>
                <th style={cell}>Check</th>
              </tr>
            </thead>
            <tbody>
              {keys.map(([k, label]) => (
                <tr key={k}>
                  <td style={cell}>{label}</td>
                  <td style={cell}>{report.mine[k]}</td>
                  <td style={cell}>{report.board[k]}</td>
                  <td style={cell}>{mark(report.mine[k] === report.board[k])}</td>
                </tr>
              ))}
              <tr>
                <td style={cell}>Mean Brier</td>
                <td style={cell}>{mean(report.mine)}</td>
                <td style={cell}>{mean(report.board)}</td>
                <td style={cell}></td>
              </tr>
            </tbody>
          </table>
          <p>
            Climatology Brier (in-sample base rate): {report.climatology === null ? "-" : report.climatology.toFixed(4)}{" "}
            {tag("LIVE")} {tag("reference only")}
          </p>
          {report.deepNote && <p>Deep check skipped for some rows. {report.deepNote}</p>}
          <h2>Predictions {tag("LIVE")}</h2>
          <p>
            Outcome: UP hits iff endTick − baseTick &gt; K, DOWN iff baseTick − endTick &gt; K. Brier = (pBps − 10000·o)².
            Deep check (last 10 resolutions): pool TWAP at the resolve block, floor-divided by 600, equals endTick.
          </p>
          <table style={{ borderCollapse: "collapse" }}>
            <thead>
              <tr>
                {["Id", "Model", "Dir", "pBps", "K", "Base", "End", "Status", "Outcome", "Brier", "Deep", "Commit"].map((h) => (
                  <th key={h} style={cell}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.rows.map((r) => (
                <tr key={r.id.toString()}>
                  <td style={cell}>{r.id.toString()}</td>
                  <td style={cell}>{r.model}</td>
                  <td style={cell}>{r.dir === 0 ? "UP" : "DOWN"}</td>
                  <td style={cell}>{r.pBps}</td>
                  <td style={cell}>{r.k}</td>
                  <td style={cell}>{r.baseTick}</td>
                  <td style={cell}>{r.endTick ?? "-"}</td>
                  <td style={cell}>{r.status === "resolved" ? (r.hit ? "hit" : "miss") : r.status}</td>
                  <td style={cell}>{mark(r.outcomeOk)}</td>
                  <td style={cell}>
                    {r.brier ?? "-"} {mark(r.brierOk)}
                  </td>
                  <td style={cell} title={r.deepNote}>
                    {deepMark[r.deep]}
                  </td>
                  <td style={cell}>
                    <a href={`${EXPLORER}/tx/${r.tx}`} target="_blank" rel="noreferrer">
                      Blockscout
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </main>
  );
}
