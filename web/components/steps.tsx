"use client";

import { useRef } from "react";
import { motion, useScroll, useTransform, type MotionValue } from "framer-motion";

type Step = { name: string; text: string; code: string };

function Card({ s, i, n, p }: { s: Step; i: number; n: number; p: MotionValue<number> }) {
  const range = [(i + 0.5) / n, (i + 1.5) / n];
  const scale = useTransform(p, range, [1, i < n - 1 ? 0.96 : 1]);
  const opacity = useTransform(p, range, [1, i < n - 1 ? 0.6 : 1]);
  return (
    <motion.li className="step" style={{ "--i": i, scale, opacity } as never}>
      <h3>
        <span className="step-n num">{String(i + 1).padStart(2, "0")}</span>
        <span className="step-sep" aria-hidden="true">
          —
        </span>
        {s.name}
      </h3>
      <p>{s.text}</p>
      <code>{s.code}</code>
    </motion.li>
  );
}

export function Steps({ steps }: { steps: Step[] }) {
  const ref = useRef<HTMLOListElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  return (
    <ol ref={ref} className="steps">
      {steps.map((s, i) => (
        <Card key={s.name} s={s} i={i} n={steps.length} p={scrollYProgress} />
      ))}
    </ol>
  );
}
