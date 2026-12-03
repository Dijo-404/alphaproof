import type { Hex } from "viem";

export type Reveal = { id: bigint; modelHash: Hex; featuresHash: Hex; nonce: bigint };

export function toReveal(text: string, network: string, below: bigint, done: Set<string>): Reveal[] {
  const rows: Record<string, unknown>[] = [];
  for (const line of text.split("\n")) {
    try {
      if (line.trim()) rows.push(JSON.parse(line));
    } catch {}
  }
  for (const r of rows) if (typeof r.revealed === "string") done.add(r.revealed);
  const out: Reveal[] = [];
  for (const r of rows) {
    const { id, nonce, modelHash, featuresHash } = r as { id?: unknown; nonce?: unknown; modelHash?: unknown; featuresHash?: unknown };
    if (r.network !== network || typeof id !== "string" || typeof nonce !== "string" || done.has(id)) continue;
    if (typeof modelHash !== "string" || typeof featuresHash !== "string" || BigInt(id) >= below) continue;
    done.add(id);
    out.push({ id: BigInt(id), modelHash: modelHash as Hex, featuresHash: featuresHash as Hex, nonce: BigInt(nonce) });
  }
  return out;
}
