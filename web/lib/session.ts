"use client";

import { useCallback, useEffect, useState } from "react";
import { hsk } from "./chain";

export type Session = { mode: "wallet"; address: `0x${string}` } | { mode: "guest" };

type Eth = { request(a: { method: string; params?: unknown[] }): Promise<any>; on?(e: string, f: (x: any) => void): void; removeListener?(e: string, f: (x: any) => void): void };

const KEY = "alphaproof.session";

export const eth = () => (typeof window === "undefined" ? undefined : (window as unknown as { ethereum?: Eth }).ethereum);

export function read(): Session | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
}

export function save(s: Session | null) {
  if (s) localStorage.setItem(KEY, JSON.stringify(s));
  else localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(KEY));
}

const hexId = `0x${hsk.id.toString(16)}`;

export async function ensureChain(p: Eth) {
  if ((await p.request({ method: "eth_chainId" })) === hexId) return;
  try {
    await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hexId }] });
  } catch (e) {
    if ((e as { code?: number }).code !== 4902) throw e;
    await p.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: hexId,
          chainName: hsk.name,
          nativeCurrency: hsk.nativeCurrency,
          rpcUrls: hsk.rpcUrls.default.http,
          blockExplorerUrls: [hsk.blockExplorers!.default.url],
        },
      ],
    });
  }
}

export async function connect(): Promise<Session> {
  const p = eth();
  if (!p) throw new Error("No browser wallet found. Install one, or continue without a wallet.");
  const [address] = (await p.request({ method: "eth_requestAccounts" })) as `0x${string}`[];
  await ensureChain(p);
  const s: Session = { mode: "wallet", address };
  save(s);
  return s;
}

export function useSession() {
  const [s, set] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    const sync = () => set(read());
    sync();
    window.addEventListener(KEY, sync);
    window.addEventListener("storage", sync);
    const p = eth();
    const moved = (a: string[]) => {
      const cur = read();
      if (cur?.mode === "wallet") save(a[0] ? { mode: "wallet", address: a[0] as `0x${string}` } : { mode: "guest" });
    };
    p?.on?.("accountsChanged", moved);
    return () => {
      window.removeEventListener(KEY, sync);
      window.removeEventListener("storage", sync);
      p?.removeListener?.("accountsChanged", moved);
    };
  }, []);
  const out = useCallback(() => save(null), []);
  return { session: s, signOut: out };
}
