"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Mark } from "./mark";
import { read } from "@/lib/session";

const links = [
  ["#how", "01", "How it works"],
  ["#limits", "02", "Limits"],
  ["#check", "03", "Check it"],
  ["/model", "04", "Model"],
  ["/signals", "05", "Signals"],
] as const;

export function Topbar({ testnet }: { testnet: boolean }) {
  const [float, setFloat] = useState(false);
  const [href, setHref] = useState("/login");
  useEffect(() => {
    if (read()) setHref("/dashboard");
    const on = () => setFloat(scrollY > 80);
    on();
    addEventListener("scroll", on, { passive: true });
    return () => removeEventListener("scroll", on);
  }, []);
  return (
    <header className="topbar" data-float={float || undefined}>
      <Link href="/" className="brand">
        <Mark /> AlphaProof
      </Link>
      <nav aria-label="Main">
        {links.map(([h, n, t]) =>
          h.startsWith("#") ? (
            <a key={h} href={h}>
              <i>[{n}]</i> {t}
            </a>
          ) : (
            <Link key={h} href={h}>
              <i>[{n}]</i> {t}
            </Link>
          ),
        )}
      </nav>
      <div className="topbar-end">
        {testnet && <span className="net">Testnet</span>}
        <Link href={href} className="btn btn-primary btn-small">
          Open the record
        </Link>
      </div>
    </header>
  );
}
