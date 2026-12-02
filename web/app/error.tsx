"use client";

import Link from "next/link";

export default function Failure({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="fail">
      <p className="eyebrow">[ Error ]</p>
      <h1 className="display">This view failed to load</h1>
      <p className="empty">The record on chain is unaffected. Try again, or open the dashboard.</p>
      <div className="actions">
        <button type="button" className="btn btn-primary" onClick={reset}>
          Try again
        </button>
        <Link href="/dashboard" className="bracket">
          Dashboard
        </Link>
      </div>
    </main>
  );
}
