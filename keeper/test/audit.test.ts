import { appendFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GENESIS, appendAudit, readAudit, verifyAudit } from "../src/audit.js";

const dir = mkdtempSync(join(tmpdir(), "keeper-audit-"));

describe("audit chain", () => {
  it("links each line to the previous hash and verifies", () => {
    const file = join(dir, "a.jsonl");
    const a = appendAudit(file, "commit", "0x01, 6000", "0xaa", "success gasWei 10", "2026-12-03T00:00:00Z");
    const b = appendAudit(file, "resolve", "3", null, "refused NotDue", "2026-12-03T00:01:00Z");
    expect(a.prev).toBe(GENESIS);
    expect(b.prev).toBe(a.hash);
    expect(readAudit(file)).toEqual([a, b]);
    expect(verifyAudit(file)).toEqual({ ok: true, lines: 2 });
  });

  it("continues the chain from the file after a restart", () => {
    const file = join(dir, "b.jsonl");
    const a = appendAudit(file, "abstain", "0x02, 3", "0xbb", "success gasWei 1");
    const copy = join(dir, "c.jsonl");
    writeFileSync(copy, readFileSync(file));
    expect(appendAudit(copy, "abstain", "0x02, 3", null, "KILLED").prev).toBe(a.hash);
    expect(verifyAudit(copy)).toEqual({ ok: true, lines: 2 });
  });

  it("reports the first edited, reordered or malformed line", () => {
    const file = join(dir, "d.jsonl");
    for (const r of ["success gasWei 1", "success gasWei 2", "success gasWei 3"]) appendAudit(file, "commit", "x", "0xcc", r);
    const rows = readFileSync(file, "utf8").trim().split("\n");
    const edited = join(dir, "e.jsonl");
    writeFileSync(edited, [rows[0], rows[1].replace("gasWei 2", "gasWei 0"), rows[2]].join("\n") + "\n");
    expect(verifyAudit(edited)).toEqual({ ok: false, line: 2 });
    const swapped = join(dir, "f.jsonl");
    writeFileSync(swapped, [rows[0], rows[2], rows[1]].join("\n") + "\n");
    expect(verifyAudit(swapped)).toEqual({ ok: false, line: 2 });
    appendFileSync(file, "{not json\n");
    expect(verifyAudit(file)).toEqual({ ok: false, line: 4 });
    const nul = join(dir, "g.jsonl");
    writeFileSync(nul, [rows[0], "null"].join("\n") + "\n");
    expect(verifyAudit(nul)).toEqual({ ok: false, line: 2 });
  });
});
