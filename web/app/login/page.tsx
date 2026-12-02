"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { hsk } from "@/lib/chain";
import { connect, eth, save, useSession } from "@/lib/session";
import { Mark } from "@/components/mark";
import { short } from "@/components/tag";

export default function Login() {
  const router = useRouter();
  const { session } = useSession();
  const still = useReducedMotion();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [hasWallet, setHasWallet] = useState(true);
  useEffect(() => setHasWallet(!!eth()), []);

  const wallet = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await connect();
      router.push("/dashboard");
    } catch (e) {
      const err = e as { code?: number; message?: string };
      setError(err.code === 4001 ? "The wallet request was declined. Nothing changed." : (err.message ?? String(e)));
      setBusy(false);
    }
  };

  const guest = () => {
    save({ mode: "guest" });
    router.push("/dashboard");
  };

  return (
    <main className="login">
      <div className="blueprint" aria-hidden="true" />
      <Link href="/" className="brand login-brand">
        <Mark /> AlphaProof
      </Link>
      <motion.div
        className="login-card"
        initial={still ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.2, 0.7, 0.2, 1] }}
      >
        <h1>Open the record</h1>
        <p className="lede">The record is public, so there is no account. A wallet adds one thing: you can resolve calls that are due, from your own address.</p>

        {session?.mode === "wallet" && (
          <p className="login-current">
            Signed in as <span className="mono">{short(session.address, 4)}</span>.{" "}
            <Link href="/dashboard">Go to the dashboard</Link>
          </p>
        )}

        <div className="choices">
          <button type="button" className="choice" onClick={wallet} disabled={busy} aria-describedby="wallet-note">
            <span className="choice-title">{busy ? "Waiting for your wallet" : "Connect a wallet"}</span>
            <span id="wallet-note" className="choice-note">
              Reads your address and switches to {hsk.name}. Nothing is signed until you press Resolve on a call.
            </span>
          </button>
          <button type="button" className="choice" onClick={guest} disabled={busy}>
            <span className="choice-title">Continue without a wallet</span>
            <span className="choice-note">Read the record, recompute every score and question the agent.</span>
          </button>
        </div>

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

        {!hasWallet && <p className="caption">No browser wallet detected here. You can still continue without one.</p>}
      </motion.div>
      <p className="caption login-foot">AlphaProof never asks for a seed phrase or a private key.</p>
    </main>
  );
}
