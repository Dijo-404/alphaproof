"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { createPublicClient, custom, formatUnits, type Hex } from "viem";
import { QUICK, answer, recheck, type Answer, type Tx } from "@/lib/chat";
import { VAULT, client, hsk, vaultAbi } from "@/lib/chain";
import { ensureChain, eth, useSession } from "@/lib/session";
import { Tag, short } from "@/components/tag";
import { lines as split } from "./lines";

type Line = { q: string; a?: Answer };
type Limit = { label: string; value: string; codes: string[] };

const usd = (v: bigint) => `${formatUnits(v, 6)} USDT`;
const pct = (bps: number | bigint) => `${Number(bps) / 100}%`;

async function limits(): Promise<Limit[]> {
  const [p, hard, paused] = await Promise.all([
    client.readContract({ address: VAULT!, abi: vaultAbi, functionName: "params" }) as Promise<readonly (bigint | number)[]>,
    client.readContract({ address: VAULT!, abi: vaultAbi, functionName: "HARD_MAX_TRADE_USDT" }) as Promise<bigint>,
    client.readContract({ address: VAULT!, abi: vaultAbi, functionName: "paused" }) as Promise<boolean>,
  ]);
  const [tradeUsdt, cooldown, minPBps, stopTicks, maxSlipBps, maxTwapDevTicks, maxRefDevBps, refMaxAge, dailyLossCap, maxTrades] = p;
  return [
    { label: "Per trade", value: usd(BigInt(tradeUsdt)), codes: ["OverTradeCap", "tradeUsdt"] },
    { label: "Hard cap", value: usd(hard), codes: ["OverHardLimit"] },
    { label: "Cooldown", value: `${Number(cooldown) / 60} min`, codes: ["Cooldown", "cooldown"] },
    { label: "Trades per day", value: String(maxTrades), codes: ["TooManyTrades", "maxTradesPerDay"] },
    { label: "Daily loss cap", value: BigInt(dailyLossCap) === 0n ? "off" : usd(BigInt(dailyLossCap)), codes: ["DailyLossCap", "dailyLossCapUsdt"] },
    { label: "Min p", value: pct(minPBps), codes: ["PredBelowMinP", "minPBps"] },
    { label: "Prediction", value: "UP, open, < 5 min", codes: ["PredNotFresh", "PredNotOpen", "PredNotUp", "PredictorNotAllowed"] },
    { label: "Positions", value: "one at a time", codes: ["PositionOpen", "NoPosition"] },
    { label: "Stop", value: `${stopTicks} ticks`, codes: ["StopNotHit", "stopTicks"] },
    { label: "Slippage", value: pct(maxSlipBps), codes: ["Too little received", "maxSlipBps"] },
    { label: "Spot vs TWAP", value: `${maxTwapDevTicks} ticks`, codes: ["TwapDeviation", "maxTwapDevTicks"] },
    { label: "Pool vs ref", value: pct(maxRefDevBps), codes: ["RefDeviation", "maxRefDevBps"] },
    { label: "Ref max age", value: `${refMaxAge} s`, codes: ["RefStale", "BadRef", "refMaxAge"] },
    { label: "Paused", value: paused ? "yes" : "no", codes: ["EnforcedPause", "paused"] },
    { label: "Withdraw, pause", value: "owner only", codes: ["OwnableUnauthorizedAccount"] },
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

function Sign({ tx, status, onSign }: { tx: Tx; status?: string; onSign: () => void }) {
  const { session } = useSession();
  if (session?.mode !== "wallet") return <p className="kv-note">Only the vault owner {short(tx.owner)} can sign. Connect that wallet to send it; nothing is sent until you approve in the wallet.</p>;
  if (session.address.toLowerCase() !== tx.owner.toLowerCase())
    return <p className="kv-note">The connected wallet {short(session.address)} is not the vault owner {short(tx.owner)}, so there is nothing to sign.</p>;
  if (status) return <p className="kv-note">{status}</p>;
  return (
    <button type="button" className="btn btn-primary sign" onClick={onSign}>
      Sign with owner wallet
    </button>
  );
}

export default function Agent() {
  const still = useReducedMotion();
  const [lines, setLines] = useState<Line[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [rail, setRail] = useState<Limit[] | string>();
  const [flash, setFlash] = useState({ row: -1, n: 0 });
  const [sent, setSent] = useState<Record<number, string>>({});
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

  async function sign(i: number, q: string, tx: Tx) {
    const say = (m: string) => setSent((s) => ({ ...s, [i]: m }));
    const p = eth();
    if (!p) return say("No browser wallet found.");
    say("Waiting for the wallet");
    try {
      await ensureChain(p);
      if (Number(await p.request({ method: "eth_chainId" })) !== hsk.id) return say(`Not sent: the wallet is not on ${hsk.name}.`);
      const stale = await recheck(q, tx);
      if (stale) return say(stale);
      const hash = (await p.request({ method: "eth_sendTransaction", params: [{ from: tx.owner, to: tx.to, data: tx.data }] })) as Hex;
      say(`Sent ${short(hash)}, waiting for it to be mined`);
      const r = await createPublicClient({ chain: hsk, transport: custom(p) }).waitForTransactionReceipt({ hash });
      if (r.status !== "success") return say(`Reverted in block ${r.blockNumber} (${short(hash)}). Limits unchanged.`);
      say(`Mined in block ${r.blockNumber} (${short(hash)}). Limits re-read from the vault.`);
      const next = await limits();
      setRail(next);
      const row = next.findIndex((x) => x.codes.includes(tx.field));
      if (row >= 0) setFlash((f) => ({ row, n: f.n + 1 }));
    } catch (e) {
      say(`Not sent: ${(e as { shortMessage?: string; message?: string }).shortMessage ?? (e as Error).message ?? String(e)}`);
    }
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
        A rule-based console, no language model. Answers come from contract reads. Buys and withdraw are simulated from the keeper address against the real vault. Risk changes
        are tighten-only: a stricter value is simulated from the owner, then sent only if the owner signs in the wallet. Type <kbd>help</kbd> for commands.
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
                    {l.a.tag === "REFUSED" ? <span className="tag tag-refused">REFUSED</span> : <Tag label={l.a.tag} />}
                    <Reply a={l.a} />
                    {l.a.tx && <Sign tx={l.a.tx} status={sent[i]} onSign={() => sign(i, l.q, l.a!.tx!)} />}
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
            <input ref={input} id="ask" value={text} onChange={(e) => setText(e.target.value)} placeholder="risk, pnl, set cap 3" autoComplete="off" />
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
