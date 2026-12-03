# Architecture

AlphaProof has two contracts on HashKey Chain, one off-chain keeper and one read-only web app. The keeper is the only actor that sends transactions on a schedule. Anyone can call `resolve(id)` and `triggerStop()`.

Status of every part: see the status table in the [README](../README.md#whats-real). The contracts and the keeper run on HSK testnet (chain 133), LIVE (TESTNET), with addresses in [`deployments/testnet.json`](../deployments/testnet.json). Mainnet (chain 177) is NOT LIVE YET: it waits on gas funding (#20). On testnet the pool trades mock tWHSK/tUSDT.

## Diagram

```
        HashKey Global klines (CEX, 5m candles)
        news gate (Firecrawl + Laya), gate JSON
                        |
                        v
     +--------------------------------------+
     | keeper (Node + viem, burner key)     |
     +---------+---------------------+------+
               |                     |
   commit, abstain,            postRef, buy,
   resolve, reveal             close
               |                     |
               v                     v
     +------------------+     +----------------+
     |  PredictionLog   |<----|   AgentVault   |
     +--------+---------+     +---+--------+---+
              |                   |        |
     observe  |     slot0, observe|        | exactInputSingle
     (TWAP)   |                   |        v
              |                   |  +--------------+
              |                   |  | SwapRouter02 |
              |                   |  +------+-------+
              v                   v         v  swap
     +------------------------------------------------+
     |  HSKSwap pool WHSK/USDT 0.3%                   |
     +------------------------------------------------+

  browser --> web /api/rpc (read-only proxy, no keys) --> HSK RPC
```

The vault reads `getPrediction` and `isPredictor` from `PredictionLog`. The keeper also reads the pool's `observe` to build features. The web app reads events, `scoreboard()`, `getPrediction()`, vault `params()` and `position()`, and pool `observe()`.

Testnet (chain 133), LIVE (TESTNET):

| Address | What |
| --- | --- |
| [`0x1c96...c2Db`](https://testnet-explorer.hskchain.net/address/0x1c9605058078c35515c9CB0627C4Ca985b78c2Db) | `PredictionLog` |
| [`0x4908...c2e2`](https://testnet-explorer.hskchain.net/address/0x49087E949F67ab608B7D07bA604d2848A9dBc2e2) | `AgentVault` |
| [`0xf394...37C9`](https://testnet-explorer.hskchain.net/address/0xf394a032f37c87d3858Ac39Db9fe91F1272837C9) | HSKSwap pool tWHSK/tUSDT 0.3% (our pool, mock tokens) |
| [`0xa691...4237`](https://testnet-explorer.hskchain.net/address/0xa6914E66690c6794244B5f66a09eAEbf66254237) | HSKSwap SwapRouter02 |

Mainnet (chain 177):

| Address | What |
| --- | --- |
| [`0x4ff5...05dC`](https://hashkey.blockscout.com/address/0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC) | HSKSwap pool WHSK/USDT 0.3% (token0 WHSK 18 dec, token1 USDT 6 dec) |
| [`0x2c16...D8F3`](https://hashkey.blockscout.com/address/0x2c16f75b95Cf1390c328aB70e2CEE7f4b80bD8F3) | HSKSwap SwapRouter02 |
| `<log-address>` | `PredictionLog` (NOT LIVE YET) |
| `<vault-address>` | `AgentVault` (NOT LIVE YET) |

The web proxy (`web/app/api/rpc/route.ts`) allows only `eth_chainId`, `eth_blockNumber`, `eth_call`, `eth_getLogs`, `eth_getBlockByNumber` and `eth_estimateGas`. It cannot send a transaction.

## Event definition

Source: [`contracts/src/PredictionLog.sol`](../contracts/src/PredictionLog.sol).

- `base` = the pool's 10-minute TWAP tick at commit (`WINDOW = 600` s), stored by the contract in `commit`.
- `end` = the 10-minute TWAP tick that ends at `committedAt + horizon`, read by the contract in `resolve`.
- UP hits when `end - base > K`. DOWN hits when `base - end > K`. Both are strict, so a move of exactly `K` ticks is a miss.
- One tick is about 1 bp of price. Mean ticks round toward negative infinity, as in `Twap.meanTick`.
- Brier per prediction: `brier1e8 = (pBps - 10000 * o)^2`, with `o` = 1 on a hit and 0 on a miss. Mean Brier = `sumBrier1e8 / (1e8 * nResolved)`.
- `horizon` must be between `MIN_HORIZON = 900` s and `MAX_HORIZON = 86400` s. `pBps` must be at most 10000. `K` (`thresholdTicks`) must be above 0.
- If the pool history no longer covers the end window (`observe` reverts `OLD`, about 3 days back), the prediction becomes VOID and is not scored.
- The live horizon and `K` are frozen in [`docs/decisions.md`](decisions.md). The keeper defaults are `HORIZON = 1800` and `K_TICKS = 10`.

**Commit hash.** `predHash = keccak256(abi.encode(modelHash, featuresHash, pBps, horizon, dir, K, nonce))`, with `dir` 0 = UP and 1 = DOWN. The probability, direction, horizon and `K` are public in the `PredictionCommitted` event at commit time. The hash hides only the model, the features and the nonce until `reveal(id, modelHash, featuresHash, nonce)`, which reverts `HashMismatch` if they do not match. Anyone can call `reveal`. The keeper writes the reveal material to `evidence/commits.jsonl` at commit time and sends `reveal` from that file once the call has resolved (see the housekeeping timer below).

**Abstentions.** `abstain(featuresHash, reason)` increments `nAbstained` and emits `Abstained`. Reasons:

| Reason | Meaning |
| --- | --- |
| 1 | v0 BASELINE: no signal (\|gap_bps\| < 10) |
| 2 | v1: probability too close to the base rate |
| 3 | DATA_STALE: features could not be built |
| 4 | news gate risk event (Firecrawl search, Laya decision); `featuresHash` is the hash of the gate JSON |

**Events.** `PredictionCommitted`, `Abstained`, `PredictionRevealed`, `PredictionResolved`, `PredictionVoid`, `PredictorSet`. `scoreboard()` returns `nCommitted, nResolved, nVoid, nAbstained, nHits, sumBrier1e8`. `/verify` recomputes `nCommitted`, `nResolved`, `nVoid`, `nHits` and `sumBrier1e8` from the prediction events. It does not recheck `nAbstained`.

## Vault gates

Source: [`contracts/src/AgentVault.sol`](../contracts/src/AgentVault.sol). The keeper can only open a long WHSK position backed by a fresh UP prediction. Each gate is a custom error, so a refused trade reverts with its name.

| Gate (error) | Fires when | Trust |
| --- | --- | --- |
| `NotKeeper` | `postRef`, `buy` or `close` from any address but the keeper | trustless |
| `OverTradeCap` | `usdtIn` is 0, above `params.tradeUsdt`, or above the immutable `HARD_MAX_TRADE_USDT` | trustless |
| `Cooldown` | less than `cooldown` s since the last buy | trustless |
| `DailyLossCap` / `TooManyTrades` | realised loss or buy count for the UTC day hits its cap | trustless |
| `PositionOpen` | a position is already open (one at a time) | trustless |
| `PredictorNotAllowed` / `PredNotOpen` / `PredNotUp` / `PredBelowMinP` | backing prediction is from a removed predictor, not OPEN, not UP, or below `minPBps` | trustless |
| `PredNotFresh` | backing prediction was committed more than `MAX_PRED_AGE = 300` s ago | trustless |
| `TwapDeviation` | \|spot tick - 10-min TWAP tick\| > `maxTwapDevTicks` | trustless (pool data) |
| `BadRef` | keeper `postRef` with a zero price or a future timestamp | keeper-attested (bounded) |
| `RefStale` / `RefDeviation` | keeper reference is older than `refMaxAge`, or pool spot is more than `maxRefDevBps` from it | keeper-attested |
| router `Too little received` | fill is worse than the reference price minus `maxSlipBps` (`minOut` computed on chain) | keeper-attested |
| `PostTradeDeviation` | our own swap moved the pool spot tick by more than `maxSlipBps` ticks (whole tx reverts) | trustless |
| `NoPosition` | `close` or `triggerStop` with no open position | trustless |
| `StopNotHit` | `triggerStop` while the 10-min TWAP tick is above `entryTick - stopTicks` | trustless |
| `EnforcedPause` | owner paused the vault; `close` and `triggerStop` still work | owner |
| `OverHardLimit` | owner `setParams` above an immutable hard limit, or `maxRefDevBps` above 2000 | trustless |
| `OwnableUnauthorizedAccount` | `withdraw`, `setParams`, `setKeeper`, `pause` from any address but the owner | trustless |

`renounceOwnership` reverts `RenounceDisabled` on both contracts. The keeper has no function that moves funds out of the vault.

**Deploy values** (from `contracts/script/Deploy.s.sol`; the testnet values are in [`deployments/testnet.json`](../deployments/testnet.json)):

| Value | Setting |
| --- | --- |
| Hard limits (immutable) | `HARD_MAX_TRADE_USDT = 10e6` (10 USDT), `HARD_MAX_SLIP_BPS = 100`, `HARD_MAX_DEV_TICKS = 50` |
| `tradeUsdt` | `5e6` (5 USDT) |
| `cooldown` | 1800 s |
| `minPBps` | 2000 (set from the backtest) |
| `stopTicks` | 100 |
| `maxSlipBps` | 100 |
| `maxTwapDevTicks` | 30 |
| `maxRefDevBps` | 150 |
| `refMaxAge` | 600 s |
| `dailyLossCapUsdt` | `3e6` (3 USDT) |
| `maxTradesPerDay` | 6 |

## Close reasons

`PositionClosed(predId, reason, usdtOut, pnlUsdt)` carries one of three reasons. Every close sells all WHSK back to USDT with `minOut` = pool spot value minus `maxSlipBps`, and adds any loss to the day's loss.

| Reason | Name | Who | When |
| --- | --- | --- | --- |
| 1 | horizon end | keeper, `close(1)` | `now >= closeAfter`, where `closeAfter = committedAt + horizon` of the backing prediction |
| 2 | stop | anyone, `triggerStop()` | 10-min TWAP tick <= `entryTick - stopTicks`; otherwise it reverts `StopNotHit` |
| 3 | manual | keeper, `close(3)` | operator decision |

Only reason 2 is checked on chain, through `triggerStop`. `close(uint8 reason)` is keeper-only and accepts any reason at any time, so the "When" column for reasons 1 and 3 is keeper policy, not a contract rule.

## Keeper loop

Source: `keeper/src/` (runtime loop in `index.ts`). Three timers:

1. **Cycle, every 10 min.**
   1. News gate (only when `NEWS_GATE` is set): read the gate JSON written by `model/news.py`. A risk event gives `abstain(gateHash, 4)` for UP and DOWN, and the cycle stops. A stale or broken file is logged as `GATE_STALE` and ignored ([`gate.ts`](../keeper/src/gate.ts)).
   2. Fetch the last 20 CEX 5m candles and the pool TWAP grid (one `observe` call pinned to one block). Any error gives `features = null`.
   3. `featuresHash = keccak256(JSON.stringify(features))`. Null features give `abstain(featuresHash, 3)` and the cycle stops.
   4. Decide per direction. v0 BASELINE (default): if \|gap_bps\| < 10, abstain with reason 1; else commit UP and DOWN with `p = clamp(0.05 + 0.4 * max(+-gap, 0) / 100, 0.02, 0.6)`. v1 (picked by the operator with `MODEL=v1`, to be set only when `model/report.json` has `use_v1` true, so both directions pass the switch rule; the keeper does not check report.json itself; a failing direction ships with delta = 1 and always abstains): logistic model; abstain with reason 2 when \|p - base rate\| < delta.
   5. For each commit: random 256-bit nonce, `predHash` as above, simulate, send, wait for the receipt, then append the reveal material to `evidence/commits.jsonl`.
   6. If the commit was UP and a vault is set: post a fresh reference price, then `buy(latestId, params.tradeUsdt)`. A simulated revert is logged as `buy refused (simulation)` with the decoded error.
2. **Housekeeping, every 60 s.** If the vault position is open and `now >= closeAfter`, call `close(1)`. Then call `resolve(id)` on every OPEN prediction past `committedAt + horizon + 15 s`, oldest first. Then send `reveal(id, modelHash, featuresHash, nonce)` for each resolved call in `evidence/commits.jsonl` not yet revealed ([`reveal.ts`](../keeper/src/reveal.ts)), and record the reveal tx there.
3. **Reference price, every 2 min** (only when a vault is set): `postRef(price1e6, ts)` from the HashKey Global close.

Every transaction goes through one guarded send path in `index.ts`, with helpers in [`guard.ts`](../keeper/src/guard.ts): simulate first (a revert is logged and not sent), then the kill switch (`KILL=1` or a `keeper/STOP` file stops all sends and skips every timer), then the daily tx and gas budgets (`MAX_TX_PER_DAY`, `MAX_GAS_WEI_PER_DAY`; `close` and `resolve` are exempt). Each attempt is appended to the hash-chained audit log `evidence/audit.jsonl` ([`audit.ts`](../keeper/src/audit.ts)). Before the first send the keeper checks the RPC chain id and that each contract has code.

Logs go to `evidence/keeper.log`. Missed cycles show as gaps between `PredictionCommitted` and `Abstained` timestamps on chain.

## Trust model

| Input | Trust | Why |
| --- | --- | --- |
| Outcome and Brier score | trustless | The contract reads the pool's own TWAP in `commit` and `resolve`. Anyone can call `resolve`, and `/verify` recomputes every score from events and pool state. |
| TWAP gates on the vault | trustless | `TwapDeviation` and `PostTradeDeviation` read the pool directly. |
| Reference price | keeper-attested | The keeper posts the HashKey Global price with `postRef`. The contract bounds it: it must be fresher than `refMaxAge`, pool spot must sit within `maxRefDevBps` of it, and `maxRefDevBps` cannot exceed 2000. A wrong reference can at most cause a refused trade or a capped trade. |
| Close reason | keeper-attested, except stop | Reasons 1 and 3 and their timing come from the keeper. Reason 2 is only emitted through `triggerStop`, which checks the TWAP. |
| Model and features | committed, then revealed | The hash fixes them before the outcome. Unrevealed commits still count in the score and show as "not revealed" on `/verify`. |
| Keeper key | burner, capped | It can commit, abstain, reveal, resolve, post a reference and trade inside the caps. It cannot withdraw, change params or exceed the immutable hard limits. |
| Owner key | burner, trusted | It can pause, set the keeper and predictors, set params below the hard limits, and withdraw. |

Threats and residual risk: [`docs/THREAT.md`](THREAT.md).
