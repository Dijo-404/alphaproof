import type { ReactNode } from "react";

export const metadata = { title: "AlphaProof", description: "Every call committed on HSK Chain before the market answers." };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
