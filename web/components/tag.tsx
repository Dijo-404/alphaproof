import { LIVE } from "@/lib/chain";

export type Label = "LIVE" | "BASELINE" | "BACKTEST" | "SIMULATED" | "NOT LIVE YET" | "INFO";

export function Tag({ label }: { label: Label }) {
  return <span className={`tag tag-${label.replace(/ /g, "-").toLowerCase()}`}>{label === "LIVE" ? LIVE : label}</span>;
}

export function Stamp({ block }: { block: number }) {
  return (
    <span className="stamp" title="Read at this block">
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
        <circle cx="6" cy="6" r="5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="6" cy="6" r="2" fill="currentColor" />
      </svg>
      Block {block.toLocaleString("en-US")}
    </span>
  );
}

export const short = (h: string, n = 6) => `${h.slice(0, n + 2)}…${h.slice(-4)}`;
