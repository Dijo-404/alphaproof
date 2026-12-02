"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from "framer-motion";
import type { Slab } from "./register";

const Register = dynamic(() => import("./register").then((m) => m.Register), {
  ssr: false,
});

const two = (n: number) => String(Math.max(0, Math.floor(n))).padStart(2, "0");

function Clock({
  block,
  lastAt,
  chain,
}: {
  block: number;
  lastAt: number;
  chain: string;
}) {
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
        <span>{chain}</span>
        <span>Block {block.toLocaleString("en-US")}</span>
      </div>
      <div className="hud hud-br">
        <span>
          {now
            ? `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} UTC`
            : "--:--:-- UTC"}
        </span>
        <span>
          {!now || !lastAt
            ? "Next cycle --:--"
            : left > 0
              ? `Next cycle ${two(left / 60)}:${two(left % 60)}`
              : "Next cycle due"}
        </span>
      </div>
    </>
  );
}

export function Hero({
  slabs,
  block,
  lastAt,
  chain,
  children,
}: {
  slabs: Slab[];
  block: number;
  lastAt: number;
  chain: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start start", "end end"],
  });
  const still = useReducedMotion();
  const fade = useTransform(scrollYProgress, [0.08, 0.4], [1, still ? 1 : 0.12]);
  const [ready, setReady] = useState(false);
  const done = useCallback(() => setReady(true), []);
  useEffect(() => {
    const t = setTimeout(done, 2600);
    return () => clearTimeout(t);
  }, [done]);
  const rise = (d: number) =>
    still
      ? {}
      : {
          initial: { opacity: 0, y: 16 },
          animate: ready ? { opacity: 1, y: 0 } : {},
          transition: { duration: 0.7, delay: d, ease: [0.2, 0.7, 0.2, 1] },
        };

  return (
    <div ref={ref} className="hero-track">
      <section className="hero">
        <div className="blueprint" aria-hidden="true" />
        <Register slabs={slabs} progress={scrollYProgress} onReady={done} />
        <div className="hero-shade" aria-hidden="true" />
        <div className="grain" aria-hidden="true" />

        <AnimatePresence>
          {!ready && !still && (
            <motion.div
              className="loader"
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4 }}
              aria-hidden="true"
            >
              <div className="loader-row">
                <span>Reading the record</span>
                <span>{slabs.length} entries</span>
              </div>
              <div className="loader-bar" />
            </motion.div>
          )}
        </AnimatePresence>

        <motion.div className="hero-copy" style={{ opacity: fade }}>
          <motion.p className="hud-inline" {...rise(0.05)}>
            [ AI agent record on HSK Chain ]
          </motion.p>
          <motion.h1 className="display" {...rise(0.12)}>
            Sealed before the market answers
          </motion.h1>
          <motion.p className="lede" {...rise(0.22)}>
            An AI agent trading WHSK/USDT on HSKSwap commits each prediction,
            and each abstention, to HSK Chain. The contract scores it from the
            pool&apos;s own TWAP, and anyone can recompute the score.
          </motion.p>
          <motion.div className="actions" {...rise(0.32)}>
            <Link href="/login" className="btn btn-primary">
              Open the record
            </Link>
            <a href="#how" className="btn btn-quiet">
              How scoring works
            </a>
          </motion.div>
          <motion.div {...rise(0.42)}>{children}</motion.div>
        </motion.div>

        <Clock block={block} lastAt={lastAt} chain={chain} />
        <a href="#how" className="hud hud-bc">
          [ Scroll through the record ]
        </a>
      </section>
    </div>
  );
}
