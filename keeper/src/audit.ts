import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { keccak256, stringToHex, type Hex } from "viem";

export type Row = { ts: string; action: string; args: string; tx: string | null; result: string; prev: Hex; hash: Hex };

export const GENESIS = `0x${"0".repeat(64)}` as Hex;
const heads = new Map<string, Hex>();

function hashOf(r: Omit<Row, "hash">): Hex {
  const line = JSON.stringify({ ts: r.ts, action: r.action, args: r.args, tx: r.tx, result: r.result, prev: r.prev });
  return keccak256(stringToHex(r.prev + line));
}

function lines(file: string): string[] {
  return existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean) : [];
}

export function readAudit(file: string): Row[] {
  return lines(file).flatMap((l) => {
    try {
      return [JSON.parse(l) as Row];
    } catch {
      return [];
    }
  });
}

export function appendAudit(file: string, action: string, args: string, tx: string | null, result: string, ts = new Date().toISOString()): Row {
  const prev = heads.get(file) ?? readAudit(file).at(-1)?.hash ?? GENESIS;
  const body = { ts, action, args, tx, result, prev };
  const row = { ...body, hash: hashOf(body) };
  appendFileSync(file, JSON.stringify(row) + "\n");
  heads.set(file, row.hash);
  return row;
}

export function verifyAudit(file: string): { ok: true; lines: number } | { ok: false; line: number } {
  let prev = GENESIS;
  const all = lines(file);
  for (let i = 0; i < all.length; i++) {
    let r: Row;
    try {
      r = JSON.parse(all[i]);
    } catch {
      return { ok: false, line: i + 1 };
    }
    if (!r || r.prev !== prev || r.hash !== hashOf(r)) return { ok: false, line: i + 1 };
    prev = r.hash;
  }
  return { ok: true, lines: all.length };
}
