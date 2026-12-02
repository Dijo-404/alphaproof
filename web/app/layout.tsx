import type { ReactNode } from "react";
import { Archivo, JetBrains_Mono } from "next/font/google";
import "./style.css";
import "./landing.css";
import "./login.css";
import "./shell.css";

const sans = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--sans", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--mono", display: "swap" });

export const metadata = {
  title: "AlphaProof",
  description: "An AI trading agent on HSKSwap that commits every call to HSK Chain before the market answers.",
};

export const viewport = { themeColor: "#0d1014" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
