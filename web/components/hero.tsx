"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useScroll, useTransform } from "framer-motion";
import type { Deck, Slab } from "./register";
import { Ink } from "./ink";
import { read } from "@/lib/session";

const Register = dynamic(() => import("./register").then((m) => m.Register), {
  ssr: false,
});

const two = (n: number) => String(Math.max(0, Math.floor(n))).padStart(2, "0");
const hhmm = (at: number) => (at ? new Date(at * 1000).toISOString().slice(11, 16) + " UTC" : "");

function caption(s: Slab) {
  if (s.kind === "EMPTY") return ["NEXT SLOT", s.note ?? ""];
  if (s.kind === "ABSTAIN") return ["ABSTENTION", s.note ?? "", hhmm(s.at)];
  return [
    `CALL #${s.id}`,
    `${s.kind} > ${s.k} TICKS`,
    `${((s.p ?? 0) * 100).toFixed(1)}%`,
    s.status.toUpperCase(),
    ...(s.brier === undefined ? [] : [`BRIER ${s.brier.toFixed(4)}`]),
  ];
}

function Clock({ block, lastAt, chain }: { block: number; lastAt: number; chain: string }) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now() / 1000);
    const t = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(t);
  }, []);
  const d = new Date(now * 1000);
  const left = lastAt ? lastAt + 600 - now : 0;
  return (
    <>
      <div className="hud hud-bl">
        <span>Each card is one record, newest in front</span>
        <span>
          {chain} · Block {block.toLocaleString("en-US")}
        </span>
      </div>
      <div className="hud hud-br">
        <span>{now ? `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} UTC` : "--:--:-- UTC"}</span>
        <span>
          {!now || !lastAt ? "Next cycle --:--" : left > 0 ? `Next cycle ${two(left / 60)}:${two(left % 60)}` : "Next cycle due"}
        </span>
      </div>
    </>
  );
}

export function Hero({
  slabs,
  count,
  live,
  block,
  lastAt,
  chain,
  testnet,
  children,
}: {
  slabs: Slab[];
  count: number;
  live: boolean;
  block: number;
  lastAt: number;
  chain: string;
  testnet: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const deck = useRef<Deck | null>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const fade = useTransform(scrollYProgress, [0, 0.25], [1, 0]);
  const lift = useTransform(scrollYProgress, [0, 0.25], [0, -24]);
  const hud = useTransform(scrollYProgress, [0.85, 1], [1, 0]);
  const x = useTransform(scrollYProgress, [0, 0.25], ["68%", "50%"]);
  const [ready, setReady] = useState(false);
  const [focus, setFocus] = useState(slabs.length - 1);
  const [href, setHref] = useState("/login");
  const done = useCallback(() => setReady(true), []);
  useEffect(() => {
    if (read()) setHref("/dashboard");
    const t = setTimeout(done, 1200);
    return () => clearTimeout(t);
  }, [done]);

  const s = slabs[focus] ?? slabs[slabs.length - 1];
  const real = count > 0;

  return (
    <div ref={ref} className="hero-track">
      <section className="hero" data-ready={ready || undefined}>
        <div className="blueprint" aria-hidden="true" />
        <Register slabs={slabs} progress={scrollYProgress} deck={deck} onReady={done} onFocus={setFocus} />
        <motion.div className="hero-shade" style={{ opacity: fade }} aria-hidden="true" />
        <div className="grain" aria-hidden="true" />

        <div className="loader" aria-hidden="true">
          <div className="loader-row">
            <span>Reading the record</span>
            <span>{real ? `${count} entries` : "No entries yet"}</span>
          </div>
          <div className="loader-bar" />
        </div>

        <motion.div className="hero-copy" style={{ opacity: fade, y: lift }}>
          <p className="hud-inline rise">[ AI agent record on HSK Chain ]</p>
          <h1 className="display">
            <Ink>Sealed</Ink> before the market answers
          </h1>
          <p className="lede two rise" style={{ animationDelay: "80ms" }}>
            <b>An AI agent trading {testnet ? "mock tWHSK/tUSDT tokens on our own testnet pool" : "WHSK/USDT on HSKSwap"} commits each prediction, and each abstention, to HSK Chain.</b> The contract scores it from
            the pool&apos;s own TWAP, and anyone can recompute the score.
          </p>
          <div className="actions rise" style={{ animationDelay: "160ms" }}>
            {live ? (
              <Link href={href} className="btn btn-primary">
                Open the record
              </Link>
            ) : (
              <a href="#how" className="btn btn-primary">
                See what will be recorded
              </a>
            )}
            <a href="#how" className="bracket">
              How scoring works
            </a>
          </div>
          <div className="rise" style={{ animationDelay: "240ms" }}>
            {children}
          </div>
        </motion.div>

        <motion.div className="focus-box" style={{ left: x, opacity: hud }}>
          {s && (
            <AnimatePresence mode="wait" initial={false}>
              <motion.p
                key={s.key}
                className="focus-cap"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
              >
                {caption(s).filter(Boolean).join(" · ")}
                {s.href && (
                  <>
                    {" · "}
                    <a href={s.href} target="_blank" rel="noreferrer">
                      open tx →
                    </a>
                  </>
                )}
              </motion.p>
            </AnimatePresence>
          )}
          <div className="scrub">
            <button type="button" onClick={() => deck.current?.step(1)} disabled={!real}>
              [ Older ]
            </button>
            <span className="num">{real ? `${two(count - slabs.length + focus + 1)} of ${two(count)}` : "-- of --"}</span>
            <span className="scrub-rule" aria-hidden="true">
              <i style={{ transform: `scaleX(${slabs.length > 1 ? focus / (slabs.length - 1) : 1})` }} />
            </span>
            <button type="button" onClick={() => deck.current?.step(-1)} disabled={!real}>
              [ Newer ]
            </button>
          </div>
        </motion.div>

        {real && (
          <ol className="records" aria-label="Records on chain, newest first">
            {slabs
              .map((r, i) => ({ r, i }))
              .reverse()
              .map(({ r, i }) => (
                <li key={r.key}>
                  <a href={r.href} target="_blank" rel="noreferrer" onFocus={() => deck.current?.focus(i)}>
                    {caption(r).filter(Boolean).join(" ")}
                  </a>
                </li>
              ))}
          </ol>
        )}

        <motion.div className="hud-wrap" style={{ opacity: hud }}>
          <Clock block={block} lastAt={lastAt} chain={chain} />
        </motion.div>
      </section>
    </div>
  );
}
