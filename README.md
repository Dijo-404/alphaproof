# AlphaProof

An AI trading agent on HSKSwap that commits every prediction, and every abstention, on HSK Chain before the outcome. The contract scores each call from the pool's own TWAP, and the agent can only trade through a vault it cannot bypass.

We claim a verifiable record, not trading results.

Built for HSK Chain Seoul, Track 1 (AI Agent Trading).

## Status

| Component | State |
| --- | --- |
| `PredictionLog` on chain 177 | NOT LIVE YET |
| `AgentVault` on chain 177 | NOT LIVE YET |
| Keeper (v0 BASELINE) | NOT LIVE YET |
| Model v1 | NOT LIVE YET |
| `/verify` and `/agent` | NOT LIVE YET |

Every number we publish carries one of these labels: LIVE, BACKTEST, BASELINE, SIMULATED, NOT LIVE YET.

## Links

Anything in `<angle brackets>` is not deployed yet.

| What | Where |
| --- | --- |
| Judge guide (5 minutes) | [docs/JUDGE.md](docs/JUDGE.md) |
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
| `PredictionLog` on Blockscout | `https://hashkey.blockscout.com/address/<log-address>` |
| `AgentVault` on Blockscout | `https://hashkey.blockscout.com/address/<vault-address>` |
| Demo video | `<video-url>` |
| DoraHacks BUIDL | `<buidl-url>` |

## How it works

1. Every 10 minutes the keeper computes features from HashKey Global 5-minute candles and the HSKSwap pool TWAP, then commits a probability and a hash of its model, features and a nonce to `PredictionLog`. If it sees no edge, it records an abstention instead.
2. After the horizon, anyone can call `resolve(id)`. The contract reads the pool's 10-minute TWAP, decides hit or miss, and adds a Brier score to an on-chain sum.
3. Trades go only through `AgentVault`. It checks size, cooldown, daily loss, TWAP deviation, reference-price deviation and slippage on chain, so the agent's own key gets refused when it breaks a rule.
4. `/verify` recomputes every score in the browser from chain events and pool state, and compares the result with `scoreboard()`.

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
| Network | HashKey Chain mainnet, chain id 177, `https://mainnet.hsk.xyz` |
| Explorer | [hashkey.blockscout.com](https://hashkey.blockscout.com) |
| Pool WHSK/USDT 0.3% | [`0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC`](https://hashkey.blockscout.com/address/0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC) |
| SwapRouter02 | [`0x2c16f75b95Cf1390c328aB70e2CEE7f4b80bD8F3`](https://hashkey.blockscout.com/address/0x2c16f75b95Cf1390c328aB70e2CEE7f4b80bD8F3) |
| `PredictionLog` | `<log-address>` |
| `AgentVault` | `<vault-address>` |
| Deploy block | `<deploy-block>` |

## Testnet

We rehearse on HSK testnet (chain 133, `https://testnet.hsk.xyz`, explorer [testnet-explorer.hskchain.net](https://testnet-explorer.hskchain.net)) with our own pool. Testnet addresses are in `deployments/testnet.json`. Nothing changes on mainnet while these are unset.

- Deploy: `forge script ... --rpc-url hsk_testnet` needs `POOL_ADDRESS`, `ROUTER_ADDRESS`, `WHSK_ADDRESS` and `USDT_ADDRESS`, or it reverts.
- Keeper: `CHAIN_ID=133` and `POOL_ADDRESS` (`HSK_TESTNET_RPC` is optional). It refuses the mainnet pool on 133. Log lines and `evidence/commits.jsonl` rows carry `TESTNET`.
- Keeper short history: `MIN_HISTORY_MIN=40` (TESTNET only, refused on 177) lets the keeper decide on a pool younger than 6 h 35 min. Log lines carry `SHORT_HISTORY` and `commits.jsonl` rows get `shortHistory` and `historyMin`. v0 only.
- Web: `NEXT_PUBLIC_CHAIN_ID=133` and `NEXT_PUBLIC_POOL_ADDRESS`. Leave `HSK_RPC_UPSTREAM` empty or point it at a testnet RPC. Every page shows a TESTNET badge and LIVE tags read "LIVE (TESTNET)".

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

## License

[MIT](LICENSE)
