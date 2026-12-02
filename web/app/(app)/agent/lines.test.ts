import { describe, expect, it } from "vitest";
import { lines } from "./lines";

describe("lines", () => {
  it("splits a status answer into key-value pairs and notes", () => {
    expect(lines("committed 12, resolved 8, void 0, abstained 13. Hit rate 50.0% (4/8), mean Brier 0.2500. Small sample, not evidence of skill.")).toEqual([
      { k: "committed", v: "12" },
      { k: "resolved", v: "8" },
      { k: "void", v: "0" },
      { k: "abstained", v: "13" },
      { k: "Hit rate", v: "50.0% (4/8)" },
      { k: "mean Brier", v: "0.2500" },
      { note: "Small sample, not evidence of skill." },
    ]);
  });

  it("keeps commas inside parentheses", () => {
    expect(lines("Max 50 USDT per trade (hard cap 100 USDT, fixed at deploy). Daily loss cap off.")).toEqual([
      { k: "Max", v: "50 USDT per trade (hard cap 100 USDT, fixed at deploy)" },
      { k: "Daily loss cap", v: "off" },
    ]);
  });

  it("pulls the error name out of a refusal", () => {
    expect(lines("withdraw(USDT, all) from the keeper: REFUSED: OwnableUnauthorizedAccount: only the owner can do that; the agent cannot.")).toEqual([
      { note: "withdraw(USDT, all) from the keeper" },
      { refused: "OwnableUnauthorizedAccount" },
      { note: "only the owner can do that; the agent cannot." },
    ]);
  });

  it("marks an accepted simulation", () => {
    expect(lines("buy(#3, 5 USDT) from the keeper: would ACCEPT, nothing sent.")).toEqual([{ note: "buy(#3, 5 USDT) from the keeper" }, { accept: true }, { note: "Nothing sent." }]);
  });

  it("leaves plain text as one note", () => {
    expect(lines("Type help")).toEqual([{ note: "Type help" }]);
  });
});
