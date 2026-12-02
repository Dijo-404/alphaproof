import type { ReactNode } from "react";
import "./style.css";

export const metadata = { title: "AlphaProof", description: "Every call committed on HSK Chain before the market answers." };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header>
          <nav>
            <a href="/" className="brand">AlphaProof</a>
            <a href="/verify">Verify</a>
            <a href="/agent">Agent</a>
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}
