"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { motion } from "framer-motion";
import { NETWORK } from "@/lib/chain";
import { useSession } from "@/lib/session";
import { Mark } from "./mark";
import { short } from "./tag";

const items = [
  { href: "/dashboard", name: "Overview", d: "M3 3h5v5H3zM10 3h5v3h-5zM10 8h5v7h-5zM3 10h5v5H3z" },
  { href: "/verify", name: "Verify", d: "M3.5 9.5l3.5 3.5 7.5-8" },
  { href: "/agent", name: "Agent", d: "M3 4h12v8H8l-3 3v-3H3z" },
  { href: "/model", name: "Model", d: "M3 15V9M7.5 15V5M12 15v-4M16 15V3" },
];

function Icon({ d }: { d: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

export function Sidebar() {
  const path = usePathname();
  const { session, signOut } = useSession();
  const [open, setOpen] = useState(false);

  return (
    <aside className={`side ${open ? "side-open" : ""}`}>
      <div className="side-top">
        <Link href="/" className="brand">
          <Mark /> AlphaProof
        </Link>
        <button type="button" className="side-toggle" aria-expanded={open} aria-controls="side-nav" onClick={() => setOpen(!open)}>
          {open ? "Close" : "Menu"}
        </button>
      </div>
      <nav id="side-nav" aria-label="Dashboard" className="side-nav">
        {items.map((it) => {
          const active = path === it.href;
          return (
            <Link key={it.href} href={it.href} className={`side-link ${active ? "is-active" : ""}`} aria-current={active ? "page" : undefined} onClick={() => setOpen(false)}>
              {active && <motion.span layoutId="side-active" className="side-active" transition={{ duration: 0.25, ease: [0.2, 0.7, 0.2, 1] }} />}
              <Icon d={it.d} />
              <span>{it.name}</span>
            </Link>
          );
        })}
      </nav>
      <div className="side-foot">
        {NETWORK === "TESTNET" && <span className="net">Testnet</span>}
        {session === undefined ? null : session?.mode === "wallet" ? (
          <div className="who">
            <span className="mono">{short(session.address, 4)}</span>
            <button type="button" className="quiet-link" onClick={signOut}>
              Sign out
            </button>
          </div>
        ) : (
          <div className="who">
            <span>{session ? "Without a wallet" : "Not signed in"}</span>
            <Link href="/login" className="quiet-link">
              {session ? "Connect" : "Sign in"}
            </Link>
          </div>
        )}
      </div>
    </aside>
  );
}
