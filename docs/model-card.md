# Model card

## Task

Every 10 minutes, predict for each direction whether the pool's 10-minute TWAP tick at t + H is more than K ticks above (UP) or below (DOWN) the 10-minute TWAP tick at t, or abstain. Only the end point counts: a move past K that comes back before t + H is a MISS. The keeper commits the probability on chain before the outcome, and `PredictionLog` scores it from the pool's own TWAP.

| Item | Value |
| --- | --- |
| Pool | HSKSwap WHSK/USDT 0.3%, `0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC`, chain 177 |
| Horizon H | `<seconds>` (from `docs/decisions.md`) |
| K | `<ticks>` (from `docs/decisions.md`) |
| Directions | UP and DOWN, one model each |

## v0 (BASELINE)

The default live model. A fixed rule with no training.

- If |`gap_bps`| < 10: abstain both directions with reason 1.
- Else commit UP with `p = clamp(0.05 + 0.4 * max(gap_bps, 0) / 100, 0.02, 0.6)` and DOWN with `p = clamp(0.05 + 0.4 * max(-gap_bps, 0) / 100, 0.02, 0.6)`.

| Item | Value |
| --- | --- |
| Spec string (exact, from `keeper/src/model.ts`) | `<v0 spec string>` |
| `V0_HASH` (keccak256 of the spec string) | `<0x...>` |

## v1 (BACKTEST until the switch rule passes)

One L2 logistic regression per direction, trained by `model/train.py`.

| Item | Value |
| --- | --- |
| File | `model/model_v1.json` (canonical JSON: `json.dumps(sort_keys=True, separators=(",", ":"))`, no trailing newline; top-level keys `down`, `features`, `horizon`, `k`, `up`) |
| Hash (keccak256 of the exact file bytes) | `<model_hash.txt>` |
| Stored per direction | `mean`, `scale`, `coef`, `intercept`, `base_rate`, `delta` |
| Probability | `p = 1 / (1 + exp(-(intercept + sum(coef * (x - mean) / scale))))` |
| Abstain | reason 2 when `abs(p - base_rate) < delta` |
| Keeper parity | `model/fixtures/parity.json`, within 1e-9 |

## Features

All features at time t use only data available at t.

| Feature | Definition at time t (past data only) |
| --- | --- |
| `gap_bps` | (CEX close of the last closed 5 m candle - pool 10-min TWAP price) / pool price * 10^4 |
| `ret_5m`, `ret_30m` | log(CEX close now / CEX close 5 or 30 min earlier) |
| `vol_30m` | sample std of the last six 5 m CEX log returns |
| `pool_chg_30m` | TWAP tick now - TWAP tick 30 min earlier |
| `mins_since_pool_move` | minutes since the 10-min TWAP tick last changed on the 5-min grid, capped at 360 |
| `hour_sin`, `hour_cos` | hour of day (UTC) on the unit circle |

## Data

| Item | Value |
| --- | --- |
| CEX | HashKey Global HSKUSDT 5 m klines |
| Pool | `observe()` cumulative ticks on a 5-min grid, 10-min TWAP per point |
| Window (UTC) | `<YYYY-MM-DD HH:MM>` to `<YYYY-MM-DD HH:MM>` |
| CEX candles | `<n>` |
| Pool grid points | `<n>` (`<n>` distinct TWAP ticks) |
| Labelled rows | `<n>` |

## Label

Identical to the contract. base = TWAP tick at t, end = TWAP tick at t + H.

- UP hit: end - base > K
- DOWN hit: base - end > K

Both are strict. The TWAP tick rounds toward negative infinity, as in `Twap.meanTick`.

## Model

- L2 logistic regression, C = 0.5, on standardized features (mean and scale from the training rows).
- One model for UP, one for DOWN.

## Evaluation

- Walk-forward: the first 40% of samples is the first training window, then 5 expanding folds.
- Purging: a training row is kept only if its label window ends before the test fold starts.
- Abstain band δ: chosen on an inner 70/30 split of the training rows only, from {0, 0.02, 0.05, 0.08, 0.12, 0.2}, with the best Brier skill on covered rows and at least 15% coverage. If none beats climatology, δ = 1 (always abstain).
- Reported: per-fold Brier for the model, climatology and p = 0.5; pooled Brier skill score (BSS = 1 - Brier_model / Brier_climatology) with a 90% block-bootstrap interval (1-hour blocks); coverage; a reliability table.

## Switch rule

The rule is checked per direction: a direction passes only if its pooled BSS on covered rows is above 0 and the lower end of its 90% block-bootstrap interval is above 0. `model/train.py` exports a failing direction in `model_v1.json` with δ = 1, so it always abstains, and writes `use_v1` per direction and overall in `model/report.json`. The overall `use_v1` is true only when both directions pass. The keeper runs one model for both directions. The operator sets `MODEL=v1` only when the overall `use_v1` is true; the keeper does not read `report.json` itself. Otherwise it stays on v0 (BASELINE) and `docs/BACKTEST.md` says "NO EDGE shown" for each failing direction. No result is called significant.

## Results

All numbers here are BACKTEST results from `model/report.json`, written by `python train.py --horizon 1800 --k 10`. The full tables are in `docs/BACKTEST.md`.

| Item | Value |
| --- | --- |
| Horizon H, K | 1800 s, 10 ticks (G1 fallback, see `docs/decisions.md`) |
| Data window (UTC) | pool 2026-11-29 16:59 to 2026-12-02 16:59; labelled rows 2026-11-29 22:59 to 2026-12-02 16:29 |
| CEX candles | 876 |
| Pool grid points | 865 (50 distinct TWAP ticks) |
| Labelled rows | 787; 473 in the 5 test folds |
| Base rates at H, K (BACKTEST) | 0.0279 UP, 0.0151 DOWN, n = 859 (`model/rates.py`) |
| UP pooled BSS on covered rows (BACKTEST) | -13.5778, 90% interval [-19.8127, -7.2985], coverage 0.032 (15 of 473) |
| DOWN pooled BSS on covered rows (BACKTEST) | -10.2229, 90% interval [-14.9430, -5.3298], coverage 0.066 (31 of 473) |
| `model_v1.json` hash | `0x65a49ea59def677789feb26ff896e5490d2449359db5f45b29b512d2b21e987f` |
| Switch rule | **NO EDGE shown** for UP and for DOWN. Both directions are exported with δ = 1 (always abstain). The keeper stays on v0 (BASELINE) |

The events are rare: at H 1800 and K 10 only about 3% of windows end UP and 1.5% end DOWN, so climatology is hard to beat and a few confident wrong calls dominate the Brier score. δ = 1 in 3 of 5 folds for UP and 4 of 5 for DOWN: either no δ beat climatology on the inner split, or the inner training rows had only one class.

The events are also bunched in time (BACKTEST). Of the 787 labelled rows, the 24 UP events fall 2 in the first training window and 22 in test fold 1; folds 2 to 5 have none. All 13 DOWN events fall in the first training window, so every DOWN test fold has none. The DOWN BSS is therefore scored only on rows with no event, and the UP BSS mostly on fold 1. This window cannot test for an edge: NO EDGE shown here means not measured, not shown to be absent.

## Limitations

- About 3 days of data: the pool's `observe` history reverts `OLD` past that.
- A thin pool (about 2 swaps per 3 hours) where one trader can move the outcome.
- Hour-of-day features fitted on only 3 days are likely overfit. Drop them if fold results swing.
