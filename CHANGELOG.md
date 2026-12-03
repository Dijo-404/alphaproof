# Changelog

All notable changes to this project are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- `HSP_CHAIN_ID` picks the chain of the HSP payment token (default 133; the VM uses 84532).
- Keeper reveals each committed call after it resolves: `keeper/src/reveal.ts` reads `evidence/commits.jsonl`, sends `reveal(id, modelHash, featuresHash, nonce)` through the guarded send path once per id, and records `{ revealed, tx }` so a restart does not reveal twice (#46).
- Tighten-only risk chat on `/agent`: `set cap|cooldown|min p|stop|slippage|twap|ref|ref age|loss cap|trades N` and `pause` are checked by `web/lib/risk.ts` against the current params (looser values and `unpause` are REFUSED with the rule), simulated as `setParams`/`pause` from `owner()`, then sent only after the owner signs in the wallet, with the rail re-read and the changed row lit; `risk`, `position` and `pnl` (summed `PositionClosed` P&L and recent `TradeExecuted`/`PositionClosed` events, LIVE (TESTNET) on chain 133) commands and chips (#44).
- Safety layers table on `/signals` (each layer, where it is enforced, LIVE (TESTNET) for on-chain vault rules, NOT LIVE YET otherwise), an `/agent` link to it, and the same table in the README Safety section (#43).
- Keeper safety layer: simulate every write at the latest block and skip on revert, kill switch (`KILL=1` or `KILL_FILE`, default `keeper/STOP`), per-UTC-day `MAX_TX_PER_DAY` and `MAX_GAS_WEI_PER_DAY` caps, chain ID and contract code pin at start, refuse a group- or world-readable `keeper/.env`, hash-chained `evidence/audit.jsonl` (`AUDIT_FILE`) with `verifyAudit`, and key/secret redaction in logs (#40).
- HSP spend guard and seller hardening: the buyer refuses to sign over `MAX_PAY_RAW`, past `MAX_PAY_RAW_PER_DAY` (day state in `keeper/dist/spend.json`), to a `pay_to` outside `PAY_TO_ALLOW`, with a chainId, verifyingContract, amount or primaryType that does not match `get_chain_config` and the quote, or past `quote_expires_at`; signatures are shown as their first 10 chars only; the seller rate limits 10 requests a minute per IP, refuses bodies over 1 KB and binds to 127.0.0.1 unless `SIGNAL_HOST` is set (#41).
- Web `/signals` page (HSP paid signal flow, seller endpoint from `NEXT_PUBLIC_SIGNAL_URL` or NOT LIVE YET, current committed call, reason 4 news gate count from chain), sidebar link, `REASONS[4]`, `docs/HSP.md`, README Track 2 section and a `/signals` judge step (#39).
- Keeper news gate: `NEWS_GATE` points at the gate JSON from `model/news.py`; on `risk_event` both directions abstain with reason 4 and featuresHash = keccak256 of the raw file bytes, a gate older than 2x `NEWS_EVERY_MIN` or malformed logs `GATE_STALE` and is ignored, logs carry `GATE` and `commits.jsonl` rows a `gate` field; unset keeps the keeper unchanged (#37).
- `model/news.py` news gate: Firecrawl v2 news search (last day) for HashKey/HSK, Laya (`convaiinnovations/laya`) regime and major-negative-event decision with UNCALIBRATED probabilities, canonical gate JSON with sha256, fails to no-gate on any error; `--once` or a `NEWS_EVERY_MIN` loop (#36).
- HSP paid signals (Track 2, NOT LIVE YET): `keeper/src/hsp.ts` MCP client that checks all 8 tools and every argument against the live input schemas, `keeper/src/sell.ts` seller (`POST /signal/order`, `GET /signal/:flow_id` serves the latest PredictionLog id only on payment-safe or payment-finalized with verified attribution, git-ignored receipts), `scripts/pay.mjs` buyer with a typed "yes" before signing and before submitting, requote on expiry or 30043 and no duplicate orders, pm2 `alphaproof-sell` and `alphaproof-news` apps, `evidence/hsp.md` placeholder (#38).
- `docs/SUBMIT.md`: TESTNET BUIDL field drafts, DRAFT X posts, a 2:30 video shot list for the current site flow, and the 9.5 QA checklist run with findings; build doc voice-over and risk row reworded to drop banned words (#25).
- TESTNET evidence rows in `docs/PROOF.md` (deploys, verification, first abstain, commit and resolve, scoreboard counts, Vercel site), NOT LIVE YET rows for mainnet, refusal, swap and `/verify`, a mainnet status note, and an `evidence/refusal.txt` header (#22).
- Web redesign: landing with a three.js arc of live record cards (scroll moves back in time, click opens the tx), live block/UTC/next-cycle HUD, sign-in (browser wallet or no wallet), `/dashboard` with scoreboard, calls chart, latest calls with Resolve for due calls, vault state and abstain reasons; Verify, Agent and Model share the dashboard shell (framer-motion, anime.js, three) (#35).
- Keeper TESTNET short-history mode: `MIN_HISTORY_MIN` (chain 133 only, at least 40) builds the TWAP grid over the pool's available history, caps `mins_since_pool_move` at that span, and tags logs `SHORT_HISTORY` and `commits.jsonl` rows `shortHistory`/`historyMin` (#34).
- TESTNET pool on chain 133: mock tWHSK/tUSDT tokens, a 0.3% HSKSwap pool at 0.0804 with 240 observations and full-range liquidity (`contracts/script/Pool.s.sol`, `deployments/testnet.json`) (#33).
- Testnet switch: `Deploy.s.sol` reads pool, router, WHSK and USDT from env (required on chain 133); keeper `CHAIN_ID` tags logs and `commits.jsonl` rows with `network`; web `NEXT_PUBLIC_CHAIN_ID` and `NEXT_PUBLIC_POOL_ADDRESS` with a TESTNET badge and "LIVE (TESTNET)" tags (#32).
- TESTNET `PredictionLog` and `AgentVault` deployed on chain 133, verified on testnet Blockscout, vault funded with 30 mock tUSDT (#21 rehearsal).
- Web `/model` page: BACKTEST reliability diagram (all test rows) and pooled Brier skill with its 90% interval per direction, plain SVG from `model/report.json`; window length read from the report (#27).
- Real-data model run: H 1800 and K 10 frozen at G1 (fallback), BACKTEST shows NO EDGE for UP and DOWN, so v0 (BASELINE) stays live; `model_v1.json`, hash, report and parity fixture committed.
- Foundry `PredictionLogTest`: TWAP base tick, commit guards, UP/DOWN Brier (p = 7000), strict threshold, resolve errors, scoreboard, VOID, reveal, negative-tick rounding, renounce lock, and a 1,000-run Brier bound fuzz.
- Mainnet fork tests in `contracts/test/Fork.t.sol` for the WHSK/USDT pool, a 2 USDT buy and close, and a SIMULATED commit/resolve. Skipped unless `FORK=1`.
- Deploy script (`DEPLOY_VAULT`, `EXISTING_LOG`, chain 177 or 133) and scripts for ABI export, Blockscout verify, and the refusal transaction.
- Repo layout: `contracts/`, `keeper/`, `model/`, `web/`, `abi/`, `deployments/`, `evidence/`, `scripts/`, `docs/`.
- `PredictionLog` and `AgentVault` sources from the build doc, with `IPool`, `IRouter` and `Twap`. Compiled with solc 0.8.24 (runtime sizes 6.1 KB and 11.2 KB).
- Contract ABIs in `abi/`.
- Test mocks: `MockToken`, `MockPool` (tick history, `OLD` revert), `MockRouter` (price, impact, tick move).
- Keeper scaffold with shared types and stubs for `features.ts` and `model.ts`.
- Web scaffold (Next.js 14) with `lib/chain.ts`.
- Web `/verify` page: recomputes outcomes, Brier and the pool TWAP (last 10) from chain events and compares them with `scoreboard()`.
- Model `common.py` with label and rounding tests.
- Model `fetch.py` writes HashKey Global 5m candles and the pool TWAP grid (`cex_5m.csv`, `pool_grid.csv`).
- Model `rates.py`: UP/DOWN base-rate table for K in {5, 10, 20, 30} and H in {1800, 7200}, saved to `data/rates.csv`, with `pick` for K and H.
- Model `features.py` feature builder with no-lookahead, contract label and since-cap tests. It skips rows whose `mins_since_pool_move` is unknown and rejects off-grid horizons and pool grid gaps (#6).
- Keeper `liveFeatures`, `meanTick`, v0 BASELINE rule with `V0_HASH`, and v1 logistic loader hashed over raw file bytes, with tests.
- Model `train.py`: purged walk-forward backtest, switch rule, `docs/BACKTEST.md`, `report.json` and hashed `model_v1.json` export with parity fixture (#8).
- CI for contracts, keeper, web, model and a secret scan.
- `scripts/verify.mjs`: command-line twin of `/verify` (Node 20, no dependencies); pulls events in 4,000-block chunks, recomputes outcome, Brier and the last 10 pool TWAPs, compares with `scoreboard()` and prints MATCH or MISMATCH with a per-prediction table (#26).
- `scripts/facts.mjs`: re-checks hard-coded chain facts and the open RPC, klines and block time items and token decimals; exits 1 on a mismatch (#17).
- README, AGENTS.md task protocol, MIT license, `.gitignore`, `.editorconfig`, `.env.example` files.
- `docs/PROOF.md`, `docs/decisions.md` and `docs/model-card.md` templates with `<placeholders>` and suggested vault params.
- `docs/THREAT.md` (9 threats with mitigation and residual risk), `docs/AI_USAGE.md` and `docs/ROADMAP.md` (every item NOT LIVE YET).
- Web: read-only RPC proxy at `/api/rpc` (6 read methods, max 20 per batch, 403/502 JSON) and landing page with labelled scoreboard, steps, models and contract links.
- Judge docs: `docs/JUDGE.md` 5-minute path, `docs/ARCHITECTURE.md` diagram, event rule, vault gates and trust model; README links, team and credits.
- Web `/agent` rule-based chat console: reads `scoreboard()`, latest prediction, vault params and position, and simulates buy, withdraw and pause from the keeper with plain-English refusals.
- Keeper runtime: config, CEX and pool TWAP fetch, `featuresHash` and `predHash`, commit, resolve and `postRef` loops, evidence logs, pm2 config (#10).
- `AgentVault` Foundry tests for the buy/close round trip, spot price helper, each gate, roles, stop and close (#2).
- Python/TypeScript parity: `model/parity.py` writes the SYNTHETIC `model/fixtures/features.json` (3 timestamps); `keeper/test/parity.test.ts` checks `liveFeatures` and, when `model_v1.json` and `fixtures/parity.json` exist, the v1 hash and p, all within 1e-9 (#18).
- CI model job runs `python parity.py --check` so a stale `model/fixtures/features.json` fails; `.gitignore` ignores `.claude/` agent worktrees (#30).

### Changed

- JUDGE and PROOF explain the vault's daily cap: 6 trades per UTC day reached, so a simulated `buy` reverts `TooManyTrades` until 00:00 UTC (LIVE (TESTNET)).
- HSP paid signals marked LIVE (TESTNET) after the first paid order (1.0004 USDC on Base Sepolia, receipt in `evidence/hsp.md`).
- `evidence/hsp.md` records the `/verify` MATCH for call 124, the call sold in the first paid order.
- README and PROOF status rows: real vault swaps are LIVE (TESTNET) (23 `TradeExecuted`, 11 `PositionClosed` on chain 133), DoraHacks BUIDL submitted, HSP IP allowlisted; reveals, the keeper safety layer and the news gate LIVE (TESTNET) after the VM update (#46).
- README restyled: centered banner, judge line, anchor nav, live links, badges, YouTube demo poster, Judging in two minutes, architecture image, Proof tables with tx links, What's real status table, and real screenshots of `/verify` MATCH, `/agent` refusal and `/signals` in `docs/media/readme/` (#45).
- Web `/login`: split layout with a 3D access-record card that previews the chosen mode, brass primary option, guest first with a "Get a wallet" link when no browser wallet is found, reserved wallet status line, pending state on both options, back link, block/UTC HUD and trust list (#35).
- Web shell: dashboard has no sideways scroll at 390px, a pixel chart with fitted ticks and an abstention lane, counters that never show interim values, a sample-size note instead of "vs 0.0000", a brass "Verify these numbers" action, an All/Calls/Abstentions filter, a loading skeleton, and a sidebar with a block/UTC HUD, brass active rule, scrim drawer with Escape, and route fades that respect reduced motion (#35).
- Web pages: `/verify` gets a mono run log with a brass progress rule, an animated MATCH/MISMATCH stamp, a brass-tinted Recomputed column with check glyphs, a mobile list view and a sticky, right-aligned mono prediction table; `/agent` renders answers as mono key-value blocks with bracketed refusals beside a live vault-limits rail that lights the rule a refusal hits; `/model` draws the Brier skill interval in HTML with a real axis and puts the UP and DOWN reliability plots side by side with one BACKTEST tag per card (#35).
- Web landing: copy renders at once (loader caps at 1.2 s and gates only the 3D), floating pill topbar with one brass "Open the record", record cards read "UP > 10 TICKS" with P(MOVE > K), focus falloff and a brass frame on the front card, caption plus Older/Newer scrub and a keyboard list of records, stacked sticky How-it-works cards, mono limit grid, LIVE scoreboard strip, brass trust strip and a footer ticker; three.js now survives missing WebGL, disposes its context and renders on demand; global brass primary buttons, mono figures, thin scrollbar and `app/error.tsx` (#35).

### Fixed
- Stale testnet status text in docs and web fixed after the 3 Dec audit (#47).
- HSP seller order and buyer payment now match the live MCP schema: chain 133 USDC (eip3009) from `get_chain_config`, x402 `CartMandate` contents, `prepare_payment` protocol.
- `scripts/pay.mjs` keeps piped answers (`(echo yes; echo yes) | node scripts/pay.mjs ...`) instead of dropping lines that arrive before the prompt.

- Agent risk chat re-reads the vault and the wallet chain right before signing and sends nothing if the params changed since the reply, so an old setParams cannot undo a newer tighter value (#44).
- README: add the missing "Hackathon requirements" section (submission and Track 1 rows with honest status labels) and retake the `/agent` screenshot with the tighten-only risk chat (#45).
- Keeper budget: each send reserves gas limit times max fee before broadcast and keeps it when the receipt is missing or the send fails, `close` and `resolve` are exempt from the budget (not from the kill switch), and `MAX_TX_PER_DAY` defaults to 2000, above the scheduled rate (#40).
- `docs/THREAT.md` threat 11 for the HSP buyer, seller and news gate, budget limits in threat 10, and the seller bind and buyer cap variables in `docs/HSP.md` (#40).
- Safety table rows on `/signals` and in the README: the news gate can only make the keeper hold back (a failed gate means no gate, not a stop), and the audit log covers keeper sends, not every action (#43).
- Keeper safety layer: the kill switch and budget are checked right before the send (after the simulation, not before it), a tx counts toward `MAX_TX_PER_DAY` before it is broadcast, a failed broadcast is audited, and `verifyAudit` reports a `null` line instead of throwing (#40).
- HSP buyer also checks the permit2 `spender` against `PAY_TO_ALLOW`, since the unsigned `pay_to` does not bind who can pull the tokens (#41).
- HSP buyer refuses a quote with a missing or unreadable `quote_expires_at`, and reads unix-second strings, instead of signing with no expiry check (#41).
- `model/news.py` waits 5 s instead of failing when Firecrawl sends `Retry-After: nan` (#42).
- `model/news.py` treats scraped news as hostile: titles and descriptions lose HTML, URLs and control chars and are capped at 300 chars (state at 4000), non-http(s) and duplicate urls are dropped, Laya output must be a known regime with numeric probabilities in [0, 1] or the gate becomes an error gate with `risk_event` false, the gate JSON keeps only allowlisted fields, and Firecrawl calls time out at 20 s with one retry that honours 429 `Retry-After` (#42).
- Track 2 integration: the pm2 news app writes the gate where `NEWS_GATE` points (same cwd as the keeper), `model/news.py` writes it atomically and treats an empty `NEWS_OUT` as unset, and `docs/HSP.md` lists the payer wallet and news gate VM steps (#38).
- HSP buyer shows a failed resume check before asking to sign; the pm2 news app uses `model/.venv` python when present and gets only `FIRECRAWL_API_KEY`, `NEWS_EVERY_MIN` and `NEWS_OUT` from `keeper/.env`, not the private keys (#38).
- Signal seller serves only orders it created, checks the payment recipient, and hides upstream errors from clients (#38).
- `model/news.py`: the Firecrawl key is stripped before use and masked in the gate `error` field, so a key with a stray newline can no longer be written into the gate JSON (#36).
- Judge guide title and README link say 6 minutes now that the `/signals` step adds 30 s (#39).
- Keeper news gate: a gate whose `ts` is more than 60 s in the future is ignored as `GATE_STALE`, so a bad clock or a microsecond `ts` cannot hold the keeper in reason-4 abstain forever (#37).
- Dashboard calls table fits 390px, verify climatology tagged BASELINE, landing caption wraps to two lines, verify and agent page titles (#35)
- Landing at 390px: hero pager and caption stay on one line and clear the eyebrow, the pager counts against all entries ("30 of 59"), and the mobile section links fade at the right edge with 44px targets (#35).
- web: /verify runs once on ?auto=1, labels unrevealed models and checks Mean Brier; dashboard shows the base rate beside climatology and stacks stat badges at 390px; /login has a server title (#35).
- TESTNET evidence and judge docs: refusal tx (`OverTradeCap`) and `/verify` MATCH rows with links in `docs/PROOF.md`, hash in `evidence/refusal.txt`, `evidence/verify-match.png`; `docs/JUDGE.md` and README walk chain 133 with real addresses; `scripts/verify.mjs` labels and explorer follow the chain id; SSH key name dropped from the build doc (#24).
- Testnet: `.env.example` files leave the pool empty so chain 133 cannot reuse the mainnet pool, the keeper refuses the mainnet pool on 133 and tags its startup refusal with `network`, README notes `HSK_RPC_UPSTREAM` (#32).
- `scripts/verify.mjs` exits 2 with the usage line on bad or missing flags (including a missing deploy block), prints NOTHING RESOLVED YET instead of MATCH when nothing is resolved, and labels the climatology Brier LIVE (#26).
- Model card results: δ = 1 in 3 of 5 UP folds and 4 of 5 DOWN folds, and all DOWN events and 2 of 24 UP events fall in the first training window, so NO EDGE is not measured (#19).
- Docs say the operator picks v1 with `MODEL=v1` only when `use_v1` is true; the keeper does not read `report.json` (#31).
- Keeper exits at startup with a clear error when `MODEL=v1` and `model_v1.json` `horizon` or `k` differ from `HORIZON` or `K_TICKS`; v0 skips the check (#29).
- Docs: the `buy 50 usdt` refusal demo reverts with `OverTradeCap` (`OverHardLimit` is `setParams` only), and the switch rule is checked per direction with a failing direction exported at δ = 1 and `use_v1` in `model/report.json`, as in `model/train.py` (#31).
- Parity fixture now covers the 360-minute cap after a real pool move, `python parity.py --check` fails when `fixtures/features.json` is stale, and the v1 parity test requires at least one row (#18).
- Keeper sends one tx at a time, writes reveal material as soon as a commit tx is sent, keeps resolving when vault `close` fails, caps the `postRef` time at the block time, range-checks `HORIZON` and `K_TICKS` against the contract and `model_v1.json`, and prints `postRef` and `buy` in a dry run (#10).
- `docs/THREAT.md`, `docs/ROADMAP.md`, `docs/AI_USAGE.md`: match the contract (exit sandwich risk, uncapped params, keeper self-commit, loss cap overshoot), label fact-check numbers, name `verify-public.mjs` (#15).
- Model card task and switch rule match the contract and keeper, `model_v1.json` format spelled out; H and K freeze labelled BACKTEST, TESTNET label added, `setParams` changes allowed after deploy (#16).
- Keeper `liveFeatures` returns null on stale candles, a grid not ending at `now`, grid gaps or non-finite values; `loadModel("v1")` rejects malformed sides (#9).
- Web `/verify` pulls only the 4 prediction events, so owner, predictor and abstain events no longer cause MISMATCH; shows NOTHING RESOLVED YET instead of MATCH when nothing is resolved; neutral deep-check skip note (#12).
- Judge docs: keeper sends no reveals, `/agent` buy refusal and resolve race described as they happen, planned vault values labelled, `BadRef`/`NoPosition`/`StopNotHit` gates and keeper-attested close reasons added, README features come from candles (#14).
