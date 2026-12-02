"use client";

import { useState, type FormEvent } from "react";
import { QUICK, answer, type Answer } from "@/lib/chat";
import { LIVE, VAULT } from "@/lib/chain";

type Line = { q: string; a?: Answer };

const tagColor: Record<Answer["tag"], string> = {
  LIVE: "#0a7d32",
  SIMULATED: "#8a5a00",
  INFO: "#555",
  "NOT LIVE YET": "#a00",
};

export default function Agent() {
  const [lines, setLines] = useState<Line[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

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
    <main style={{ maxWidth: 720, margin: "0 auto", padding: 16, fontFamily: "system-ui, sans-serif" }}>
      <h1>Agent console</h1>
      <p>
        Rule-based, no LLM. Answers come from contract reads. Buys and admin actions are simulated from the keeper
        address against the real vault; nothing is sent. Type <code>help</code> for commands.
      </p>
      {!VAULT && (
        <p>
          <strong style={{ color: tagColor["NOT LIVE YET"] }}>NOT LIVE YET</strong> The vault address is not set, so
          vault answers are unavailable.
        </p>
      )}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        {QUICK.map((q) => (
          <button key={q} type="button" onClick={() => ask(q)} disabled={busy}>
            {q}
          </button>
        ))}
      </div>
      <div aria-live="polite" style={{ border: "1px solid #ccc", borderRadius: 6, padding: 12, minHeight: 200 }}>
        {lines.map((l, i) => (
          <div key={i} style={{ marginBottom: 12 }}>
            <div>
              <strong>&gt; {l.q}</strong>
            </div>
            {l.a ? (
              <div>
                <span style={{ color: tagColor[l.a.tag], fontWeight: 700, marginRight: 8 }}>[{l.a.tag === "LIVE" ? LIVE : l.a.tag}]</span>
                <span style={{ overflowWrap: "anywhere" }}>{l.a.text}</span>
              </div>
            ) : (
              <div>…</div>
            )}
          </div>
        ))}
      </div>
      <form onSubmit={submit} style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <label htmlFor="ask" style={{ position: "absolute", left: -9999 }}>
          Command
        </label>
        <input
          id="ask"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="status, limits, buy 5 usdt, ..."
          style={{ flex: 1, padding: 8 }}
          autoComplete="off"
        />
        <button type="submit" disabled={busy}>
          Send
        </button>
      </form>
    </main>
  );
}
