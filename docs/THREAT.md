# Threat model

What can go wrong with AlphaProof, what stops it, and what is left. Spec: [alphaproof.md](alphaproof.md), sections on `PredictionLog`, `AgentVault` and section 9.1.

This page names parameters, not values. The deployed values are in `deployments/` and `docs/decisions.md`; check them there before you quote one.

## Actors

| Actor | Can do | Cannot do |
| --- | --- | --- |
| Keeper (burner key) | Commit and abstain on `PredictionLog`; `postRef`, `buy` and `close` on `AgentVault` | Withdraw from the vault, change params, edit or delete a past prediction |
| Owner (burner key) | `setPredictor`, `setKeeper`, `setParams`, `pause`, `withdraw` | Set `tradeUsdt`, `maxSlipBps`, `maxTwapDevTicks` or `maxRefDevBps` above its immutable hard limit, renounce ownership, edit or delete a past prediction or score |
| Anyone | `resolve(id)`, `reveal(...)`, read every event and recompute every score; `triggerStop()`, which sells the open position once the 10-minute TWAP is `stopTicks` below entry | Commit, open a trade or withdraw funds |

Trust labels used below, the same as in `AgentVault`: **trustless** (contract and pool data only), **keeper-attested** (we post it, the contract bounds it), **owner** (we control it).

## Threats

### 1. Compromised keeper key

- **Threat:** someone steals the keeper key from the VM and sends junk predictions or bad trades.
- **Mitigation:** the key is a burner with a few HSK for gas and no user funds. It cannot withdraw from the vault. Every `buy` must pass the on-chain gates: per-trade cap, immutable `HARD_MAX_TRADE_USDT`, cooldown, daily loss cap, trades per day, one open position, TWAP deviation, slippage and post-trade deviation. The fresh UP prediction gate and the reference deviation gate do not bind a stolen keeper key: the same key is a predictor and calls `postRef`, so it can commit UP with any `pBps` and post a matching reference. The owner revokes the key with `setPredictor(keeper, false)` and `setKeeper`. `pause` stops `buy` but not `close`. `.env` is `chmod 600` and never in git. Trust: trustless gates, owner recovery.
- **Residual risk:** until the owner reacts, the attacker can make capped trades until realised loss reaches the daily loss cap, plus one more trade, since the cap is checked before a buy and loss is counted only on close. With `dailyLossCapUsdt` set to 0 there is no loss cap. The attacker can also commit junk predictions. Those predictions stay in the record for good and count in `scoreboard()`. They carry timestamps, so the window of the compromise is visible.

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
- **Mitigation:** trade size is small and capped by an immutable hard limit. On `buy`, `minOut` comes from the reference price minus `maxSlipBps`, so a sandwich that pushes the fill below it makes the router revert (`Too little received`). `TwapDeviation` refuses entries after a recent push; `PostTradeDeviation` bounds our own swap's impact. A front-run of a commit does not change the record: the probability was already on chain. Trust: trustless gates, keeper-attested reference.
- **Residual risk:** a sandwich on a `buy` can still take up to `maxSlipBps`. `close` and `triggerStop` take `minOut` from the live pool spot in the same tx and run no TWAP or post-trade check. A sandwiched or forced-stop exit can lose up to the open position's value, at most `HARD_MAX_TRADE_USDT`. The daily loss cap only blocks later buys. A front-run on our own commit can also move the pool in our favour; see threat 2.

### 5. Selective silence

- **Threat:** the agent only speaks when it feels sure, or stays quiet after a bad run, so the record looks better than it is.
- **Mitigation:** every cycle ends in a commit or an on-chain `abstain(featuresHash, reason)` with a reason code: 1 no signal (v0), 2 inside the abstain band (v1), 3 data stale. Each abstain is a public `Abstained` event on Blockscout and counts in `scoreboard().nAbstained`, which the landing scoreboard shows. The keeper runs every 10 minutes, so a missing cycle shows up as a gap in the event timeline. Trust: trustless for what was logged.
- **Residual risk:** the contract cannot prove a cycle happened. If the keeper skips a cycle and logs nothing, there is only a gap. Gaps are visible, but their cause is our word.

### 6. Model swap after the fact

- **Threat:** we claim a better model made a call after we see the outcome.
- **Mitigation:** commit-reveal. `predHash = keccak256(abi.encode(modelHash, featuresHash, pBps, horizon, dir, thresholdTicks, nonce))` goes on chain before the outcome. `reveal` checks the hash on chain and emits `modelHash` and `featuresHash`. The v1 model hash is the keccak of the exact `model_v1.json` bytes. The nonce and features for every commit are published in `evidence/commits.jsonl`, so anyone can call `reveal`. `/verify` names the model from the revealed hash and shows "not revealed" otherwise. The switch rule from v0 to v1 is in `docs/model-card.md`, and the choice is recorded in `docs/decisions.md` before use. Trust: trustless.
- **Residual risk:** reveal is optional. An unrevealed prediction still counts in the score but carries no model name. A committed model hash shows which model made a call, not that the model was trained honestly; that rests on the walk-forward report in `docs/BACKTEST.md`.

### 7. RPC failure and `OLD` (VOID)

- **Threat:** the RPC fails, or nobody resolves a prediction until the pool's observation history no longer covers its end window. `observe` then reverts `OLD`.
- **Mitigation:** when input data is stale or missing but the chain RPC works, the keeper logs `abstain(..., 3)` instead of guessing. A full RPC outage cannot send an abstain either, so it shows as a gap (threat 5) until the backup RPC URL is used. `resolve` turns a prediction whose window is gone into VOID instead of scoring it, and counts it in `nVoid`. Anyone can call `resolve`, not only the keeper, and the keeper resolves within minutes of the horizon. Trust: trustless.
- **Residual risk:** VOID predictions drop out of the Brier score. Someone could let bad calls go VOID by not resolving them for at least 3 days (between 3 and 7 days at the 2 Dec fact check, UNVERIFIED now). `nVoid` is public, so check it: a high VOID count is a warning sign.

### 8. Owner key compromise

- **Threat:** someone steals the owner key.
- **Mitigation:** the owner is a burner key that is not used on the VM. Ownership transfer is two-step (`Ownable2Step`) and `renounceOwnership` is disabled. Only `tradeUsdt`, `maxSlipBps`, `maxTwapDevTicks` and `maxRefDevBps` have immutable hard limits. The owner cannot edit or delete any prediction, resolution or score. The vault holds only a small amount. Trust: owner.
- **Residual risk:** the attacker can `withdraw` all vault funds and set the uncapped params freely: `dailyLossCapUsdt` to 0 (no loss cap), `maxTradesPerDay` up to 255, `cooldown` to 0, and any `refMaxAge`, `minPBps` or `stopTicks`. The attacker can also replace the keeper, pause the vault and add new predictors. `scoreboard()` sums every predictor, so predictions from an added address would mix into the totals. Each `PredictionCommitted` event carries the predictor address, so those rows can be told apart.

### 9. Over-claiming from small samples

- **Threat:** we, or a reader, treat a handful of resolved calls as proof of skill.
- **Mitigation:** every number carries a label: LIVE, BACKTEST, BASELINE, SIMULATED or NOT LIVE YET. Live calls use the v0 BASELINE unless the walk-forward backtest shows Brier skill over climatology with a 90% block-bootstrap interval above zero in both directions, per the switch rule in `docs/model-card.md`. Scores are shown next to climatology, and the base rates are in `docs/decisions.md` and `docs/BACKTEST.md`. `/agent` prints "small sample, not evidence of skill" with every score. We do not lower `K` to make more hits. The repo and site avoid return and performance wording. Trust: our process, checked in public.
- **Residual risk:** the live window of a hackathon is hours, not weeks, so any LIVE score is noisy. A backtest on about 3 days of data (the pool history reachable at the 2 Dec fact check, UNVERIFIED now) is noisy too. Read every result as a record to check, not as evidence of an edge.

### 10. Keeper runaway or leak (off-chain)

- **Threat:** a bug, a bad RPC or a bad config makes the keeper send txs that revert, burn gas in a loop, talk to the wrong chain, or print a key into `keeper.log`.
- **Mitigation:** `keeper/src/guard.ts` and `keeper/src/audit.ts`, on top of the on-chain gates. Every write is simulated at the latest block first; a revert is logged with its decoded error and not sent. A kill switch (`KILL=1` or the file at `KILL_FILE`, default `keeper/STOP`) stops every send and logs `KILLED` each tick. Per-UTC-day caps on sent txs (`MAX_TX_PER_DAY`, default 2000, above the scheduled rate of about 6 txs every 10 minutes) and gas spent (`MAX_GAS_WEI_PER_DAY`, default 1 HSK) log `BUDGET` and stop sending, except `close` and `resolve`, which only the kill switch stops; each send reserves its gas limit times the max fee before broadcast, so a broadcast whose receipt never arrives still counts; a restart reloads the day's spend from the audit file. The keeper refuses to start if the RPC chain ID differs from `CHAIN_ID`, if `LOG_ADDRESS` or `VAULT_ADDRESS` has no code, or if `keeper/.env` is group- or world-readable. Every send attempt is appended to `evidence/audit.jsonl` (or `AUDIT_FILE`) as a hash chain, `hash = keccak256(prev + line)`; `verifyAudit` names the first broken line. Log lines mask bare 0x 64-hex values and the value of any env var whose name contains KEY or SECRET. Trust: our process.
- **Residual risk:** these checks run in the keeper process, so a stolen key used elsewhere skips them all (threat 1). The audit chain shows edits and reorders but not a file cut at the end or rewritten in full; the on-chain events stay the record. Redaction keeps 64-hex values labelled `tx` or `hash`, so a key printed under one of those labels would not be masked. The gas cap is checked before a send but counted after the receipt, so the last tx of a day can pass it. A broadcast that fails is counted until a restart only, because its audit row has no tx hash.

### 11. Paid signal and news gate (off-chain)

- **Threat:** a bad HSP quote makes the buyer sign too much, to the wrong address or on the wrong chain. Someone floods the public seller. A scraped headline carries an injection that tries to make the agent trade more.
- **Mitigation:** `keeper/src/hsp.ts` refuses to sign over `MAX_PAY_RAW`, past `MAX_PAY_RAW_PER_DAY`, to a `pay_to` or permit2 spender outside `PAY_TO_ALLOW`, with a chain, token, amount or type that does not match `get_chain_config`, or with a missing or past `quote_expires_at`. `scripts/pay.mjs` asks for a typed yes before it signs and again before it submits, and never approves or funds. The seller (`keeper/src/sell.ts`) allows 10 requests a minute per IP, refuses bodies over 1 KB, serves two routes, sends no CORS headers and binds to 127.0.0.1 unless `SIGNAL_HOST` is set. `model/news.py` strips HTML, URLs and control characters and caps lengths before Laya, which picks from fixed labels; any bad input or output writes a gate with `risk_event` false and an `error`. The keeper (`keeper/src/gate.ts`) reads only `risk_event` and the gate age: `risk_event` true makes it abstain with reason 4, and a stale or broken gate is ignored. News can make the keeper hold back, never trade more. Trust: our process.
- **Residual risk:** the daily spend cap has no file lock, so two buyers run at once can each pass it, and its state lives in `keeper/dist/spend.json`, so deleting `dist` resets the day. Behind a reverse proxy every buyer shares one rate bucket. A news outage removes the gate and shows only as `GATE_STALE` or an `error` in the gate file. A crafted headline could still push `risk_event` to true and make the keeper abstain; those abstains are public with reason 4.
