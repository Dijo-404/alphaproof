# AlphaProof

An AI trading agent on HSKSwap that commits every prediction, and every abstention, on HSK Chain before the outcome. The contract scores each call from the pool's own TWAP, and the agent can only trade through a vault it cannot bypass.

We claim a verifiable record, not trading results.

Built for HSK Chain Seoul, Track 1 (AI Agent Trading).

## Status

Running on HSK testnet (chain 133). Mainnet (chain 177) waits on gas funding (#20).

| Component | State |
| --- | --- |
| `PredictionLog` on chain 133 | TESTNET, [`0x1c9605058078c35515c9CB0627C4Ca985b78c2Db`](https://testnet-explorer.hskchain.net/address/0x1c9605058078c35515c9CB0627C4Ca985b78c2Db) |
| `AgentVault` on chain 133, 30 mock tUSDT | TESTNET, [`0x49087E949F67ab608B7D07bA604d2848A9dBc2e2`](https://testnet-explorer.hskchain.net/address/0x49087E949F67ab608B7D07bA604d2848A9dBc2e2) |
| Keeper (v0 BASELINE), commits every 10 min | TESTNET |
| Vault refusal tx (`OverTradeCap`) | TESTNET, [tx](https://testnet-explorer.hskchain.net/tx/0x512288d1020a3a12b8e358e9ba6ce866b8b6520c701b16999154a853a055a404) |
| `/verify` MATCH with `scoreboard()` | TESTNET, [screenshot](evidence/verify-match.png) |
| `/agent` refusals | SIMULATED |
| Model v1 | NOT LIVE YET (BACKTEST shows no edge) |
| Real swap through the vault | NOT LIVE YET |
| `PredictionLog` and `AgentVault` on chain 177 | NOT LIVE YET |

Every number we publish carries one of these labels: LIVE, BACKTEST, BASELINE, SIMULATED, NOT LIVE YET, plus TESTNET for chain 133 data. On this deployment the site tags on-chain numbers "LIVE (TESTNET)".

## Links

| What | Where |
| --- | --- |
| Judge guide (6 minutes) | [docs/JUDGE.md](docs/JUDGE.md) |
| Architecture | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Evidence table | [docs/PROOF.md](docs/PROOF.md) |
| Threat model | [docs/THREAT.md](docs/THREAT.md) |
| Model card | [docs/model-card.md](docs/model-card.md) |
| Frozen parameters | [docs/decisions.md](docs/decisions.md) |
| AI usage | [docs/AI_USAGE.md](docs/AI_USAGE.md) |
| Roadmap (NOT LIVE YET items) | [docs/ROADMAP.md](docs/ROADMAP.md) |
| Build doc | [docs/alphaproof.md](docs/alphaproof.md) |
| Site (TESTNET) | [alphaproof.vercel.app](https://alphaproof.vercel.app) |
| `/verify` | [alphaproof.vercel.app/verify](https://alphaproof.vercel.app/verify) |
| `/agent` | [alphaproof.vercel.app/agent](https://alphaproof.vercel.app/agent) |
| `PredictionLog` (TESTNET) | [testnet-explorer.hskchain.net/address/0x1c96...](https://testnet-explorer.hskchain.net/address/0x1c9605058078c35515c9CB0627C4Ca985b78c2Db) |
| `AgentVault` (TESTNET) | [testnet-explorer.hskchain.net/address/0x4908...](https://testnet-explorer.hskchain.net/address/0x49087E949F67ab608B7D07bA604d2848A9dBc2e2) |
| Demo video | NOT LIVE YET |
| DoraHacks BUIDL | NOT LIVE YET |

## How it works

1. Every 10 minutes the keeper computes features from HashKey Global 5-minute candles and the HSKSwap pool TWAP, then commits a probability and a hash of its model, features and a nonce to `PredictionLog`. If it sees no edge, it records an abstention instead.
2. After the horizon, anyone can call `resolve(id)`. The contract reads the pool's 10-minute TWAP, decides hit or miss, and adds a Brier score to an on-chain sum.
3. Trades go only through `AgentVault`. It checks size, cooldown, daily loss, TWAP deviation, reference-price deviation and slippage on chain, so the agent's own key gets refused when it breaks a rule.
4. `/verify` recomputes every score in the browser from chain events and pool state, and compares the result with `scoreboard()`.

## Track 2: paid signals

NOT LIVE YET: no HSP payment has gone through.

Another agent pays 1 USD through HSP Agentic Payment and gets the id of the call AlphaProof has already committed on chain, then checks that id on `/verify`. The seller (`keeper/src/sell.ts`) only answers once `query_payment` reports `payment-safe` or `payment-finalized` with a verified merchant. The buyer CLI (`scripts/pay.mjs`) asks for a typed yes before it signs and before it submits. A news gate (Firecrawl search, Laya decisions, probabilities UNCALIBRATED) makes the keeper abstain with reason 4 on a risk event, so the skip is on chain. Flow, human steps and env vars: [docs/HSP.md](docs/HSP.md). Page: `/signals`.

## Repo map

| Path | What |
| --- | --- |
| `contracts/` | Foundry project: `PredictionLog`, `AgentVault`, tests, deploy script |
| `abi/` | Contract ABIs used by the keeper and the web app |
| `model/` | Data fetch, base rates, walk-forward backtest, model export (Python) |
| `keeper/` | The only off-chain actor: commits, resolves, posts reference prices, trades (Node + viem) |
| `web/` | Landing, `/verify`, `/agent` (Next.js) |
| `deployments/` | Deployed addresses and blocks |
| `evidence/` | Commit reveal material, refusal tx, keeper logs |
| `scripts/` | Chain fact check and helper scripts |
| `docs/` | Build doc, architecture, threat model, proof, model card |

## Quick start

Requires Foundry, Node 20+ and Python 3.11+.

```bash
git clone --recursive https://github.com/Dijo-404/alphaproof && cd alphaproof
cd contracts && forge build && forge test && cd ..
cd model && python -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt && pytest -q && cd ..
cd keeper && npm ci && npm run build && npm test && cd ..
cd web && npm ci && npm run build && npm test
```

## Chain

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

### Testnet settings

- Deploy: `forge script ... --rpc-url hsk_testnet` needs `POOL_ADDRESS`, `ROUTER_ADDRESS`, `WHSK_ADDRESS` and `USDT_ADDRESS`, or it reverts.
- Keeper: `CHAIN_ID=133` and `POOL_ADDRESS` (`HSK_TESTNET_RPC` is optional). It refuses the mainnet pool on 133. Log lines and `evidence/commits.jsonl` rows carry `TESTNET`.
- Keeper short history: `MIN_HISTORY_MIN=40` (TESTNET only, refused on 177) lets the keeper decide on a pool younger than 6 h 35 min. Log lines carry `SHORT_HISTORY` and `commits.jsonl` rows get `shortHistory` and `historyMin`. v0 only.
- Web: `NEXT_PUBLIC_CHAIN_ID=133` and `NEXT_PUBLIC_POOL_ADDRESS`. Leave `HSK_RPC_UPSTREAM` empty or point it at a testnet RPC. Every page shows a TESTNET badge and LIVE tags read "LIVE (TESTNET)".
- Verify from a terminal: `node scripts/verify.mjs --log 0x1c9605058078c35515c9CB0627C4Ca985b78c2Db --from 36522621 --rpc https://testnet.hsk.xyz`.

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

## Safety

The keeper holds a burner key with capped permissions and cannot withdraw vault funds. Never commit keys or `.env` files. Nothing here is financial advice, and no part of this project makes a performance claim.

Each layer, where it is enforced and its status (also on [/signals](https://alphaproof.vercel.app/signals#safety)):

| Layer | Enforced by | Status |
| --- | --- | --- |
| Vault rules: trade cap, hard cap, cooldown, slippage, TWAP and ref checks | ON-CHAIN vault | LIVE (TESTNET) |
| Only the owner can withdraw or pause | ON-CHAIN vault | LIVE (TESTNET) |
| A trade needs a fresh committed UP prediction | ON-CHAIN vault / PredictionLog | LIVE (TESTNET) |
| Every transaction is simulated before it is sent | KEEPER | NOT LIVE YET |
| Kill switch stops all sends | KEEPER | NOT LIVE YET |
| Daily transaction and gas budgets | KEEPER | NOT LIVE YET |
| Hash-chained audit log of every keeper send | KEEPER | NOT LIVE YET |
| Spend cap, recipient allowlist, typed yes twice | HSP BUYER | NOT LIVE YET |
| Rate limit on orders | SELLER | NOT LIVE YET |
| Scraped news is sanitized and can only make the keeper hold back | NEWS GATE | NOT LIVE YET |

## License

[MIT](LICENSE)
