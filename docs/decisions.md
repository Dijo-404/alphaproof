# Decisions

Values frozen at the gates. Once a row has a value, a who and a when, it changes only with a new row that says why.

## Prediction

| Item | Value | Who | When (IST) | Notes |
| --- | --- | --- | --- | --- |
| Horizon H | TBD at G1 | `<Dijo + Gokul>` | `<HH:MM Dec D>` | 900 to 86,400 s. 1800 or 7200 from `data/rates.csv`. If G1 fails: 1800, and say so here |
| K (ticks) | TBD at G1 | `<Dijo + Gokul>` | `<HH:MM Dec D>` | Smallest K with UP and DOWN base rates both 10 to 35% and at least 30 events each. If G1 fails: 10, and say so here |
| Base rates at H, K | `<up_rate>` UP, `<down_rate>` DOWN, n = `<n>` (BACKTEST) | `<Dijo>` | `<HH:MM Dec D>` | From `model/rates.py` |
| Live model | `<v0 (BASELINE) / v1>` | `<Dijo + Gokul>` | `<HH:MM Dec D>` | Decided at G3 by the switch rule in `docs/model-card.md`. v1 hash: `<model_hash.txt>` |

## Vault

Suggested values from the build doc. Hard limits are fixed at deploy. `Params` can change later through `setParams`, within the hard limits; log each change as a new row with the reason.

### Hard limits (immutable, set in the constructor)

| Item | Value | Who | When (IST) | Notes |
| --- | --- | --- | --- | --- |
| `HARD_MAX_TRADE_USDT` | `10e6` (10 USDT) | `<Gokul>` | `<HH:MM Dec D>` | |
| `HARD_MAX_SLIP_BPS` | `100` | `<Gokul>` | `<HH:MM Dec D>` | |
| `HARD_MAX_DEV_TICKS` | `50` | `<Gokul>` | `<HH:MM Dec D>` | |

### Starting `Params`

| Item | Value | Who | When (IST) | Notes |
| --- | --- | --- | --- | --- |
| `tradeUsdt` | `5e6` (5 USDT) | `<Gokul>` | `<HH:MM Dec D>` | |
| `cooldown` | `1800` s | `<Gokul>` | `<HH:MM Dec D>` | |
| `minPBps` | `<from backtest, start 2000>` | `<Dijo + Gokul>` | `<HH:MM Dec D>` | |
| `stopTicks` | `100` | `<Gokul>` | `<HH:MM Dec D>` | |
| `maxSlipBps` | `100` | `<Gokul>` | `<HH:MM Dec D>` | |
| `maxTwapDevTicks` | `30` | `<Gokul>` | `<HH:MM Dec D>` | |
| `maxRefDevBps` | `150` | `<Gokul>` | `<HH:MM Dec D>` | The pool was about 75 bps from the CEX on 2 Dec. Below about 100 may refuse every trade; check `currentSpot1e6()` against the CEX first |
| `refMaxAge` | `600` s | `<Gokul>` | `<HH:MM Dec D>` | |
| `dailyLossCapUsdt` | `3e6` (3 USDT) | `<Gokul>` | `<HH:MM Dec D>` | |
| `maxTradesPerDay` | `6` | `<Gokul>` | `<HH:MM Dec D>` | |
