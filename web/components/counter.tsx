"use client";

import { useEffect, useRef } from "react";
import { animate } from "animejs";

export function Counter({ value, digits = 0, suffix = "" }: { value: number; digits?: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);
  const text = (v: number) => `${v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}${suffix}`;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      shown.current = value;
      el.textContent = text(value);
      return;
    }
    const o = { v: shown.current };
    const a = animate(o, {
      v: value,
      duration: 900,
      ease: "outQuart",
      onUpdate: () => {
        shown.current = o.v;
        el.textContent = text(o.v);
      },
    });
    return () => {
      a.pause();
    };
  }, [value]);

  return (
    <span ref={ref} className="num">
      {text(value)}
    </span>
  );
}
