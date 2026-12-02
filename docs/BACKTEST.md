# BACKTEST

Every number on this page is a BACKTEST result: purged walk-forward, horizon 1800 s, K = 10 ticks, 787 labelled rows from 2026-11-29 22:59 UTC to 2026-12-02 16:29 UTC. Climatology (training base rate) and p = 0.5 are BASELINE references scored on the same test rows.

Model hash: `0x65a49ea59def677789feb26ff896e5490d2449359db5f45b29b512d2b21e987f`

Switch rule: a direction passes only if the pooled Brier skill score (BSS) on covered rows is above 0 and the lower end of its 90% block-bootstrap interval (1-hour blocks) is above 0. The keeper uses v1 only if both directions pass; otherwise it stays on v0 (BASELINE). In `model_v1.json` a direction that fails has δ = 1, so it always abstains.

Overall verdict: **NO EDGE shown** in at least one direction. The keeper stays on v0 (BASELINE).

## UP

Verdict: **NO EDGE shown** for UP.

- Pooled BSS on covered rows (BACKTEST): -13.5778, 90% interval [-19.8127, -7.2985] (BACKTEST)
- Coverage (BACKTEST): 0.032 (15 of 473 test rows)

Per fold (BACKTEST):

| Fold | Train rows | Test rows | δ | Coverage | Brier model | Brier climatology (BASELINE) | Brier p = 0.5 (BASELINE) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 308 | 94 | 1.00 | 0.000 | 0.2338 | 0.2310 | 0.2500 |
| 2 | 402 | 95 | 1.00 | 0.000 | 0.0000 | 0.0036 | 0.2500 |
| 3 | 497 | 94 | 0.12 | 0.000 | 0.0001 | 0.0023 | 0.2500 |
| 4 | 591 | 95 | 0.05 | 0.158 | 0.0053 | 0.0016 | 0.2500 |
| 5 | 686 | 95 | 1.00 | 0.000 | 0.0000 | 0.0012 | 0.2500 |

Reliability, pooled test rows (BACKTEST):

| p bin | Rows | Mean p | Observed rate |
| --- | --- | --- | --- |
| 0.0–0.1 | 461 | 0.009 | 0.048 |
| 0.1–0.2 | 9 | 0.134 | 0.000 |
| 0.2–0.3 | 3 | 0.232 | 0.000 |

## DOWN

Verdict: **NO EDGE shown** for DOWN.

- Pooled BSS on covered rows (BACKTEST): -10.2229, 90% interval [-14.9430, -5.3298] (BACKTEST)
- Coverage (BACKTEST): 0.066 (31 of 473 test rows)

Per fold (BACKTEST):

| Fold | Train rows | Test rows | δ | Coverage | Brier model | Brier climatology (BASELINE) | Brier p = 0.5 (BASELINE) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 308 | 94 | 1.00 | 0.000 | 0.1641 | 0.0018 | 0.2500 |
| 2 | 402 | 95 | 1.00 | 0.000 | 0.0000 | 0.0010 | 0.2500 |
| 3 | 497 | 94 | 1.00 | 0.000 | 0.0014 | 0.0007 | 0.2500 |
| 4 | 591 | 95 | 0.02 | 0.326 | 0.0020 | 0.0005 | 0.2500 |
| 5 | 686 | 95 | 1.00 | 0.000 | 0.0035 | 0.0004 | 0.2500 |

Reliability, pooled test rows (BACKTEST):

| p bin | Rows | Mean p | Observed rate |
| --- | --- | --- | --- |
| 0.0–0.1 | 411 | 0.018 | 0.000 |
| 0.1–0.2 | 24 | 0.134 | 0.000 |
| 0.2–0.3 | 12 | 0.245 | 0.000 |
| 0.3–0.4 | 4 | 0.349 | 0.000 |
| 0.4–0.5 | 3 | 0.450 | 0.000 |
| 0.5–0.6 | 4 | 0.559 | 0.000 |
| 0.7–0.8 | 4 | 0.732 | 0.000 |
| 0.8–0.9 | 2 | 0.827 | 0.000 |
| 0.9–1.0 | 9 | 0.982 | 0.000 |
