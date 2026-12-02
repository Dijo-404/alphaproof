import { describe, expect, it } from "vitest";
import { brier, climatology, isHit, meanTick, recompute, rowsOk, sameTotals, type Log } from "./verify";

const tx = "0x01" as const;

const commit = (id: bigint, dir: number, pBps: number, baseTick: number, k = 10): Log => ({
  eventName: "PredictionCommitted",
  args: { id, dir, pBps, thresholdTicks: k, baseTick, committedAt: 1000, horizon: 3600 },
  blockNumber: 1n,
  transactionHash: tx,
});

const resolved = (id: bigint, outcome: boolean, endTick: number, brier1e8: number): Log => ({
  eventName: "PredictionResolved",
  args: { id, outcome, endTick, brier1e8 },
  blockNumber: 2n,
  transactionHash: tx,
});

describe("outcome rule", () => {
  it("UP hits only when the move is strictly above K", () => {
    expect(isHit(0, -301534, -301523, 10)).toBe(true);
    expect(isHit(0, -301534, -301524, 10)).toBe(false);
    expect(isHit(0, -301534, -301540, 10)).toBe(false);
  });

  it("DOWN hits only when the drop is strictly above K", () => {
    expect(isHit(1, -301534, -301545, 10)).toBe(true);
    expect(isHit(1, -301534, -301544, 10)).toBe(false);
    expect(isHit(1, -301534, -301520, 10)).toBe(false);
  });
});

describe("brier", () => {
  it("scores (pBps - 10000*o)^2", () => {
    expect(brier(7000, true)).toBe(9_000_000);
    expect(brier(7000, false)).toBe(49_000_000);
    expect(brier(10000, true)).toBe(0);
    expect(brier(0, true)).toBe(100_000_000);
  });

  it("climatology is the base rate times its complement", () => {
    expect(climatology({ committed: 4, resolved: 4, void: 0, hits: 1, sumBrier1e8: 0 })).toBeCloseTo(0.1875);
    expect(climatology({ committed: 0, resolved: 0, void: 0, hits: 0, sumBrier1e8: 0 })).toBeNull();
  });
});

describe("meanTick", () => {
  it("floors negative ticks toward minus infinity", () => {
    expect(meanTick(-600n)).toBe(-1);
    expect(meanTick(-601n)).toBe(-2);
    expect(meanTick(-180920400n - 1n)).toBe(-301535);
    expect(meanTick(-180920400n)).toBe(-301534);
  });

  it("truncates positive ticks", () => {
    expect(meanTick(1199n)).toBe(1);
    expect(meanTick(1200n)).toBe(2);
  });
});

describe("recompute", () => {
  it("sums recomputed hits and Brier and flags a wrong event", () => {
    const { rows, mine, orphans } = recompute([
      commit(0n, 0, 7000, -301534),
      commit(1n, 1, 6000, -301534),
      commit(2n, 0, 5500, -301534),
      resolved(0n, true, -301520, 9_000_000),
      resolved(1n, false, -301544, 36_000_000),
      { eventName: "PredictionVoid", args: { id: 2n }, blockNumber: 3n, transactionHash: tx },
    ]);
    expect(orphans).toEqual([]);
    expect(mine).toEqual({ committed: 3, resolved: 2, void: 1, hits: 1, sumBrier1e8: 45_000_000 });
    expect(rows[1].outcomeOk).toBe(true);
    expect(rowsOk(rows)).toBe(true);
    expect(sameTotals(mine, { ...mine, hits: 2 })).toBe(false);

    const bad = recompute([commit(0n, 0, 7000, -301534), resolved(0n, true, -301524, 9_000_000)]);
    expect(bad.rows[0].outcomeOk).toBe(false);
    expect(bad.rows[0].brierOk).toBe(false);
    expect(rowsOk(bad.rows)).toBe(false);
  });

  it("ignores non-prediction events", () => {
    const other = (eventName: string, args: Record<string, unknown>): Log => ({ eventName, args, blockNumber: 1n, transactionHash: tx });
    const { orphans, mine } = recompute([
      other("OwnershipTransferred", { previousOwner: "0x0", newOwner: "0x1" }),
      other("PredictorSet", { who: "0x2", ok: true }),
      commit(0n, 0, 7000, -301534),
      other("Abstained", { predictor: "0x2", featuresHash: "0x3", reason: 1, at: 2 }),
      resolved(0n, true, -301520, 9_000_000),
    ]);
    expect(orphans).toEqual([]);
    expect(mine.resolved).toBe(1);
  });

  it("reports resolutions without a commit", () => {
    expect(recompute([resolved(5n, true, 0, 0)]).orphans).toEqual([5n]);
  });
});
