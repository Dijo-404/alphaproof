"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { client, hsk, LIVE } from "@/lib/chain";
import { connect, eth, save, useSession } from "@/lib/session";
import { Mark } from "@/components/mark";
import { short } from "@/components/tag";

type Mode = "wallet" | "guest";

const ease: [number, number, number, number] = [0.2, 0.7, 0.2, 1];
const two = (n: number) => String(n).padStart(2, "0");

function useUtc() {
  const [now, setNow] = useState<Date>();
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now ? `${two(now.getUTCHours())}:${two(now.getUTCMinutes())}:${two(now.getUTCSeconds())} UTC` : "--:--:-- UTC";
}

function useBlock() {
  const [block, setBlock] = useState<string>();
  useEffect(() => {
    let live = true;
    const pull = () =>
      client
        .getBlockNumber()
        .then((b) => live && setBlock(Number(b).toLocaleString("en-US")))
        .catch(() => live && setBlock((b) => b ?? "unavailable"));
    pull();
    const t = setInterval(pull, 15000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, []);
  return block;
}

const CARD = {
  guest: { title: "Guest", reads: "Every call, score and trade", signs: "Nothing", stamp: "Read only" },
  wallet: { title: "Wallet", reads: "Every call, score and trade", signs: "Resolve on a due call", stamp: "Can resolve" },
};

function Card({ mode, address, still }: { mode: Mode; address?: string; still: boolean }) {
  const c = CARD[mode];
  return (
    <motion.div
      className="pass-tilt"
      initial={still ? false : { opacity: 0, rotateX: 14, y: 24 }}
      animate={still ? { opacity: 1 } : { opacity: 1, rotateX: 0, y: 0, rotateY: [0, 6, 0, -6, 0] }}
      transition={
        still
          ? undefined
          : {
              opacity: { duration: 0.6, ease },
              rotateX: { duration: 0.9, ease },
              y: { duration: 0.9, ease },
              rotateY: { duration: 14, ease: "easeInOut", repeat: Infinity },
            }
      }
    >
      <div className={`pass pass-${mode}`} aria-hidden="true">
        <div className="pass-row">
          <span>Access record</span>
          <span>{hsk.name}</span>
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={mode}
            className="pass-body"
            initial={still ? false : { opacity: 0, x: 8 }}
            animate={{ opacity: 1, x: 0 }}
            exit={still ? { opacity: 0 } : { opacity: 0, x: -8 }}
            transition={{ duration: 0.18, ease }}
          >
            <p className="pass-title">{c.title}</p>
            <dl className="pass-list">
              <dt>Reads</dt>
              <dd>{c.reads}</dd>
              <dt>Signs</dt>
              <dd>{c.signs}</dd>
              <dt>Keys</dt>
              <dd>Never asked</dd>
              <dt>Address</dt>
              <dd>{mode === "wallet" && address ? short(address, 4) : mode === "wallet" ? "Yours, after connect" : "None"}</dd>
            </dl>
            <span className="pass-stamp">{c.stamp}</span>
          </motion.div>
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

export default function Login() {
  const router = useRouter();
  const { session } = useSession();
  const still = !!useReducedMotion();
  const utc = useUtc();
  const block = useBlock();
  const [busy, setBusy] = useState<Mode>();
  const [error, setError] = useState<string>();
  const [hasWallet, setHasWallet] = useState<boolean>();
  const [focus, setFocus] = useState<Mode>();
  const guestRef = useRef<HTMLButtonElement>(null);

  useEffect(() => setHasWallet(!!eth()), []);
  useEffect(() => {
    if (hasWallet === false) guestRef.current?.focus();
  }, [hasWallet]);
  useEffect(() => {
    const prev = document.title;
    document.title = "Sign in · AlphaProof";
    return () => {
      document.title = prev;
    };
  }, []);

  const wallet = async () => {
    setBusy("wallet");
    setError(undefined);
    try {
      await connect();
      router.push("/dashboard");
    } catch (e) {
      const err = e as { code?: number; message?: string };
      setError(err.code === 4001 ? "The wallet request was declined. Nothing changed." : (err.message ?? String(e)));
      setBusy(undefined);
    }
  };

  const guest = () => {
    setBusy("guest");
    save({ mode: "guest" });
    router.push("/dashboard");
  };

  const noWallet = hasWallet === false;
  const primary: Mode = noWallet ? "guest" : "wallet";
  const shown: Mode = focus ?? (session?.mode === "wallet" ? "wallet" : primary);
  const item = (i: number) =>
    still
      ? {}
      : { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.4, delay: 0.25 + i * 0.06, ease } };
  const hover = (m: Mode) => ({
    onMouseEnter: () => setFocus(m),
    onMouseLeave: () => setFocus(undefined),
    onFocus: () => setFocus(m),
    onBlur: () => setFocus(undefined),
  });
  const arrow = (
    <span className="choice-arrow" aria-hidden="true">
      →
    </span>
  );

  const walletChoice = noWallet ? (
    <motion.a
      key="wallet"
      {...item(1)}
      {...hover("wallet")}
      className="choice choice-off"
      href="https://ethereum.org/wallets"
      target="_blank"
      rel="noopener noreferrer"
      title="Get a wallet"
    >
      <span className="choice-text">
        <span className="choice-title">Get a wallet</span>
        <span className="choice-note">No browser wallet found here. Install one, then come back to resolve calls from your address.</span>
      </span>
      <span className="choice-arrow" aria-hidden="true">
        ↗
      </span>
    </motion.a>
  ) : (
    <motion.button
      key="wallet"
      {...item(primary === "wallet" ? 0 : 1)}
      {...hover("wallet")}
      type="button"
      className={`choice${primary === "wallet" ? " choice-primary" : ""}`}
      onClick={wallet}
      disabled={!!busy}
      aria-busy={busy === "wallet"}
      aria-describedby="wallet-note"
    >
      <span className="choice-text">
        <span className="choice-title">{busy === "wallet" ? "Waiting for your wallet" : "Connect a wallet"}</span>
        <span id="wallet-note" className="choice-note">
          Reads your address and switches to {hsk.name}. Nothing is signed until you press Resolve on a call.
        </span>
      </span>
      {arrow}
    </motion.button>
  );

  const guestChoice = (
    <motion.button
      key="guest"
      ref={guestRef}
      {...item(primary === "guest" ? 0 : 1)}
      {...hover("guest")}
      type="button"
      className={`choice${primary === "guest" ? " choice-primary" : ""}`}
      onClick={guest}
      disabled={!!busy}
      aria-busy={busy === "guest"}
    >
      <span className="choice-text">
        <span className="choice-title">{busy === "guest" ? "Opening the dashboard" : "Continue without a wallet"}</span>
        <span className="choice-note">Read the record, recompute every score and question the agent.</span>
      </span>
      {arrow}
    </motion.button>
  );

  return (
    <main className="login">
      <section className="login-stage" aria-hidden="true">
        <div className="login-grid" />
        <div className="login-grain" />
        <div className="pass-scene">
          <Card mode={shown} address={session?.mode === "wallet" ? session.address : undefined} still={still} />
        </div>
      </section>

      <header className="login-top">
        <Link href="/" className="login-back">
          <span aria-hidden="true">←</span> Back
        </Link>
        <Link href="/" className="brand">
          <Mark /> AlphaProof
        </Link>
      </header>

      <section className="login-side">
        <div className="login-panel">
          <p className="login-eyebrow">Sign in · {hsk.name}</p>
          <h1>
            Open the{" "}
            <span className="login-key">
              record
              <svg className="login-stroke" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
                <path d="M2 7 C 30 3, 70 3, 98 6" pathLength={1} />
              </svg>
            </span>
          </h1>
          <p className="login-lede">
            <span>The record is public, so there is no account.</span> A wallet adds one thing: you can resolve calls that are due, from
            your own address.
          </p>

          {session?.mode === "wallet" && (
            <p className="login-current">
              Signed in as <span className="mono">{short(session.address, 4)}</span>. <Link href="/dashboard">Go to the dashboard</Link>
            </p>
          )}

          <div className="choices">{noWallet ? [guestChoice, walletChoice] : [walletChoice, guestChoice]}</div>

          <p className="login-status caption" aria-live="polite">
            {hasWallet === undefined ? "Looking for a browser wallet" : noWallet ? "No browser wallet detected here. You can still continue without one." : "Browser wallet found."}
          </p>

          <AnimatePresence>
            {error && (
              <motion.p
                role="alert"
                className="error"
                initial={still ? false : { opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                {error}
              </motion.p>
            )}
          </AnimatePresence>

          <ul className="login-trust">
            <li>Never asks for a seed phrase or a private key.</li>
            <li>The keeper key cannot withdraw from the vault.</li>
            <li>
              <Link href="/verify">Recompute the record in your browser</Link>
            </li>
          </ul>
        </div>
      </section>

      <footer className="login-hud">
        <span>
          {LIVE} · Block {block ?? "…"}
        </span>
        <span>{utc}</span>
      </footer>
    </main>
  );
}
