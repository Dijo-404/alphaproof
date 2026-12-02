# AlphaProof

An AI trading agent on HSKSwap that commits every prediction, and every abstention, on HSK Chain before the outcome. The contract scores each call from the pool's own TWAP, and the agent can only trade through a vault it cannot bypass.

We claim a verifiable record, not alpha.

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

## How it works

1. Every 10 minutes the keeper computes features from the HashKey Global order book and the HSKSwap pool, then commits a probability and a hash of its model, features and a nonce to `PredictionLog`. If it sees no edge, it records an abstention instead.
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
| Explorer | `https://hashkey.blockscout.com` |
| Pool WHSK/USDT 0.3% | `0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC` |
| SwapRouter02 | `0x2c16f75b95Cf1390c328aB70e2CEE7f4b80bD8F3` |

## Contributing

Work is split into GitHub issues that can run in parallel. Read [AGENTS.md](AGENTS.md) before you claim one.

## Safety

The keeper holds a burner key with capped permissions and cannot withdraw vault funds. Never commit keys or `.env` files. Nothing here is financial advice, and no part of this project claims profit.

## License

[MIT](LICENSE)
