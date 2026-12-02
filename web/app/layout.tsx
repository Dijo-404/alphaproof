import type { ReactNode } from "react";
import { NETWORK } from "@/lib/chain";
import "./style.css";

export const metadata = { title: "AlphaProof", description: "Every call committed on HSK Chain before the market answers." };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header>
          <nav>
            <a href="/" className="brand">AlphaProof</a>
            {NETWORK === "TESTNET" && (
              <strong style={{ background: "#b45309", color: "#fff", padding: "2px 8px", borderRadius: 4 }}>TESTNET</strong>
            )}
            <a href="/verify">Verify</a>
            <a href="/agent">Agent</a>
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}
