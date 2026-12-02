# Threat model

What can go wrong with AlphaProof, what stops it, and what is left. Spec: [alphaproof.md](alphaproof.md), sections on `PredictionLog`, `AgentVault` and section 9.1.

Status: NOT LIVE YET. Parameter values below are the suggested deploy values from the build doc. The deployed values live in `deployments/` and `docs/decisions.md`; check them there before you quote one.

## Actors

| Actor | Can do | Cannot do |
| --- | --- | --- |
| Keeper (burner key) | Commit and abstain on `PredictionLog`; `postRef`, `buy` and `close` on `AgentVault` | Withdraw from the vault, change params, edit or delete a past prediction |
| Owner (burner key) | `setPredictor`, `setKeeper`, `setParams` within the immutable hard caps, `pause`, `withdraw` | Raise a cap above the hard limit, renounce ownership, edit or delete a past prediction or score |
| Anyone | `resolve(id)`, `reveal(...)`, `triggerStop()`, read every event and recompute every score | Commit, trade or move funds |

Trust labels used below, the same as in `AgentVault`: **trustless** (contract and pool data only), **keeper-attested** (we post it, the contract bounds it), **owner** (we control it).

## Threats

### 1. Compromised keeper key

- **Threat:** someone steals the keeper key from the VM and sends junk predictions or bad trades.
- **Mitigation:** the key is a burner with a few HSK for gas and no user funds. It cannot withdraw from the vault. Every `buy` must pass the on-chain gates: per-trade cap, immutable `HARD_MAX_TRADE_USDT`, cooldown, daily loss cap, trades per day, one open position, a fresh committed UP prediction, TWAP deviation, reference deviation, slippage and post-trade deviation. The owner can revoke it with `setPredictor(keeper, false)`, `setKeeper` and `pause`. `.env` is `chmod 600` and never in git. Trust: trustless gates, owner recovery.
- **Residual risk:** until the owner reacts, the attacker can make capped trades up to the daily loss cap and can commit junk predictions. Those predictions stay in the record for good and count in `scoreboard()`. They carry timestamps, so the window of the compromise is visible.

### 2. Thin-pool manipulation

- **Threat:** the WHSK/USDT pool is thin (about 2 swaps per 3 h at the fact check, UNVERIFIED now). Someone, us included, moves the price to make a prediction hit, or to trick the vault into a bad entry.
- **Mitigation:** scoring uses the 10-minute TWAP at commit and at `commit + horizon`, not spot. A hit needs a strict move of more than `K` ticks. The vault refuses a buy when spot is more than `maxTwapDevTicks` from the 10-minute TWAP (`TwapDeviation`), and reverts the whole tx if its own swap moves the pool more than `maxSlipBps` ticks (`PostTradeDeviation`). Every swap in the pool is public on chain, so anyone can check the swaps inside a scoring window. Trust: trustless.
- **Residual risk:** moving a 10-minute TWAP in a thin pool is cheap. The TWAP raises the cost, it does not remove it. A small number of resolved predictions can be moved by a small number of swaps. Read scores together with the swap history of the pool.

### 3. Keeper-attested reference price

- **Threat:** the CEX reference price that the vault uses for `RefDeviation` and `minOut` comes from the keeper. A wrong or malicious reference loosens the slippage floor.
- **Mitigation:** `postRef` is keeper-only and rejects a zero price or a future timestamp. A reference older than `refMaxAge` is refused (`RefStale`). Pool spot more than `maxRefDevBps` from the reference is refused (`RefDeviation`), and `maxRefDevBps` cannot exceed `MAX_REF_DEV_BPS_LIMIT`. `minOut` is computed on chain from the reference, never sent by the keeper. `PostTradeDeviation` still bounds the pool move. `PredictionLog` never reads the reference, so scores do not depend on it. Trust: keeper-attested, labelled as such.
- **Residual risk:** inside `maxRefDevBps` the reference is trusted as posted. A bad reference can widen the accepted fill by up to `maxRefDevBps` plus `maxSlipBps`, bounded by the trade cap and daily loss cap.

### 4. Sandwich and front-running

- **Threat:** a searcher sees the keeper's `buy` in the mempool and sandwiches it, or trades on a public commit before the vault does.
- **Mitigation:** trade size is small and capped by an immutable hard limit. `minOut` comes from the reference price minus `maxSlipBps`, so a sandwich that pushes the fill below it makes the router revert (`Too little received`). `PostTradeDeviation` and `TwapDeviation` refuse entries after a recent push. A front-run of a commit does not change the record: the probability was already on chain. Trust: trustless gates, keeper-attested reference.
- **Residual risk:** a sandwich can still take up to `maxSlipBps` per trade, inside the daily loss cap. A front-run on our own commit can also move the pool in our favour; see threat 2.

### 5. Selective silence

- **Threat:** the agent only speaks when it feels sure, or stays quiet after a bad run, so the record looks better than it is.
- **Mitigation:** every cycle ends in a commit or an on-chain `abstain(featuresHash, reason)` with a reason code: 1 no signal (v0), 2 inside the abstain band (v1), 3 data stale. `nAbstained` is in `scoreboard()` and `/verify` shows abstains next to predictions. The keeper runs every 10 minutes, so a missing cycle shows up as a gap in the event timeline. Trust: trustless for what was logged.
- **Residual risk:** the contract cannot prove a cycle happened. If the keeper skips a cycle and logs nothing, there is only a gap. Gaps are visible, but their cause is our word.

### 6. Model swap after the fact

- **Threat:** we claim a better model made a call after we see the outcome.
- **Mitigation:** commit-reveal. `predHash = keccak256(abi.encode(modelHash, featuresHash, pBps, horizon, dir, thresholdTicks, nonce))` goes on chain before the outcome. `reveal` checks the hash on chain and emits `modelHash` and `featuresHash`. The v1 model hash is the keccak of the exact `model_v1.json` bytes. The nonce and features for every commit are published in `evidence/commits.jsonl`, so anyone can call `reveal`. `/verify` names the model from the revealed hash and shows "not revealed" otherwise. The switch rule from v0 to v1 is frozen in `docs/decisions.md` before use. Trust: trustless.
- **Residual risk:** reveal is optional. An unrevealed prediction still counts in the score but carries no model name. A committed model hash shows which model made a call, not that the model was trained honestly; that rests on the walk-forward report in `docs/BACKTEST.md`.

### 7. RPC failure and `OLD` (VOID)

- **Threat:** the RPC fails, or nobody resolves a prediction until the pool's observation history no longer covers its end window. `observe` then reverts `OLD`.
- **Mitigation:** when features cannot be computed, the keeper logs `abstain(..., 3)` instead of guessing. `resolve` turns a prediction whose window is gone into VOID instead of scoring it, and counts it in `nVoid`. Anyone can call `resolve`, not only the keeper, and the keeper resolves within minutes of the horizon. A second RPC URL is kept ready. Trust: trustless.
- **Residual risk:** VOID predictions drop out of the Brier score. Someone could let bad calls go VOID by not resolving them for about 3 days. `nVoid` is public, so check it: a high VOID count is a warning sign.

### 8. Owner key compromise

- **Threat:** someone steals the owner key.
- **Mitigation:** the owner is a burner key that is not used on the VM. Ownership transfer is two-step (`Ownable2Step`) and `renounceOwnership` is disabled. The owner cannot raise any vault cap above its immutable hard limit, and cannot edit or delete any prediction, resolution or score. The vault holds only a small amount. Trust: owner.
- **Residual risk:** the attacker can `withdraw` all vault funds, replace the keeper, pause the vault and add new predictors. `scoreboard()` sums every predictor, so predictions from an added address would mix into the totals. Each `PredictionCommitted` event carries the predictor address, so those rows can be told apart.

### 9. Over-claiming from small samples

- **Threat:** we, or a reader, treat a handful of resolved calls as proof of skill.
- **Mitigation:** every number carries a label: LIVE, BACKTEST, BASELINE, SIMULATED or NOT LIVE YET. Live calls use the v0 BASELINE unless the walk-forward backtest shows Brier skill over climatology with a 90% block-bootstrap interval above zero in both directions. Scores are shown next to climatology and the base rates. `/agent` prints "small sample, not evidence of skill" with every score. We do not lower `K` to make more hits. The repo and site avoid return and performance wording. Trust: our process, checked in public.
- **Residual risk:** the live window of a hackathon is hours, not weeks, so any LIVE score is noisy. A backtest on about 3 days of data is noisy too. Read every result as a record to check, not as evidence of an edge.
