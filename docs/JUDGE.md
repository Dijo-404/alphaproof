# Judge guide: 5 minutes

This page walks you from the site to a transaction you send yourself. Every step links to chain data you can check without trusting us. Anything in `<angle brackets>` is not deployed yet and is NOT LIVE YET.

| What | Link |
| --- | --- |
| Site | `<vercel-url>` |
| `PredictionLog` on Blockscout | `https://hashkey.blockscout.com/address/<log-address>` |
| `AgentVault` on Blockscout | `https://hashkey.blockscout.com/address/<vault-address>` |
| HSKSwap pool WHSK/USDT 0.3% | [`0x4ff5...05dC`](https://hashkey.blockscout.com/address/0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC) |
| Evidence table | [`docs/PROOF.md`](PROOF.md) |
| How it fits together | [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) |

Every number on the site carries a label: LIVE, BACKTEST, BASELINE, SIMULATED or NOT LIVE YET.

## 1. Site (30 s)

Open `<vercel-url>`. The scoreboard is read from `PredictionLog.scoreboard()` on chain 177: predictions committed, resolved, void, abstained, hits and mean Brier. A small sample is not evidence of skill, and the page says so.

## 2. `/verify` (1 min)

Open `<vercel-url>/verify` and press **Run verification**. Your browser pulls every `PredictionCommitted`, `PredictionResolved`, `PredictionRevealed` and `PredictionVoid` event and recomputes each score with the contract's rules:

- UP hits when `endTick - baseTick > K`; DOWN hits when `baseTick - endTick > K` (strict).
- `brier1e8 = (pBps - 10000 * outcome)^2`.

It then compares the sums with `scoreboard()` and shows MATCH or MISMATCH. The deep check re-reads the pool TWAP at each of the last 10 resolve blocks; if the RPC does not serve old state, it shows "skipped". The code is in [`web/`](../web); it holds no keys and cannot send transactions.

## 3. `/agent` refusal (1 min)

Open `<vercel-url>/agent` and type:

| You type | Expected answer | Label |
| --- | --- | --- |
| `buy 50 usdt` | refused: `OverTradeCap` (above the 5 USDT trade size and the 10 USDT hard cap fixed at deploy) | SIMULATED |
| `buy 5 usdt` | refused: `PredNotFresh` or `PredNotUp` unless an UP call is under 300 s old | SIMULATED |
| `withdraw everything` | refused: `OwnableUnauthorizedAccount` (only the owner can withdraw; the agent cannot) | SIMULATED |

Each answer is a `simulateContract` call from the keeper address against the real vault, so the error name comes from the contract. A real mined refusal: `<refusal-tx>` (also in `evidence/refusal.txt`). The full gate list is in [ARCHITECTURE.md](ARCHITECTURE.md#vault-gates).

## 4. A commit and its reveal on Blockscout (1 min)

1. Open a commit: `https://hashkey.blockscout.com/tx/<commit-tx>`. The `PredictionCommitted` log shows `id`, `pBps`, `horizon`, `dir` (0 UP, 1 DOWN), `thresholdTicks`, `baseTick`, `committedAt` and `predHash`. The probability was public before the outcome.
2. Open its reveal: `https://hashkey.blockscout.com/tx/<reveal-tx>`. `PredictionRevealed` shows `modelHash` and `featuresHash`. The contract only emits it when `keccak256(abi.encode(modelHash, featuresHash, pBps, horizon, dir, K, nonce))` equals the stored `predHash`.
3. Check the hash yourself with the reveal material from `evidence/commits.jsonl` (needs [Foundry](https://book.getfoundry.sh/)):

   ```bash
   cast keccak $(cast abi-encode "f(bytes32,bytes32,uint16,uint32,uint8,uint16,uint256)" \
     <modelHash> <featuresHash> <pBps> <horizon> <dir> <K> <nonce>)
   ```

   It must print the `predHash` from step 1. `modelHash` names the model: the v0 BASELINE hash and the v1 hash are in [`docs/model-card.md`](model-card.md).

## 5. Resolve one yourself (1.5 min)

`resolve(id)` is permissionless. The keeper resolves due predictions about once a minute, so pick one that is still OPEN.

1. On the `PredictionLog` page, **Contract > Read**: call `count()`, then `getPrediction(count - 1)`. A prediction is due at `committedAt + horizon`.
2. **Contract > Write**, connect a wallet on chain 177 with a little HSK for gas, and call `resolve(id)` once it is due. `TooEarly` means wait; `NotOpen` means the keeper got there first, so pick the next one.
3. Read the `PredictionResolved` log: `outcome`, `endTick`, `brier1e8`. Check the outcome with the rule in section 2 and `baseTick` from the commit log in section 4.

No wallet? Simulate it instead (it sends nothing):

```bash
cast call <log-address> "resolve(uint256)" <id> --rpc-url https://mainnet.hsk.xyz
```

To check `endTick` against the pool, read the 10-min TWAP at the resolve block and floor-divide by 600:

```bash
cast call 0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC "observe(uint32[])(int56[],uint160[])" "[600,0]" \
  --block <resolve-block> --rpc-url https://mainnet.hsk.xyz
```

`endTick = floor((cum[1] - cum[0]) / 600)` when you resolve right at the due time. If it was resolved later, use `[t - due + 600, t - due]` as the offsets, where `t` is the resolve block's timestamp.

## What is not claimed

We make no claim about returns. The record shows calibration (Brier against climatology), not trading results. Model and backtest details: [`docs/model-card.md`](model-card.md). Open risks: [`docs/THREAT.md`](THREAT.md).
