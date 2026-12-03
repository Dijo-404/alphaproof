"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { MotionConfig, motion } from "framer-motion";
import { NETWORK, client, hsk } from "@/lib/chain";
import { useSession } from "@/lib/session";
import { Mark } from "./mark";
import { short } from "./tag";

const items = [
  { href: "/dashboard", name: "Overview", d: "M3 3h5v5H3zM10 3h5v3h-5zM10 8h5v7h-5zM3 10h5v5H3z" },
  { href: "/verify", name: "Verify", d: "M3.5 9.5l3.5 3.5 7.5-8" },
  { href: "/agent", name: "Agent", d: "M3 4h12v8H8l-3 3v-3H3z" },
  { href: "/model", name: "Model", d: "M3 15V9M7.5 15V5M12 15v-4M16 15V3" },
  { href: "/signals", name: "Signals", d: "M3 5h12v8H3zM3 8h12M6 11h2" },
];

function Icon({ d }: { d: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

function Hud() {
  const [utc, setUtc] = useState("");
  const [block, setBlock] = useState<number>();
  useEffect(() => {
    const tick = () => setUtc(new Date().toISOString().slice(11, 16));
    const head = () => client.getBlockNumber().then((b) => setBlock(Number(b)), () => setBlock(undefined));
    tick();
    head();
    const a = setInterval(tick, 10_000);
    const b = setInterval(head, 30_000);
    return () => {
      clearInterval(a);
      clearInterval(b);
    };
  }, []);
  return (
    <div className="side-hud mono" aria-label="Chain status">
      <span>{NETWORK === "TESTNET" ? <span className="net">Testnet</span> : "Mainnet"}</span>
      <span>Chain {hsk.id}</span>
      <span>Block {block === undefined ? "…" : block.toLocaleString("en-US")}</span>
      <span>UTC {utc || "--:--"}</span>
    </div>
  );
}

export function Sidebar() {
  const path = usePathname();
  const router = useRouter();
  const { session, signOut } = useSession();
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const nav = useRef<HTMLElement>(null);

  useEffect(() => setOpen(false), [path]);

  useEffect(() => {
    if (!open) return;
    nav.current?.querySelector<HTMLElement>("a")?.focus();
    const lock = window.matchMedia("(max-width: 860px)").matches;
    if (lock) document.body.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      if (lock) document.body.style.overflow = "";
    };
  }, [open]);

  const leave = () => {
    signOut();
    router.push("/login");
  };

  return (
    <>
      {open && <div className="side-scrim" onClick={() => setOpen(false)} aria-hidden="true" />}
      <aside className={`side ${open ? "side-open" : ""}`}>
        <div className="side-top">
          <Link href="/" className="brand">
            <Mark /> AlphaProof
          </Link>
          <button ref={toggle} type="button" className="side-toggle" aria-expanded={open} aria-controls="side-drawer" onClick={() => setOpen(!open)}>
            {open ? "Close" : "Menu"}
          </button>
        </div>
        <div id="side-drawer" className="side-drawer">
          <div className="side-inner">
            <nav ref={nav} aria-label="Dashboard" className="side-nav">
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
              <Hud />
              {session === undefined ? (
                <div className="who" />
              ) : session?.mode === "wallet" ? (
                <div className="who">
                  <span className="mono">{short(session.address, 4)}</span>
                  <button type="button" className="quiet-link" onClick={leave}>
                    Sign out
                  </button>
                </div>
              ) : session ? (
                <div className="who">
                  <Link href="/login" className="quiet-link">
                    Connect a wallet
                  </Link>
                  <button type="button" className="quiet-link" onClick={leave}>
                    Leave
                  </button>
                </div>
              ) : (
                <div className="who">
                  <span>Not signed in</span>
                  <Link href="/login" className="quiet-link">
                    Sign in
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

export function Frame({ children }: { children: ReactNode }) {
  const path = usePathname();
  return (
    <MotionConfig reducedMotion="user">
      <div className="shell">
        <Sidebar />
        <main className="pane">
          <motion.div key={path} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.24, ease: [0.2, 0.7, 0.2, 1] }}>
            {children}
          </motion.div>
        </main>
      </div>
    </MotionConfig>
  );
}
