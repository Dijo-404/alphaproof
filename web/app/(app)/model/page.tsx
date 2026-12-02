import type { CSSProperties } from "react";
import { report, type Direction } from "@/lib/report";
import { Tag } from "@/components/tag";

export const metadata = { title: "AlphaProof model backtest" };

const axis = "#a4adba";
const ink = "#c9a45c";
const dirs = [
  ["up", "UP"],
  ["down", "DOWN"],
] as const;

const fmt = (x: number | null, nd = 3) => (x === null ? "n/a" : x.toFixed(nd));
const day = (ts: number) => new Date(ts * 1000).toISOString().slice(0, 16).replace("T", " ");

function Backtest() {
  return <Tag label="BACKTEST" />;
}

function Reliability({ name, d }: { name: string; d: Direction }) {
  const s = 240;
  const m = 46;
  const x = (p: number) => m + p * s;
  const y = (p: number) => m + (1 - p) * s;
  const max = Math.max(1, ...d.reliability.map((b) => b.rows));
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return (
    <figure className="rel">
      <svg viewBox={`0 0 ${s + 2 * m} ${s + 2 * m}`} width="100%" role="img" aria-label={`${name} reliability diagram, BACKTEST`}>
        <rect x={m} y={m} width={s} height={s} fill="none" stroke="rgba(220,228,240,0.1)" />
        {ticks.map((t) => (
          <g key={t} fill="#7a8392" fontSize={12} fontFamily="var(--mono), monospace">
            <text x={x(t)} y={m + s + 18} textAnchor="middle">{t}</text>
            <text x={m - 8} y={y(t) + 4} textAnchor="end">{t}</text>
          </g>
        ))}
        {d.reliability.map((b) => (
          <circle key={b.lo} cx={x(b.mean_p)} cy={y(b.observed)} r={Math.min(14, 3 + 9 * Math.sqrt(b.rows / max))} fill={ink} fillOpacity={0.3} stroke={ink}>
            <title>{`p ${b.lo.toFixed(1)}-${b.hi.toFixed(1)}: ${b.rows} rows, mean p ${b.mean_p.toFixed(3)}, observed ${b.observed.toFixed(3)} (BACKTEST)`}</title>
          </circle>
        ))}
        <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke={axis} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        <text x={m + s / 2} y={s + 2 * m - 4} textAnchor="middle" fill="#7a8392" fontSize={12}>mean predicted p</text>
        <text x={12} y={m + s / 2} textAnchor="middle" fill="#7a8392" fontSize={12} transform={`rotate(-90 12 ${m + s / 2})`}>observed rate</text>
      </svg>
      <figcaption className="caption">
        {name} reliability on all {d.test_rows} test rows, covered or not. Dots on the dashed line are calibrated. Dot area grows with the rows in the bin.
      </figcaption>
    </figure>
  );
}

function steps(lo: number, hi: number) {
  const raw = (hi - lo) / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * p).find((k) => k >= raw)!;
  const out: number[] = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) out.push(Number(t.toFixed(10)));
  return out;
}

function Interval() {
  const vals = dirs.flatMap(([k]) => [report.directions[k].bss, ...report.directions[k].ci90]).filter((v): v is number => v !== null);
  const span = Math.max(0, ...vals) - Math.min(0, ...vals) || 1;
  const lo = Math.min(0, ...vals) - span * 0.08;
  const hi = Math.max(0, ...vals) + span * 0.16;
  const x = (v: number) => ((v - lo) / (hi - lo)) * 100;
  const zero = { "--zero": `${x(0)}%` } as CSSProperties;
  return (
    <figure className="ci">
      <div className="ci-grid" style={zero} role="img" aria-label="Pooled Brier skill score with 90% block-bootstrap interval, BACKTEST">
        <span />
        <div className="ci-track ci-top">
          <span className="ci-zero">climatology</span>
        </div>
        {dirs.map(([k, name]) => {
          const d = report.directions[k];
          const [a, b] = d.ci90;
          const origin = a !== null && b !== null && d.bss !== null && b > a ? ((d.bss - a) / (b - a)) * 100 : 50;
          return [
            <span key={`${k}-n`} className="ci-name">
              {name}
            </span>,
            <div key={`${k}-t`} className="ci-track">
              {a !== null && b !== null && <i className="ci-bar" style={{ left: `${x(a)}%`, width: `${x(b) - x(a)}%`, transformOrigin: `${origin}% 50%` }} />}
              {d.bss !== null && <i className="ci-pt" style={{ left: `${x(d.bss)}%` }} />}
            </div>,
          ];
        })}
        <span />
        <div className="ci-track ci-axis">
          {steps(lo, hi).map((t) => (
            <span key={t} style={{ left: `${x(t)}%` }}>
              {t > 0 ? `+${t}` : t}
            </span>
          ))}
        </div>
      </div>
      <dl className="ci-vals">
        {dirs.map(([k, name]) => {
          const d = report.directions[k];
          return (
            <div key={k}>
              <dt>{name}</dt>
              <dd className="num">
                {fmt(d.bss, 2)} <span>[{fmt(d.ci90[0], 2)}, {fmt(d.ci90[1], 2)}]</span>
              </dd>
            </div>
          );
        })}
      </dl>
      <figcaption className="caption">
        Pooled Brier skill score on covered rows with its 90% block-bootstrap interval (1-hour blocks). Above 0 means better than climatology on this window only.
      </figcaption>
    </figure>
  );
}

export default function Model() {
  return (
    <div className="page model">
      <div className="page-head">
        <h1>Model backtest</h1>
        <Backtest />
      </div>
      <section>
        <p className="lede narrow">
          <span className="lead">Walk-forward test of the v1 logistic model.</span> {report.rows} rows from <span className="nw">{day(report.from_ts)}</span> to{" "}
          <span className="nw">{day(report.to_ts)} UTC</span>, horizon {report.horizon / 60} min, K = {report.k} ticks.
        </p>
        <p className="caption">
          Model hash <code>{report.model_hash}</code>. {((report.to_ts - report.from_ts) / 86400).toFixed(1)} days of data on a thin pool. Not evidence of skill.
        </p>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Brier skill and 90% interval</h2>
          <Backtest />
        </div>
        <Interval />
      </section>

      <div className="rel-grid">
        {dirs.map(([k, name]) => {
          const d = report.directions[k];
          return (
            <section key={k} className="panel">
              <div className="panel-head">
                <h2>
                  {name}: {d.verdict}
                </h2>
                <Backtest />
              </div>
              <p className="caption">
                Coverage <span className="num">{fmt(d.coverage)}</span> ({d.covered_rows} of {d.test_rows} test rows)
              </p>
              <Reliability name={name} d={d} />
            </section>
          );
        })}
      </div>
    </div>
  );
}
