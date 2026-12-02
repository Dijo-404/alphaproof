# Proof

Every claim we make about AlphaProof links to evidence here. Add a row when something happens, with the time in IST and a link anyone can open. A row without a link is not evidence.

Labels:

| Label | Meaning |
| --- | --- |
| LIVE | On HSK mainnet (chain 177) now; the link opens the transaction, contract or page |
| BACKTEST | Result on past data: base rates from `model/rates.py`, walk-forward from `docs/BACKTEST.md` |
| BASELINE | Output of the v0 rule, not the ML model |
| SIMULATED | Dry run, simulation or synthetic data; nothing sent on chain |
| NOT LIVE YET | Built or planned, not running on mainnet |
| TESTNET | On HSK testnet (chain 133); used only if gate G2 falls back to testnet |

## Evidence

| Time (IST) | What | Link | Label |
| --- | --- | --- | --- |
| `<HH:MM Dec D>` | `PredictionLog` deployed at `<address>` | `<blockscout address link>` | `<LIVE>` |
| `<HH:MM Dec D>` | `PredictionLog` source verified | `<blockscout code tab link>` | `<LIVE>` |
| `<HH:MM Dec D>` | H and K frozen (see `docs/decisions.md`) | `<commit link>` | `<BACKTEST>` |
| `<HH:MM Dec D>` | Keeper dry run, `DRY_RUN=1` | `<log or commit link>` | `<SIMULATED>` |
| `<HH:MM Dec D>` | First commit, prediction id `<id>`, model v0 | `<tx link>` | `<LIVE>` |
| `<HH:MM Dec D>` | First abstention, reason `<1 / 2 / 3>` | `<tx link>` | `<LIVE>` |
| `<HH:MM Dec D>` | First `resolve`, prediction id `<id>`, `<HIT / MISS / VOID>` | `<tx link>` | `<LIVE>` |
| `<HH:MM Dec D>` | Walk-forward backtest: `<EDGE / NO EDGE shown>`, model hash `<hash>` | `<BACKTEST.md commit link>` | `<BACKTEST>` |
| `<HH:MM Dec D>` | `AgentVault` deployed at `<address>`, funded with `<n>` USDT | `<blockscout address link>` | `<LIVE / NOT LIVE YET>` |
| `<HH:MM Dec D>` | `AgentVault` source verified | `<blockscout code tab link>` | `<LIVE / NOT LIVE YET>` |
| `<HH:MM Dec D>` | Buy refused by the vault, error `<custom error>` | `<reverted tx link>` | `<LIVE>` |
| `<HH:MM Dec D>` | Real swap through the vault, `<n>` USDT in | `<tx link>` | `<LIVE / NOT LIVE YET>` |
| `<HH:MM Dec D>` | Keeper switched to `MODEL=<v0 / v1>` | `<commit or log link>` | `<LIVE>` |
| `<HH:MM Dec D>` | `/verify` shows MATCH with `scoreboard()` | `<page link or screenshot>` | `<LIVE>` |
| `<HH:MM Dec D>` | Count update: `<n>` commits, `<n>` abstentions, `<n>` resolved | `<page link>` | `<LIVE>` |
