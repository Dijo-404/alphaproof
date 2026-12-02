"use client";

import { useEffect, useRef } from "react";
import { animate, stagger } from "animejs";

export function Gates({ gates, children }: { gates: [string, string][]; children: React.ReactNode }) {
  const ref = useRef<HTMLDListElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const dd = el.querySelectorAll<HTMLElement>("dd");
    const box = el.getBoundingClientRect();
    if (box.top < innerHeight * 0.6) return;
    dd.forEach((d) => (d.style.opacity = "0"));
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        animate(dd, { opacity: [0, 1], translateY: [12, 0], delay: stagger(60), duration: 600, ease: "outExpo" });
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      dd.forEach((d) => (d.style.opacity = ""));
    };
  }, []);
  return (
    <dl ref={ref} className="gate-list">
      {gates.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd className="num">{v}</dd>
        </div>
      ))}
      {children}
    </dl>
  );
}
