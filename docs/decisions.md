# Decisions

Values frozen at the gates. Once a row has a value, a who and a when, it changes only with a new row that says why.

## Prediction

| Item | Value | Who | When (IST) | Notes |
| --- | --- | --- | --- | --- |
| Horizon H | 1800 s | Dijo | 22:31 Dec 2 | G1 failed: no H, K in `data/rates.csv` has UP and DOWN base rates both 10 to 35% with at least 30 events each, so `pick()` fell back to 1800. Closest miss: H 7200, K 5 at 9.4% UP and 8.7% DOWN (BACKTEST) |
| K (ticks) | 10 | Dijo | 22:31 Dec 2 | G1 failed, fallback 10 from `pick()`. Pool data 2026-11-29 16:59 to 2026-12-02 16:59 UTC, 865 grid points, 50 distinct TWAP ticks |
| Base rates at H, K | 0.0279 UP, 0.0151 DOWN, n = 859 (BACKTEST) | Dijo | 22:31 Dec 2 | From `model/rates.py`: 24 UP and 13 DOWN events. Below the 10% floor, so most windows have no event |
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
