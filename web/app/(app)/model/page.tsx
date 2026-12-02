import { report, type Direction } from "@/lib/report";
import { Tag } from "@/components/tag";

export const metadata = { title: "AlphaProof model backtest" };

const axis = "#7a8392";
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
    <figure style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${s + 2 * m} ${s + 2 * m}`} width="100%" style={{ maxWidth: 340 }} role="img" aria-label={`${name} reliability diagram, BACKTEST`}>
        <rect x={m} y={m} width={s} height={s} fill="none" stroke="rgba(220,228,240,0.1)" />
        {ticks.map((t) => (
          <g key={t} fill={axis} fontSize={10}>
            <text x={x(t)} y={m + s + 14} textAnchor="middle">{t}</text>
            <text x={m - 6} y={y(t) + 3} textAnchor="end">{t}</text>
          </g>
        ))}
        <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke={axis} strokeDasharray="4 4" />
        {d.reliability.map((b) => (
          <circle key={b.lo} cx={x(b.mean_p)} cy={y(b.observed)} r={3 + 9 * Math.sqrt(b.rows / max)} fill={ink} fillOpacity={0.6} stroke={ink}>
            <title>{`p ${b.lo.toFixed(1)}-${b.hi.toFixed(1)}: ${b.rows} rows, mean p ${b.mean_p.toFixed(3)}, observed ${b.observed.toFixed(3)} (BACKTEST)`}</title>
          </circle>
        ))}
        <text x={m + s / 2} y={s + 2 * m - 4} textAnchor="middle" fill={axis} fontSize={11}>mean predicted p</text>
        <text x={10} y={m + s / 2} textAnchor="middle" fill={axis} fontSize={11} transform={`rotate(-90 10 ${m + s / 2})`}>observed rate</text>
      </svg>
      <figcaption className="caption">
        {name} reliability on all {d.test_rows} test rows, covered or not <Backtest />. Dots on the dashed line are calibrated. Dot area grows with the rows in the bin.
      </figcaption>
    </figure>
  );
}

function Interval() {
  const w = 520;
  const m = 60;
  const row = 44;
  const vals = dirs.flatMap(([k]) => [report.directions[k].bss, ...report.directions[k].ci90]).filter((v): v is number => v !== null);
  const lo = Math.min(0, ...vals);
  const hi = Math.max(0, ...vals);
  const pad = (hi - lo || 1) * 0.08;
  const x = (v: number) => m + ((v - lo + pad) / (hi - lo + 2 * pad)) * (w - 2 * m);
  const h = row * dirs.length + 40;
  return (
    <figure style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" aria-label="Pooled Brier skill score with 90% block-bootstrap interval, BACKTEST">
        <line x1={x(0)} y1={8} x2={x(0)} y2={h - 24} stroke={axis} strokeDasharray="4 4" />
        <text x={x(0)} y={h - 8} textAnchor="middle" fill={axis} fontSize={11}>0 = climatology</text>
        {dirs.map(([k, name], i) => {
          const d = report.directions[k];
          const cy = 24 + i * row;
          const [a, b] = d.ci90;
          return (
            <g key={k}>
              <text x={8} y={cy + 4} fill={axis} fontSize={12}>{name}</text>
              {a !== null && b !== null && (
                <g stroke={ink} strokeWidth={2}>
                  <line x1={x(a)} y1={cy} x2={x(b)} y2={cy} />
                  <line x1={x(a)} y1={cy - 6} x2={x(a)} y2={cy + 6} />
                  <line x1={x(b)} y1={cy - 6} x2={x(b)} y2={cy + 6} />
                </g>
              )}
              {d.bss !== null && <circle cx={x(d.bss)} cy={cy} r={5} fill={ink} />}
              <text x={x(d.bss ?? lo)} y={cy - 10} textAnchor="middle" fill="#e8ebef" fontSize={11}>
                {`${fmt(d.bss, 2)} [${fmt(a, 2)}, ${fmt(b, 2)}]`}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="caption">
        Pooled Brier skill score on covered rows with its 90% block-bootstrap interval (1-hour blocks) <Backtest />. Above 0
        means better than climatology on this window only.
      </figcaption>
    </figure>
  );
}

export default function Model() {
  return (
    <div className="page">
      <div className="page-head">
        <h1>Model backtest</h1>
        <Backtest />
      </div>
      <section>
        <p className="lede narrow">
          Walk-forward test of the v1 logistic model, {report.rows} rows from {day(report.from_ts)} to {day(report.to_ts)} UTC,
          horizon {report.horizon / 60} min, K = {report.k} ticks. <Backtest />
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
              Coverage {fmt(d.coverage)} ({d.covered_rows} of {d.test_rows} test rows) <Backtest />
            </p>
            <Reliability name={name} d={d} />
          </section>
        );
      })}
    </div>
  );
}
