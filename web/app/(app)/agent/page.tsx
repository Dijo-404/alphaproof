"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { QUICK, answer, type Answer } from "@/lib/chat";
import { VAULT } from "@/lib/chain";
import { Tag } from "@/components/tag";

type Line = { q: string; a?: Answer };

export default function Agent() {
  const still = useReducedMotion();
  const [lines, setLines] = useState<Line[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
  }, [lines, still]);

  async function ask(q: string) {
    if (!q.trim() || busy) return;
    setBusy(true);
    setText("");
    setLines((l) => [...l, { q }]);
    const a = await answer(q);
    setLines((l) => l.map((x, i) => (i === l.length - 1 ? { q, a } : x)));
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

      <div className="console panel">
        <div className="console-log" aria-live="polite">
          {!lines.length && <p className="empty">Try a suggestion below. &ldquo;withdraw everything&rdquo; shows the vault refusing the agent&apos;s own key.</p>}
          {lines.map((l, i) => (
            <motion.div key={i} className="turn" initial={still ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
              <p className="turn-q">
                <span aria-hidden="true">&gt;</span> {l.q}
              </p>
              {l.a ? (
                <p className="turn-a">
                  <Tag label={l.a.tag} /> <span>{l.a.text}</span>
                </p>
              ) : (
                <p className="turn-a muted">Reading the chain</p>
              )}
            </motion.div>
          ))}
          <div ref={end} />
        </div>
        <div className="chips">
          {QUICK.map((q) => (
            <button key={q} type="button" className="chip" onClick={() => ask(q)} disabled={busy}>
              {q}
            </button>
          ))}
        </div>
        <form onSubmit={submit} className="ask">
          <label htmlFor="ask" className="sr-only">
            Command
          </label>
          <input id="ask" value={text} onChange={(e) => setText(e.target.value)} placeholder="status, limits, buy 5 usdt" autoComplete="off" />
          <button type="submit" className="btn btn-primary" disabled={busy || !text.trim()}>
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
