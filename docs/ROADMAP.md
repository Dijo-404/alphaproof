# Roadmap

Everything on this page is NOT LIVE YET. None of it is part of the current record. What is live is in the README status table and `docs/PROOF.md`.

| Item | What it adds | What it needs first | Status |
| --- | --- | --- | --- |
| Model v1 live | Keeper commits with the v1 logistic model instead of the v0 BASELINE rule | Both directions pass the switch rule in `docs/model-card.md` on the walk-forward backtest (`use_v1` true in `model/report.json`); keeper parity tests pass; switch time noted in `docs/PROOF.md` | NOT LIVE YET |
| 2 h horizon | A second prediction horizon of 7200 s next to the frozen one | Base rates for 2 h in a sane range; horizon and `K` frozen in `docs/decisions.md` (the contract already accepts 900 s to 86400 s) | NOT LIVE YET |
| Supra pull-proof gate | A second, signed reference price for the vault instead of a keeper-attested one only | Supra feeds updating on chain 177 again (stale at the 2 Dec fact check, UNVERIFIED now); a new vault version, since the deployed one is immutable | NOT LIVE YET |
| WETH/USDT pool | Predictions and gated trades on a second HSKSwap pool | Pool address, liquidity and `observe` history confirmed by `scripts/facts.mjs`; new `PredictionLog` and `AgentVault` deploys for that pool | NOT LIVE YET |
| LLM chat | Free-text questions on `/agent` | Answers read only from chain state and docs; no transaction sent from chat; listed in `docs/AI_USAGE.md` | NOT LIVE YET |
| Reliability chart | Predicted probability against observed hit rate, per bin | Enough resolved predictions per bin to be worth showing | NOT LIVE YET |
| Bootstrap interval chart | The block-bootstrap interval of Brier skill, drawn | The backtest output in a machine-readable form | NOT LIVE YET |
| Public verify CLI | `scripts/verify-public.mjs`: recompute every score from events and pool state without the website | The same logic as `/verify`, run against any RPC | NOT LIVE YET |
