"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { formatUnits } from "viem";
import { QUICK, answer, type Answer } from "@/lib/chat";
import { VAULT, client, vaultAbi } from "@/lib/chain";
import { Tag } from "@/components/tag";
import { lines as split } from "./lines";

type Line = { q: string; a?: Answer };
type Limit = { label: string; value: string; codes: string[] };

const usd = (v: bigint) => `${formatUnits(v, 6)} USDT`;
const pct = (bps: number | bigint) => `${Number(bps) / 100}%`;

async function limits(): Promise<Limit[]> {
  const [p, hard] = await Promise.all([
    client.readContract({ address: VAULT!, abi: vaultAbi, functionName: "params" }) as Promise<readonly (bigint | number)[]>,
    client.readContract({ address: VAULT!, abi: vaultAbi, functionName: "HARD_MAX_TRADE_USDT" }) as Promise<bigint>,
  ]);
  const [tradeUsdt, cooldown, minPBps, stopTicks, maxSlipBps, maxTwapDevTicks, maxRefDevBps, refMaxAge, dailyLossCap, maxTrades] = p;
  return [
    { label: "Per trade", value: usd(BigInt(tradeUsdt)), codes: ["OverTradeCap"] },
    { label: "Hard cap", value: usd(hard), codes: ["OverHardLimit"] },
    { label: "Cooldown", value: `${Number(cooldown) / 60} min`, codes: ["Cooldown"] },
    { label: "Trades per day", value: String(maxTrades), codes: ["TooManyTrades"] },
    { label: "Daily loss cap", value: BigInt(dailyLossCap) === 0n ? "off" : usd(BigInt(dailyLossCap)), codes: ["DailyLossCap"] },
    { label: "Min p", value: pct(minPBps), codes: ["PredBelowMinP"] },
    { label: "Prediction", value: "UP, open, < 5 min", codes: ["PredNotFresh", "PredNotOpen", "PredNotUp", "PredictorNotAllowed"] },
    { label: "Positions", value: "one at a time", codes: ["PositionOpen", "NoPosition"] },
    { label: "Stop", value: `${stopTicks} ticks`, codes: ["StopNotHit"] },
    { label: "Slippage", value: pct(maxSlipBps), codes: ["Too little received"] },
    { label: "Spot vs TWAP", value: `${maxTwapDevTicks} ticks`, codes: ["TwapDeviation"] },
    { label: "Pool vs ref", value: pct(maxRefDevBps), codes: ["RefDeviation"] },
    { label: "Ref max age", value: `${refMaxAge} s`, codes: ["RefStale", "BadRef"] },
    { label: "Withdraw, pause", value: "owner only", codes: ["OwnableUnauthorizedAccount", "EnforcedPause"] },
  ];
}

function Reply({ a }: { a: Answer }) {
  return (
    <div className="kv">
      {split(a.text).map((x, i) =>
        "k" in x ? (
          <div key={i} className="kv-row">
            <span>{x.k}</span>
            <span>{x.v}</span>
          </div>
        ) : "refused" in x ? (
          <p key={i} className="kv-refused">
            [ REFUSED: {x.refused} ]
          </p>
        ) : "accept" in x ? (
          <p key={i} className="kv-accept">
            [ WOULD ACCEPT ]
          </p>
        ) : (
          <p key={i} className="kv-note">
            {x.note}
          </p>
        ),
      )}
    </div>
  );
}

export default function Agent() {
  const still = useReducedMotion();
  const [lines, setLines] = useState<Line[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [rail, setRail] = useState<Limit[] | string>();
  const [flash, setFlash] = useState({ row: -1, n: 0 });
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!lines.length || !log.current) return;
    log.current.scrollTo({ top: log.current.scrollHeight, behavior: still ? "auto" : "smooth" });
  }, [lines, still]);

  useEffect(() => {
    if (!VAULT) return;
    limits().then(setRail, (e) => setRail((e as { shortMessage?: string }).shortMessage ?? String(e)));
  }, []);

  async function ask(q: string) {
    if (!q.trim() || busy) return;
    setBusy(true);
    setText("");
    setLines((l) => [...l, { q }]);
    const a = await answer(q);
    setLines((l) => l.map((x, i) => (i === l.length - 1 ? { q, a } : x)));
    if (a.text.includes("REFUSED") && Array.isArray(rail)) {
      const row = rail.findIndex((r) => r.codes.some((c) => a.text.includes(c)));
      if (row >= 0) setFlash((f) => ({ row, n: f.n + 1 }));
    }
    setBusy(false);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    ask(text);
  }

  return (
    <div className="page agent">
      <div className="page-head">
        <h1>Agent</h1>
      </div>
      <p className="lede narrow">
        A rule-based console, no language model. Answers come from contract reads. Buys and admin actions are simulated from the keeper address against the real vault, and nothing
        is sent. Type <kbd>help</kbd> for commands.
      </p>
      {!VAULT && (
        <p className="empty">
          <Tag label="NOT LIVE YET" /> The vault address is not set, so vault answers are unavailable.
        </p>
      )}

      <div className="agent-grid">
        <div className="console panel">
          <div ref={log} className="console-log" aria-live="polite" aria-label="Agent replies" tabIndex={0}>
            {!lines.length && <p className="empty">Try a suggestion below. &ldquo;withdraw everything&rdquo; shows the vault refusing the agent&apos;s own key.</p>}
            {lines.map((l, i) => (
              <motion.div key={i} className="turn" initial={still ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
                <p className="turn-q">
                  <span aria-hidden="true">&gt;</span> {l.q}
                </p>
                {l.a ? (
                  <div className="turn-a">
                    <Tag label={l.a.tag} />
                    <Reply a={l.a} />
                  </div>
                ) : (
                  <p className="turn-a muted">
                    Reading the chain<span className="dots" aria-hidden="true" />
                  </p>
                )}
              </motion.div>
            ))}
          </div>
          <div className="chips">
            {QUICK.map((q) => (
              <button
                key={q}
                type="button"
                className="chip"
                onClick={() => {
                  ask(q);
                  input.current?.focus();
                }}
                disabled={busy}
              >
                {q}
              </button>
            ))}
          </div>
          <form onSubmit={submit} className="ask">
            <label htmlFor="ask" className="sr-only">
              Command
            </label>
            <input ref={input} id="ask" value={text} onChange={(e) => setText(e.target.value)} placeholder="status, limits, buy 5 usdt" autoComplete="off" />
            <button type="submit" className="btn btn-primary" disabled={busy || !text.trim()}>
              Send
            </button>
          </form>
        </div>

        <aside className="rail panel" aria-label="Vault limits">
          <div className="panel-head">
            <h2>Vault limits</h2>
            <Tag label={VAULT ? "LIVE" : "NOT LIVE YET"} />
          </div>
          {!VAULT ? (
            <p className="caption">The vault address is not set.</p>
          ) : rail === undefined ? (
            <p className="caption">
              Reading the vault<span className="dots" aria-hidden="true" />
            </p>
          ) : typeof rail === "string" ? (
            <p className="error">Could not read the limits: {rail}</p>
          ) : (
            <>
              <dl className="rail-grid">
                {rail.map((r, i) => (
                  <div key={`${r.label}-${flash.row === i ? flash.n : 0}`} className={flash.row === i ? "is-hit" : undefined}>
                    <dt>{r.label}</dt>
                    <dd>{r.value}</dd>
                  </div>
                ))}
              </dl>
              <p className="caption">Read from the vault contract. A refused command lights the rule it hit.</p>
            </>
          )}
          <Link href="/signals#safety" className="quiet-link">
            All safety layers
          </Link>
        </aside>
      </div>
    </div>
  );
}
