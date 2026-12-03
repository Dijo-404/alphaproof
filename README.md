<p align="center"><img src="docs/media/readme/banner.png" width="100%" alt="AlphaProof. AI trading agent that commits every call on HSK Chain before the market answers."></p>

<p align="center">
  <b>An AI trading agent on HSKSwap that commits every prediction, and every abstention, on HSK Chain before the outcome. The contract scores each call from the pool's own TWAP, and the agent can only trade through a vault it cannot bypass.</b>
</p>

<p align="center"><b>Judging? Start with <a href="docs/JUDGE.md">docs/JUDGE.md</a>: six minutes from the site to a transaction you send yourself.</b></p>

<p align="center">
  <a href="#judging-in-two-minutes">Judging in two minutes</a> ·
  <a href="#hackathon-requirements">Hackathon requirements</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#proof">Proof</a> ·
  <a href="#whats-real">What's real</a> ·
  <a href="#safety">Safety</a> ·
  <a href="#run-from-source">Run from source</a> ·
  <a href="#repo-map">Repo map</a>
</p>

<p align="center">
  <b>Live on HSK testnet:</b>
  <a href="https://alphaproof.vercel.app">site</a> ·
  <a href="https://alphaproof.vercel.app/verify?auto=1">/verify</a> ·
  <a href="https://alphaproof.vercel.app/agent">/agent</a> ·
  <a href="https://alphaproof.vercel.app/signals">/signals</a> ·
  <a href="https://testnet-explorer.hskchain.net/address/0x1c9605058078c35515c9CB0627C4Ca985b78c2Db">PredictionLog</a> ·
  <a href="https://testnet-explorer.hskchain.net/address/0x49087E949F67ab608B7D07bA604d2848A9dBc2e2">AgentVault</a>
</p>

<p align="center">
  <img alt="HSK testnet, chain 133" src="https://img.shields.io/badge/HSK-testnet%20chain%20133-C9A45C">
  <img alt="Track 1, AI agent trading" src="https://img.shields.io/badge/Track%201-AI%20agent%20trading-1A1F27">
  <img alt="Contracts: Foundry" src="https://img.shields.io/badge/contracts-Foundry-232A34">
  <img alt="Web: Next.js" src="https://img.shields.io/badge/web-Next.js-0D1014">
  <img alt="MIT license" src="https://img.shields.io/badge/license-MIT-E8EBEF">
</p>

<p align="center"><a href="https://youtu.be/YKIvFkbSVww"><img src="docs/media/readme/poster.png" width="820" alt="Watch the AlphaProof demo on YouTube"></a></p>

We claim a verifiable record, not trading results. Built for HSK Chain Seoul, Track 1 (AI Agent Trading).

## Judging in two minutes

No wallet and no keys needed. Everything runs on HSK testnet (chain 133).

1. Open [/verify?auto=1](https://alphaproof.vercel.app/verify?auto=1). Your browser pulls every `PredictionLog` event, recomputes each outcome and Brier score, and compares the totals with `scoreboard()`. It shows MATCH or MISMATCH (LIVE (TESTNET)).
2. Open [/agent](https://alphaproof.vercel.app/agent) and type `buy 50 usdt`. The vault refuses with `OverTradeCap` (SIMULATED from the keeper address against the real vault). The same refusal was also mined: [tx `0x5122...a404`](https://testnet-explorer.hskchain.net/tx/0x512288d1020a3a12b8e358e9ba6ce866b8b6520c701b16999154a853a055a404) (TESTNET). Then type `set cap 20`: the risk chat is tighten-only, so a looser cap is refused.
3. Open the first commit on the explorer: [tx `0x3c50...58ef`](https://testnet-explorer.hskchain.net/tx/0x3c508074548bbc9ae19ceabb48300a70f3db97276336082c531ab8ea133458ef). The `PredictionCommitted` log holds the probability before the outcome (TESTNET).
4. Open [/signals](https://alphaproof.vercel.app/signals) for Track 2: the paid signal flow (LIVE (TESTNET); the seller is not public yet, so the seller tag reads NOT LIVE YET), the current committed call and the news gate count read from chain (LIVE (TESTNET)), and the safety layers table.

The full six-minute path, with a `resolve(id)` you send yourself, is in [docs/JUDGE.md](docs/JUDGE.md).

<table>
<tr>
<td width="33%" valign="top"><a href="https://alphaproof.vercel.app/verify?auto=1"><img src="docs/media/readme/verify.png" alt="/verify showing MATCH"></a><br><b>/verify shows MATCH.</b><br>Screenshot at block 36,541,507 (3 Dec, 03:47 UTC): 92 committed, 86 resolved, deep TWAP check 10 of 10 pass, recomputed totals equal <code>scoreboard()</code>. LIVE (TESTNET).</td>
<td width="33%" valign="top"><a href="https://alphaproof.vercel.app/agent"><img src="docs/media/readme/agent.png" alt="/agent refusing set cap 20 as looser and buy 50 usdt with OverTradeCap"></a><br><b>/agent gets refused.</b><br><code>set cap 20</code> is refused as looser than the 5 tUSDT cap (tighten-only), and <code>buy 50 usdt</code> is refused with <code>OverTradeCap</code>: above the 5 tUSDT trade size and the 10 tUSDT hard cap. SIMULATED; the vault limits beside it are read from chain, LIVE (TESTNET).</td>
<td width="33%" valign="top"><a href="https://alphaproof.vercel.app/signals"><img src="docs/media/readme/signals.png" alt="/signals with the paid signal flow and the news gate"></a><br><b>/signals for Track 2.</b><br>Another agent pays 1 USD over HSP and gets the id of a call already on chain. Payment path, current call and news gate count LIVE (TESTNET). The seller is not public yet.</td>
</tr>
</table>

## Hackathon requirements

From the [HSK Chain Seoul brief](https://dorahacks.io/hackathon/hskchainseoul/detail). Each row says where AlphaProof meets the requirement and how far it is. Nothing here claims more than the links show.

| Requirement | Where AlphaProof meets it | Status |
| --- | --- | --- |
| Original, built during the hackathon (Nov 20 to Dec 3, 2026) | [Git history](https://github.com/Dijo-404/alphaproof/commits/main) and [CHANGELOG.md](CHANGELOG.md) | Done |
| Built on HSK Chain, Track 1 (AI Agent Trading) | `PredictionLog` and `AgentVault` on HSK testnet, chain 133 ([Proof](#proof)) | LIVE (TESTNET) |
| Officially recommended products (bonus): HSP | [`keeper/src/hsp.ts`](keeper/src/hsp.ts), [`keeper/src/sell.ts`](keeper/src/sell.ts), [`scripts/pay.mjs`](scripts/pay.mjs), [docs/HSP.md](docs/HSP.md) | LIVE (TESTNET): first paid order settled on 3 Dec, receipt in [evidence/hsp.md](evidence/hsp.md) |
| Officially recommended products (bonus): Chainlink CCIP, Supra | Not used. Supra feeds were stale on chain 177 at the 2 Dec fact check ([docs/ROADMAP.md](docs/ROADMAP.md)) | Not used |
| Demo video | [youtu.be/YKIvFkbSVww](https://youtu.be/YKIvFkbSVww) | Published |
| Git link | [github.com/Dijo-404/alphaproof](https://github.com/Dijo-404/alphaproof) | Done |
| Deploy on HSK Chain mainnet to claim a prize | Testnet chain 133 runs now. The deploy script takes chain 177 ([`contracts/script/Deploy.s.sol`](contracts/script/Deploy.s.sol)); the burner addresses hold 0 HSK, funding is [#20](https://github.com/Dijo-404/alphaproof/issues/20) | NOT LIVE YET |
| In-person pitch in Seoul, Demo Day, Dec 5, 2026 | _Team to fill in._ | Team to confirm |

Track 1 brief:

| Requirement | Where AlphaProof meets it | Status |
| --- | --- | --- |
| Monitors markets and analyses on-chain data | [`keeper/src/data.ts`](keeper/src/data.ts) reads the HSKSwap pool TWAP through `observe` and HashKey Global 5-minute candles as the CEX reference; [`keeper/src/features.ts`](keeper/src/features.ts) builds the features | LIVE (TESTNET) |
| Identifies signals | v0 gap rule in [`keeper/src/model.ts`](keeper/src/model.ts) runs live; the v1 model shows no edge in the walk-forward backtest ([docs/model-card.md](docs/model-card.md)) | v0 BASELINE, LIVE (TESTNET); v1 BACKTEST, NOT LIVE YET |
| Executes orders autonomously | The keeper simulates `AgentVault.buy` and sends only if the vault would accept; a buy needs a fresh committed UP call. A refusal is mined ([tx `0x5122...a404`](https://testnet-explorer.hskchain.net/tx/0x512288d1020a3a12b8e358e9ba6ce866b8b6520c701b16999154a853a055a404)); accepted buys are mined too: 24 swaps (`TradeExecuted`) and 12 closed positions (`PositionClosed`) on the vault at 19:16 IST 3 Dec (block 36559468), first [tx `0x2394...663d`](https://testnet-explorer.hskchain.net/tx/0x239404e9496becf1fa4e4013ea99d8e51f84dbd68eb94810246f768ab308663d) | LIVE (TESTNET) |
| Arbitrage and spread opportunities | `gap_bps` is the gap between the HashKey Global reference and the pool price ([`keeper/src/features.ts`](keeper/src/features.ts)); the vault refuses a trade when pool and reference are too far apart (`RefDeviation`) | BASELINE |
| Strict risk controls and stop-loss | `AgentVault` rules: trade cap and hard cap, cooldown, min p, `stopTicks` with `triggerStop()` that anyone can call, daily loss cap, trades per day, slippage, TWAP and reference deviation. Keeper safety layer (#40): simulate before send, kill switch, daily tx and gas budgets, audit log. News gate (#36, #37). See [Safety](#safety) | Vault rules, keeper layer and news gate LIVE (TESTNET) |
| Conversational interface with positions and P&L, and size, frequency, risk appetite and target asset controls | [/agent](https://alphaproof.vercel.app/agent) risk chat (#44): `position` and `pnl` read `TradeExecuted` and `PositionClosed` events from chain. Tighten-only changes: size (`set cap`), frequency (`set cooldown`, `set trades`), risk appetite (`set min p`, `set stop`, `set slippage`, `set loss cap`) and `pause`; looser values and `unpause` are refused. Target asset: one tWHSK/tUSDT pool fixed at deploy, not adjustable | Reads LIVE (TESTNET); changes SIMULATED, sent only after the owner signs in the wallet |

## How it works

<p align="center"><img src="docs/media/readme/architecture.png" width="100%" alt="Architecture: HashKey Global candles and the Firecrawl + Laya news gate feed the keeper; the keeper commits to PredictionLog and trades only through AgentVault; both read the HSKSwap pool; /verify recomputes every score; the HSP buyer pays the HSP seller for the latest committed call id"></p>

1. Every 10 minutes the keeper computes features from HashKey Global 5-minute candles and the HSKSwap pool TWAP, then commits a probability and a hash of its model, features and a nonce to `PredictionLog`. If it sees no edge, it records an abstention instead.
2. After the horizon, anyone can call `resolve(id)`. The contract reads the pool's 10-minute TWAP, decides hit or miss, and adds a Brier score to an on-chain sum.
3. Trades go only through `AgentVault`. It checks size, cooldown, daily loss, TWAP deviation, reference-price deviation and slippage on chain, so the agent's own key gets refused when it breaks a rule.
4. `/verify` recomputes every score in the browser from chain events and pool state, and compares the result with `scoreboard()`.

More: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (diagram, event definition, [vault gates](docs/ARCHITECTURE.md#vault-gates), keeper loop, trust model).

### Model switch rule

Live calls use the v0 BASELINE rule unless the walk-forward backtest shows Brier skill over climatology with a 90% block-bootstrap interval above zero in both directions ([docs/model-card.md](docs/model-card.md)). The BACKTEST shows NO EDGE for UP and DOWN, so the keeper runs `MODEL=v0` (BASELINE) and model v1 is NOT LIVE YET.

### Track 2: paid signals

LIVE (TESTNET): the first paid order settled on 3 Dec at 11:53 IST. The buyer paid 1.0004 USDC on Base Sepolia ([payment tx](https://sepolia.basescan.org/tx/0xd2303bb2eff59a9bace86ad833e5f232593a0bd3b097d7500ef7dee74ed10eee)), HSP reported `payment-safe` with `attribution_verified: true`, and the seller returned call 124 ([commit tx](https://testnet-explorer.hskchain.net/tx/0xfa8d3ec8c4cfaba3763e74254a0692c4ce74e13ee3b721fa0eec91056dcf2ff2) on HSK testnet). Receipt: [evidence/hsp.md](evidence/hsp.md).

The seller runs on the keeper VM and binds 127.0.0.1, so it is not public yet: outside buyers cannot place an order, and the seller tag on `/signals` reads NOT LIVE YET until it gets an HTTPS endpoint.

Another agent pays 1 USD through HSP Agentic Payment and gets the id of the call AlphaProof has already committed on chain, then checks that id on `/verify`. The seller (`keeper/src/sell.ts`) only answers once `query_payment` reports `payment-safe` or `payment-finalized` with a verified merchant. The buyer CLI (`scripts/pay.mjs`) asks for a typed yes before it signs and before it submits. A news gate (Firecrawl search, Laya decisions, probabilities UNCALIBRATED) makes the keeper abstain with reason 4 on a risk event, so the skip is on chain. Flow, human steps and env vars: [docs/HSP.md](docs/HSP.md). Page: [/signals](https://alphaproof.vercel.app/signals).

## Proof

All rows run on HSK testnet, chain 133. Times are IST. The full table, with every label explained, is [docs/PROOF.md](docs/PROOF.md).

### Contracts

| What | Link | Label |
| --- | --- | --- |
| `PredictionLog` deployed at `0x1c96...c2Db`, block 36522621, source verified (full match) | [tx](https://testnet-explorer.hskchain.net/tx/0x9f95012eef2bc75420e49063fc143baf13b57faf5808ec7128f088a338978441) · [code](https://testnet-explorer.hskchain.net/address/0x1c9605058078c35515c9CB0627C4Ca985b78c2Db?tab=contract) | TESTNET |
| `AgentVault` deployed at `0x4908...c2e2`, block 36522624, source verified (partial match: flattened, comments stripped) | [tx](https://testnet-explorer.hskchain.net/tx/0xe4b7c2db407d3ad33dcd275c1b925d29fb462ea9dcb4dfb2b95a44edf9511449) · [code](https://testnet-explorer.hskchain.net/address/0x49087E949F67ab608B7D07bA604d2848A9dBc2e2?tab=contract) | TESTNET |
| `AgentVault` funded with 30 mock tUSDT | [fund tx](https://testnet-explorer.hskchain.net/tx/0xed40254b35009bbca85ff621ffa61a7569d01859a3ae418cc3920318cd85ae9d) | TESTNET |

### The record

| Time (IST) | What | Link | Label |
| --- | --- | --- | --- |
| 22:52 Dec 2 | First abstention, reason 3 (features unavailable) | [tx](https://testnet-explorer.hskchain.net/tx/0x76eb1d80538e62aa3b24cbaf4d7927ec50b18f594e9de4b69e05d0fa97609025) | TESTNET |
| 23:53 Dec 2 | First commit, prediction id 0, model v0 (BASELINE), UP, pBps 1010, H 1800, K 10 | [tx](https://testnet-explorer.hskchain.net/tx/0x3c508074548bbc9ae19ceabb48300a70f3db97276336082c531ab8ea133458ef) | TESTNET |
| 00:24 Dec 3 | First `resolve`, prediction id 0, MISS, brier1e8 1020100 | [tx](https://testnet-explorer.hskchain.net/tx/0x5bd20d2c92597f9b94c48a2662fdf0a8ae284e77a8b6933d9af770c04f6cf1b7) | TESTNET |
| 01:08 Dec 3 | Buy refused by the vault: `buy(11, 50000000)` (50 tUSDT) from the keeper key reverted with `OverTradeCap()`, block 36526813 | [tx](https://testnet-explorer.hskchain.net/tx/0x512288d1020a3a12b8e358e9ba6ce866b8b6520c701b16999154a853a055a404) | TESTNET |
| 04:30–04:40 Dec 3 | `/verify` shows MATCH at block 36533152: all 38 resolved scores recompute to the same totals, deep TWAP check 10 of 10 pass | [screenshot](evidence/verify-match.png) · [/verify](https://alphaproof.vercel.app/verify) | TESTNET |
| 04:30–04:40 Dec 3 | `scoreboard()` at block 36533152: 44 commits, 15 abstentions, 38 resolved, 0 void, 0 hits, mean Brier 0.0357 over 38 (small sample, not evidence of skill) | [read contract](https://testnet-explorer.hskchain.net/address/0x1c9605058078c35515c9CB0627C4Ca985b78c2Db?tab=read_contract) | TESTNET |
| 19:16 Dec 3 | `scoreboard()` at block 36559468: 207 commits, 21 abstentions, 201 resolved, 0 void, 0 hits, mean Brier 0.0887 over 201; 201 reveals, every one matched its committed hash (small sample, not evidence of skill) | [read contract](https://testnet-explorer.hskchain.net/address/0x1c9605058078c35515c9CB0627C4Ca985b78c2Db?tab=read_contract) | LIVE (TESTNET) |

### Model

| What | Link | Label |
| --- | --- | --- |
| H 1800 and K 10 frozen at G1 (fallback, see [docs/decisions.md](docs/decisions.md)) | [67f134f](https://github.com/Dijo-404/alphaproof/commit/67f134f6ff779a5b99284856d44e1066da9591de) | BACKTEST |
| Walk-forward backtest: NO EDGE shown for UP and DOWN | [de46d6e](https://github.com/Dijo-404/alphaproof/commit/de46d6e819f90642460d7bc6b9d52e4826aea1a3) | BACKTEST |
| Keeper runs `MODEL=v0`; v1 stays off after NO EDGE | [45a17cb](https://github.com/Dijo-404/alphaproof/commit/45a17cbce8ebdfb77cadc6ed764ba1fac5809a64) | BASELINE |

Check the record from a terminal (Node 20+):

```bash
node scripts/verify.mjs --log 0x1c9605058078c35515c9CB0627C4Ca985b78c2Db --from 36522621 --rpc https://testnet.hsk.xyz
```

## What's real

Running on HSK testnet (chain 133). Mainnet (chain 177) waits on gas funding (#20).

| Component | Status | Detail |
| --- | --- | --- |
| `PredictionLog` on chain 133 | **LIVE (TESTNET)** | [`0x1c9605058078c35515c9CB0627C4Ca985b78c2Db`](https://testnet-explorer.hskchain.net/address/0x1c9605058078c35515c9CB0627C4Ca985b78c2Db) |
| `AgentVault` on chain 133, 30 mock tUSDT | **LIVE (TESTNET)** | [`0x49087E949F67ab608B7D07bA604d2848A9dBc2e2`](https://testnet-explorer.hskchain.net/address/0x49087E949F67ab608B7D07bA604d2848A9dBc2e2) |
| Keeper (v0 BASELINE), commits every 10 min | **LIVE (TESTNET)** | address [`0x5787...A4B9`](https://testnet-explorer.hskchain.net/address/0x5787C8bd6552f84364F2B1b7c826734D5754A4B9) |
| Vault refusal tx (`OverTradeCap`) | **LIVE (TESTNET)** | [tx](https://testnet-explorer.hskchain.net/tx/0x512288d1020a3a12b8e358e9ba6ce866b8b6520c701b16999154a853a055a404) |
| `/verify` MATCH with `scoreboard()` | **LIVE (TESTNET)** | [screenshot](evidence/verify-match.png) |
| Site on Vercel, reading chain 133 | **LIVE (TESTNET)** | [alphaproof.vercel.app](https://alphaproof.vercel.app) |
| `/agent` refusals | **SIMULATED** | `simulateContract` from the keeper address against the real vault; nothing is sent |
| Model v1 | **NOT LIVE YET** | BACKTEST shows no edge |
| Real swaps through the vault, mock tUSDT/tWHSK | **LIVE (TESTNET)** | 24 swaps (`TradeExecuted`), 12 closed positions at 19:16 IST 3 Dec (block 36559468), first [tx](https://testnet-explorer.hskchain.net/tx/0x239404e9496becf1fa4e4013ea99d8e51f84dbd68eb94810246f768ab308663d) |
| HSP paid signals (Track 2) | **LIVE (TESTNET)** | First paid order settled: 1.0004 USDC on Base Sepolia ([tx](https://sepolia.basescan.org/tx/0xd2303bb2eff59a9bace86ad833e5f232593a0bd3b097d7500ef7dee74ed10eee)), receipt returned call 124 committed on HSK testnet. The seller is not public yet (binds 127.0.0.1 on the VM) |
| Reveals | **LIVE (TESTNET)** | the keeper reveals each call after it resolves ([`keeper/src/reveal.ts`](keeper/src/reveal.ts)); 201 reveals for 201 resolved calls at 19:16 IST 3 Dec, every committed hash matched, first [tx](https://testnet-explorer.hskchain.net/tx/0xcbe41609632e1d462fca8fcb665f831da37461bc83675b5992408d7b562c1091) |
| `PredictionLog` and `AgentVault` on chain 177 | **NOT LIVE YET** | burner addresses hold 0 HSK |
| Demo video | **Published** | [youtu.be/YKIvFkbSVww](https://youtu.be/YKIvFkbSVww) |
| DoraHacks BUIDL | **Submitted** | [dorahacks.io/buidl/53066](https://dorahacks.io/buidl/53066) |

Every number we publish carries one of these labels: LIVE, BACKTEST, BASELINE, SIMULATED, NOT LIVE YET, plus TESTNET for chain 133 data. On this deployment the site tags on-chain numbers "LIVE (TESTNET)".

Known limits:

- The testnet pool uses mock tokens and has no outside trading, so its price has barely moved and no call has hit yet.
- A small sample is not evidence of skill. Scores are shown next to climatology.
- Open risks, each with its residual risk: [docs/THREAT.md](docs/THREAT.md).

## Safety

The keeper holds a burner key with capped permissions and cannot withdraw vault funds. Never commit keys or `.env` files. Nothing here is financial advice, and no part of this project makes a performance claim.

Each layer, where it is enforced and its status (also on [/signals](https://alphaproof.vercel.app/signals#safety)):

| Layer | Enforced by | Status |
| --- | --- | --- |
| Vault rules: trade cap, hard cap, cooldown, slippage, TWAP and ref checks | ON-CHAIN vault | LIVE (TESTNET) |
| Only the owner can withdraw or pause | ON-CHAIN vault | LIVE (TESTNET) |
| A trade needs a fresh committed UP prediction | ON-CHAIN vault / PredictionLog | LIVE (TESTNET) |
| Every transaction is simulated before it is sent | KEEPER | LIVE (TESTNET) |
| Kill switch stops all sends | KEEPER | LIVE (TESTNET) |
| Daily transaction and gas budgets | KEEPER | LIVE (TESTNET) |
| Hash-chained audit log of every keeper send | KEEPER | LIVE (TESTNET) |
| Spend cap, recipient allowlist, yes asked before sign and before submit | HSP BUYER | LIVE (TESTNET) |
| Rate limit on orders: 10 a minute per IP, then 429 | SELLER | LIVE (TESTNET); the seller is not public yet, so no outside traffic reaches it |
| Scraped news is sanitized and can only make the keeper hold back | NEWS GATE | LIVE (TESTNET) |

## Run from source

Requires Foundry, Node 20+ and Python 3.11+.

```bash
git clone --recursive https://github.com/Dijo-404/alphaproof && cd alphaproof
cd contracts && forge build && forge test && cd ..
cd model && python -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt && pytest -q && cd ..
cd keeper && npm ci && npm run build && npm test && cd ..
cd web && npm ci && npm run build && npm test
```

### Chain

| Item | Value |
| --- | --- |
| Network | HSK testnet, chain id 133, `https://testnet.hsk.xyz` |
| Explorer | [testnet-explorer.hskchain.net](https://testnet-explorer.hskchain.net) |
| Pool tWHSK/tUSDT 0.3% (our pool, mock tokens) | [`0xf394a032f37c87d3858Ac39Db9fe91F1272837C9`](https://testnet-explorer.hskchain.net/address/0xf394a032f37c87d3858Ac39Db9fe91F1272837C9) |
| SwapRouter02 | [`0xa6914E66690c6794244B5f66a09eAEbf66254237`](https://testnet-explorer.hskchain.net/address/0xa6914E66690c6794244B5f66a09eAEbf66254237) |
| `PredictionLog` | [`0x1c9605058078c35515c9CB0627C4Ca985b78c2Db`](https://testnet-explorer.hskchain.net/address/0x1c9605058078c35515c9CB0627C4Ca985b78c2Db) |
| `AgentVault` | [`0x49087E949F67ab608B7D07bA604d2848A9dBc2e2`](https://testnet-explorer.hskchain.net/address/0x49087E949F67ab608B7D07bA604d2848A9dBc2e2) |
| Keeper | [`0x5787C8bd6552f84364F2B1b7c826734D5754A4B9`](https://testnet-explorer.hskchain.net/address/0x5787C8bd6552f84364F2B1b7c826734D5754A4B9) |
| Deploy block | 36522621 |

All addresses and deploy txs are in [`deployments/testnet.json`](deployments/testnet.json). Mainnet (chain 177, pool [`0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC`](https://hashkey.blockscout.com/address/0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC)) is NOT LIVE YET: the burner addresses hold 0 HSK, and funding is #20.

<details>
<summary>Testnet settings</summary>

- Deploy: `forge script ... --rpc-url hsk_testnet` needs `POOL_ADDRESS`, `ROUTER_ADDRESS`, `WHSK_ADDRESS` and `USDT_ADDRESS`, or it reverts.
- Keeper: `CHAIN_ID=133` and `POOL_ADDRESS` (`HSK_TESTNET_RPC` is optional). It refuses the mainnet pool on 133. Log lines and `evidence/commits.jsonl` rows carry `TESTNET`.
- Keeper short history: `MIN_HISTORY_MIN=40` (TESTNET only, refused on 177) lets the keeper decide on a pool younger than 6 h 35 min. Log lines carry `SHORT_HISTORY` and `commits.jsonl` rows get `shortHistory` and `historyMin`. v0 only.
- Web: `NEXT_PUBLIC_CHAIN_ID=133` and `NEXT_PUBLIC_POOL_ADDRESS`. Leave `HSK_RPC_UPSTREAM` empty or point it at a testnet RPC. Every page shows a TESTNET badge and LIVE tags read "LIVE (TESTNET)".
- Verify from a terminal: `node scripts/verify.mjs --log 0x1c9605058078c35515c9CB0627C4Ca985b78c2Db --from 36522621 --rpc https://testnet.hsk.xyz`.
</details>

## Repo map

| Path | What |
| --- | --- |
| `contracts/` | Foundry project: `PredictionLog`, `AgentVault`, tests, deploy script |
| `abi/` | Contract ABIs used by the keeper and the web app |
| `model/` | Data fetch, base rates, walk-forward backtest, model export, news gate (Python) |
| `keeper/` | The only off-chain actor: commits, resolves, posts reference prices, trades, HSP seller (Node + viem) |
| `web/` | Landing, `/dashboard`, `/verify`, `/agent`, `/model`, `/signals` (Next.js) |
| `deployments/` | Deployed addresses and blocks |
| `evidence/` | Refusal tx, `/verify` screenshot, HSP receipt of the first paid order |
| `scripts/` | Chain fact check, terminal verify, HSP buyer and helper scripts |
| `docs/` | Build doc, architecture, threat model, proof, model card, README images |

| Doc | What |
| --- | --- |
| [docs/JUDGE.md](docs/JUDGE.md) | Judge guide (6 minutes) |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Architecture |
| [docs/PROOF.md](docs/PROOF.md) | Evidence table |
| [docs/THREAT.md](docs/THREAT.md) | Threat model |
| [docs/HSP.md](docs/HSP.md) | HSP paid signals (Track 2) |
| [docs/model-card.md](docs/model-card.md) | Model card |
| [docs/decisions.md](docs/decisions.md) | Frozen parameters |
| [docs/AI_USAGE.md](docs/AI_USAGE.md) | AI usage |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Roadmap (NOT LIVE YET items) |
| [docs/alphaproof.md](docs/alphaproof.md) | Build doc |

## Team

| Name | Role |
| --- | --- |
| Gokul | Contracts, deploy, keeper |
| Dijo | Model, data, backtest |
| Divesh | Web, docs, video, submission |

## Credits

[OpenZeppelin Contracts](https://github.com/OpenZeppelin/openzeppelin-contracts), [Foundry](https://github.com/foundry-rs/foundry), [viem](https://viem.sh), [Next.js](https://nextjs.org), [scikit-learn](https://scikit-learn.org), and HSKSwap, a Uniswap V3 fork on HashKey Chain.

## Contributing

Work is split into GitHub issues that can run in parallel. Read [AGENTS.md](AGENTS.md) before you claim one.

## License

[MIT](LICENSE)
