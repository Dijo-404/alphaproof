# Judge guide: 6 minutes

This page walks you from the site to a transaction you send yourself. Every step links to chain data you can check without trusting us.

The deployment runs on HSK testnet (chain 133, RPC `https://testnet.hsk.xyz`). Mainnet (chain 177) is NOT LIVE YET: it waits on gas funding (#20).

| What | Link |
| --- | --- |
| Site | [alphaproof.vercel.app](https://alphaproof.vercel.app) |
| `PredictionLog` | [`0x1c96...c2Db`](https://testnet-explorer.hskchain.net/address/0x1c9605058078c35515c9CB0627C4Ca985b78c2Db) |
| `AgentVault` | [`0x4908...c2e2`](https://testnet-explorer.hskchain.net/address/0x49087E949F67ab608B7D07bA604d2848A9dBc2e2) |
| HSKSwap pool tWHSK/tUSDT 0.3% (our testnet pool, mock tokens) | [`0xf394...37C9`](https://testnet-explorer.hskchain.net/address/0xf394a032f37c87d3858Ac39Db9fe91F1272837C9) |
| Keeper address | [`0x5787...A4B9`](https://testnet-explorer.hskchain.net/address/0x5787C8bd6552f84364F2B1b7c826734D5754A4B9) |
| All addresses and deploy txs | [`deployments/testnet.json`](../deployments/testnet.json) |
| Evidence table | [`docs/PROOF.md`](PROOF.md) |
| How it fits together | [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) |

Every number on the site carries a label: LIVE, BACKTEST, BASELINE, SIMULATED or NOT LIVE YET. On this deployment the site shows a TESTNET badge and LIVE tags read "LIVE (TESTNET)".

## 1. Site (30 s)

Open [alphaproof.vercel.app](https://alphaproof.vercel.app). The scoreboard is read from `PredictionLog.scoreboard()` on chain 133: predictions committed, resolved, void, abstained, hits and mean Brier. At block 36559468 (3 Dec, 13:46 UTC) it read 207 committed, 201 resolved, 0 void, 21 abstained, 0 hits and mean Brier 0.0887 (LIVE (TESTNET)). A small sample is not evidence of skill, and the page says so. The testnet pool has no outside trading, so its price has barely moved and no call has hit yet.

## 2. `/verify` (1 min)

Open [alphaproof.vercel.app/verify](https://alphaproof.vercel.app/verify) and press **Run verification**. Your browser pulls every `PredictionCommitted`, `PredictionResolved`, `PredictionRevealed` and `PredictionVoid` event and recomputes each score with the contract's rules:

- UP hits when `endTick - baseTick > K`; DOWN hits when `baseTick - endTick > K` (strict).
- `brier1e8 = (pBps - 10000 * outcome)^2`.

It then compares the sums with `scoreboard()` and shows MATCH or MISMATCH. The deep check re-reads the pool TWAP at each of the last 10 resolve blocks; if the RPC does not serve old state, it shows "skipped". The code is in [`web/`](../web); it holds no keys and cannot send transactions. Our own run is in [`evidence/verify-match.png`](../evidence/verify-match.png).

The same check runs from a terminal (Node 20+):

```bash
node scripts/verify.mjs --log 0x1c9605058078c35515c9CB0627C4Ca985b78c2Db --from 36522621 --rpc https://testnet.hsk.xyz
```

## 3. `/agent` refusal (1 min)

Open [alphaproof.vercel.app/agent](https://alphaproof.vercel.app/agent) and type:

| You type | Expected answer | Label |
| --- | --- | --- |
| `buy 50 usdt` | refused: `OverTradeCap` (above the 5 tUSDT trade size and the 10 tUSDT hard cap set on the vault, see [`decisions.md`](decisions.md)) | SIMULATED |
| `buy 5 usdt` | refused, usually `PredNotUp` (the newest call is DOWN, since v0 commits UP then DOWN), `PredBelowMinP` (an UP call under the 2000 bps minimum) or `PredNotFresh`; `Cooldown`, `PositionOpen` or `TooManyTrades` fire first if the vault traded recently | SIMULATED |
| `withdraw everything` | refused: `OwnableUnauthorizedAccount` (only the owner can withdraw; the agent cannot) | SIMULATED |

Each answer is a `simulateContract` call from the keeper address against the real vault, backed by the newest prediction (`count - 1`), so the error name comes from the contract.

A real mined refusal: [`0x5122...a404`](https://testnet-explorer.hskchain.net/tx/0x512288d1020a3a12b8e358e9ba6ce866b8b6520c701b16999154a853a055a404) (TESTNET, also in [`evidence/refusal.txt`](../evidence/refusal.txt)). The keeper key sent `buy(11, 50000000)` and the vault reverted with `OverTradeCap()`. The full gate list is in [ARCHITECTURE.md](ARCHITECTURE.md#vault-gates).

## 4. A commit on the explorer (1 min)

1. Open the first commit: [`0x3c50...58ef`](https://testnet-explorer.hskchain.net/tx/0x3c508074548bbc9ae19ceabb48300a70f3db97276336082c531ab8ea133458ef). The `PredictionCommitted` log shows `id`, `pBps`, `horizon`, `dir` (0 UP, 1 DOWN), `thresholdTicks`, `baseTick`, `committedAt` and `predHash`. The probability was public before the outcome. Every other commit tx is linked from `/dashboard` and from the `scripts/verify.mjs` output.
2. Reveals: LIVE (TESTNET). The keeper sends `reveal(id, modelHash, featuresHash, nonce)` for each call after it resolves ([`keeper/src/reveal.ts`](../keeper/src/reveal.ts)). At block 36559468 all 201 resolved calls were revealed (LIVE (TESTNET)). First reveal: [`0xcbe4...1091`](https://testnet-explorer.hskchain.net/tx/0xcbe41609632e1d462fca8fcb665f831da37461bc83675b5992408d7b562c1091). Anyone can also call `reveal` from **Contract > Write**. The contract only emits `PredictionRevealed` when `keccak256(abi.encode(modelHash, featuresHash, pBps, horizon, dir, K, nonce))` equals the stored `predHash`. `/verify` marks each revealed row.
3. Check one hash yourself (needs [Foundry](https://book.getfoundry.sh/)). Take call 124, the call sold in the first paid order: DOWN, `pBps` 500, horizon 1800, `K` 10. Its [reveal tx](https://testnet-explorer.hskchain.net/tx/0x21e3a59c870f4905c83729d81af9f9f04433223130d5c61c556990bbed36c1a3) holds `modelHash`, `featuresHash` and `nonce`:

   ```bash
   cast keccak $(cast abi-encode "f(bytes32,bytes32,uint16,uint32,uint8,uint16,uint256)" \
     <modelHash> <featuresHash> <pBps> <horizon> <dir> <K> <nonce>)
   ```

   It must print the `predHash` from that call's `PredictionCommitted` log. `modelHash` names the model: the v0 BASELINE hash and the v1 hash are in [`docs/model-card.md`](model-card.md).

## 5. Resolve one yourself (1.5 min)

`resolve(id)` is permissionless. The keeper also resolves every OPEN prediction about 15 to 75 s after it falls due, so the window is short.

1. On the [`PredictionLog` read tab](https://testnet-explorer.hskchain.net/address/0x1c9605058078c35515c9CB0627C4Ca985b78c2Db?tab=read_contract), call `count()`, then `getPrediction(id)` on recent ids. A prediction is due at `committedAt + horizon`. Pick the OPEN one (`status` 0) whose due time is nearest. With a 30-min horizon and a 10-min cycle it is usually 20 to 30 min away. The UP and DOWN calls of one cycle share one due time.
2. On the [write tab](https://testnet-explorer.hskchain.net/address/0x1c9605058078c35515c9CB0627C4Ca985b78c2Db?tab=write_contract), connect a wallet on chain 133 with a little testnet HSK for gas, and call `resolve(id)` as soon as it is due. `TooEarly` means it is not due yet. `NotOpen` means the keeper resolved it first, which is likely if you send more than about 15 s after the due time. The `/dashboard` page also has a **Resolve** button on due calls.
3. Read the `PredictionResolved` log: `outcome`, `endTick`, `brier1e8`. Check the outcome with the rule in section 2 and `baseTick` from the commit log in section 4.

No wallet, or the keeper got there first? Replay the call at a past block instead (it sends nothing). Pick any block `B` after `committedAt + horizon` and before the keeper's resolve tx for that id:

```bash
cast call 0x1c9605058078c35515c9CB0627C4Ca985b78c2Db "resolve(uint256)" <id> --block <B> --rpc-url https://testnet.hsk.xyz
```

No revert means the call was valid at `B`. Old state needs an RPC that serves it, the same limit as the `/verify` deep check.

To check `endTick` against the pool, read the 10-min TWAP at the resolve block and floor-divide by 600:

```bash
cast call 0xf394a032f37c87d3858Ac39Db9fe91F1272837C9 "observe(uint32[])(int56[],uint160[])" "[600,0]" \
  --block <resolve-block> --rpc-url https://testnet.hsk.xyz
```

`endTick = floor((cum[1] - cum[0]) / 600)` when you resolve right at the due time. If it was resolved later, use `[t - due + 600, t - due]` as the offsets, where `t` is the resolve block's timestamp.

## 6. `/signals` (30 s)

Open [alphaproof.vercel.app/signals](https://alphaproof.vercel.app/signals). It shows the Track 2 flow: another agent pays 1 USD over HSP, gets the current committed call id and checks it on `/verify`. The payment path is LIVE (TESTNET): the first paid order settled on 3 Dec (1.0004 USDC on Base Sepolia), receipt in [`evidence/hsp.md`](../evidence/hsp.md). The seller listens only inside our VM and is not public yet, so an outside buyer cannot place an order. Its order rate limit (10 requests a minute per IP, then 429) ran for the paid order, LIVE (TESTNET), but no outside traffic reaches it. The news gate (Firecrawl search, Laya decisions) makes the keeper abstain with reason 4 on a risk event; its count is read from chain, LIVE (TESTNET). Details: [`docs/HSP.md`](HSP.md).
The Safety layers table below it lists each guard, where it is enforced, and whether it is LIVE (TESTNET) or NOT LIVE YET.

## What is not claimed

We make no performance claim. The record shows calibration (Brier against climatology), not trading results. Real swaps of mock tUSDT/tWHSK go through the vault on our testnet pool, LIVE (TESTNET): 24 trades and 12 closed positions at block 36559468, first [swap](https://testnet-explorer.hskchain.net/tx/0x239404e9496becf1fa4e4013ea99d8e51f84dbd68eb94810246f768ab308663d). They show the gates work. We claim no trading result from them. The vault allows 6 trades per UTC day (`maxTradesPerDay`, LIVE (TESTNET)). It reached 6 on 3 Dec (last trade 09:13 IST), so no new swap appears until the count resets at 00:00 UTC (05:30 IST 4 Dec); until then a simulated `buy` reverts `TooManyTrades` and the keeper sends nothing. Mainnet swaps are NOT LIVE YET. Model and backtest details: [`docs/model-card.md`](model-card.md). Open risks: [`docs/THREAT.md`](THREAT.md).
