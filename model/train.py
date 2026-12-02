from __future__ import annotations

import argparse
import json
import math
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from Crypto.Hash import keccak
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from common import FEATURES, GRID, brier

ROOT = Path(__file__).resolve().parent
DELTAS = [0, 0.02, 0.05, 0.08, 0.12, 0.2]
MIN_COVERAGE = 0.15
FIRST = 0.4
FOLDS = 5
BLOCK = 3600 // GRID
NO_EDGE = "NO EDGE shown"


def fit(X: np.ndarray, y: np.ndarray):
    return make_pipeline(StandardScaler(), LogisticRegression(C=0.5)).fit(X, y)


def predict(model, X: np.ndarray) -> np.ndarray:
    return model.predict_proba(X)[:, 1]


def purged_train_idx(ts: np.ndarray, test_start: int, horizon: int) -> np.ndarray:
    idx = np.arange(test_start)
    if test_start >= len(ts):
        return idx
    return idx[ts[:test_start] + horizon < ts[test_start]]


def skill(p: np.ndarray, clim: np.ndarray, y: np.ndarray) -> float:
    ref = brier(clim, y) if len(y) else 0.0
    return 1 - brier(p, y) / ref if ref > 0 else float("nan")


def choose_delta(X: np.ndarray, y: np.ndarray, ts: np.ndarray, horizon: int) -> float:
    cut = int(0.7 * len(y))
    tr = purged_train_idx(ts, cut, horizon)
    if len(np.unique(y[tr])) < 2 or cut >= len(y):
        return 1.0
    base = y[tr].mean()
    p, yt = predict(fit(X[tr], y[tr]), X[cut:]), y[cut:]
    best, best_bss = 1.0, 0.0
    for d in DELTAS:
        m = np.abs(p - base) >= d
        if m.mean() < MIN_COVERAGE:
            continue
        s = skill(p[m], np.full(m.sum(), base), yt[m])
        if s > best_bss:
            best, best_bss = float(d), s
    return best


def block_bootstrap_bss(p, clim, y, covered=None, block: int = BLOCK, n: int = 2000, seed: int = 0, level: float = 0.9):
    m = np.ones(len(y), bool) if covered is None else np.asarray(covered, bool)
    num, den = m * (p - y) ** 2, m * (clim - y) ** 2
    est = 1 - num.sum() / den.sum() if den.sum() > 0 else float("nan")
    starts = np.arange(0, len(y), block)
    rng = np.random.default_rng(seed)
    draws = []
    for _ in range(n):
        pick = np.concatenate([np.arange(s, min(s + block, len(y))) for s in rng.choice(starts, len(starts))])
        d = den[pick].sum()
        draws.append(1 - num[pick].sum() / d if d > 0 else np.nan)
    draws = np.array(draws)
    if np.isnan(est) or np.isnan(draws).all():
        return est, float("nan"), float("nan")
    tail = (1 - level) / 2 * 100
    return float(est), float(np.nanpercentile(draws, tail)), float(np.nanpercentile(draws, 100 - tail))


def walk_forward(df: pd.DataFrame, horizon: int, direction: str) -> dict:
    ts = df.ts.to_numpy(np.int64)
    X = df[FEATURES].to_numpy(float)
    y = df[f"y_{direction}"].to_numpy(int)
    bounds = np.linspace(int(FIRST * len(y)), len(y), FOLDS + 1).astype(int)
    folds, p_all, c_all, y_all, m_all = [], [], [], [], []
    for a, b in zip(bounds[:-1], bounds[1:]):
        tr = purged_train_idx(ts, a, horizon)
        base = float(y[tr].mean())
        delta = choose_delta(X[tr], y[tr], ts[tr], horizon)
        p = predict(fit(X[tr], y[tr]), X[a:b]) if len(np.unique(y[tr])) > 1 else np.full(b - a, base)
        yt, clim = y[a:b], np.full(b - a, base)
        covered = np.abs(p - base) >= delta
        folds.append({
            "train_rows": int(len(tr)),
            "test_rows": int(b - a),
            "test_from_ts": int(ts[a]),
            "base_rate": base,
            "delta": delta,
            "coverage": float(covered.mean()),
            "brier_model": brier(p, yt),
            "brier_clim": brier(clim, yt),
            "brier_half": brier(np.full(b - a, 0.5), yt),
        })
        p_all.append(p), c_all.append(clim), y_all.append(yt), m_all.append(covered)
    cat = np.concatenate
    return {"folds": folds, "p": cat(p_all), "clim": cat(c_all), "y": cat(y_all), "covered": cat(m_all)}


def num(x):
    return None if x is None or not math.isfinite(x) else float(x)


def reliability(p: np.ndarray, y: np.ndarray, bins: int = 10) -> list[dict]:
    edges = np.linspace(0, 1, bins + 1)
    k = np.clip(np.digitize(p, edges) - 1, 0, bins - 1)
    return [
        {"lo": float(edges[i]), "hi": float(edges[i + 1]), "rows": int((k == i).sum()),
         "mean_p": float(p[k == i].mean()), "observed": float(y[k == i].mean())}
        for i in range(bins) if (k == i).any()
    ]


def summarize(wf: dict[str, dict]) -> dict:
    out = {}
    for direction, r in wf.items():
        bss, lo, hi = block_bootstrap_bss(r["p"], r["clim"], r["y"], r["covered"])
        use = bool(bss > 0 and lo > 0)
        out[direction] = {
            "folds": [{k: num(v) if isinstance(v, float) else v for k, v in f.items()} for f in r["folds"]],
            "bss": num(bss),
            "ci90": [num(lo), num(hi)],
            "coverage": float(r["covered"].mean()),
            "covered_rows": int(r["covered"].sum()),
            "test_rows": int(len(r["y"])),
            "reliability": reliability(r["p"], r["y"]),
            "use_v1": use,
            "verdict": "v1" if use else NO_EDGE,
        }
    return out


def params(df: pd.DataFrame, horizon: int, direction: str) -> dict:
    ts, X, y = df.ts.to_numpy(np.int64), df[FEATURES].to_numpy(float), df[f"y_{direction}"].to_numpy(int)
    pipe = fit(X, y)
    scaler, clf = pipe[0], pipe[1]
    return {
        "mean": scaler.mean_.tolist(),
        "scale": scaler.scale_.tolist(),
        "coef": clf.coef_[0].tolist(),
        "intercept": float(clf.intercept_[0]),
        "base_rate": float(y.mean()),
        "delta": choose_delta(X, y, ts, horizon),
    }


def p_from_json(model: dict, direction: str, features: dict) -> float:
    d = model[direction]
    z = d["intercept"] + sum(
        c * (features[f] - m) / s for f, m, s, c in zip(model["features"], d["mean"], d["scale"], d["coef"])
    )
    return 1 / (1 + math.exp(-z))


def export(model: dict, out: Path, sample: pd.DataFrame) -> str:
    raw = json.dumps(model, sort_keys=True, separators=(",", ":")).encode()
    (out / "model_v1.json").write_bytes(raw)
    h = "0x" + keccak.new(data=raw, digest_bits=256).hexdigest()
    (out / "model_hash.txt").write_text(h)
    rows = []
    for _, r in sample.iterrows():
        f = {k: float(r[k]) for k in FEATURES}
        rows.append({"features": f, "p_up": p_from_json(model, "up", f), "p_down": p_from_json(model, "down", f)})
    (out / "fixtures").mkdir(exist_ok=True)
    (out / "fixtures" / "parity.json").write_text(json.dumps({"model_hash": h, "rows": rows}, indent=2) + "\n")
    return h


def fmt(x, nd: int = 4) -> str:
    return "n/a" if x is None else f"{x:.{nd}f}"


def utc(ts: int) -> str:
    return datetime.fromtimestamp(ts, timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


def render(report: dict) -> str:
    lines = [
        "# BACKTEST",
        "",
        f"Every number on this page is a BACKTEST result: purged walk-forward, horizon {report['horizon']} s, "
        f"K = {report['k']} ticks, {report['rows']} labelled rows from {utc(report['from_ts'])} to {utc(report['to_ts'])}. "
        "Climatology (training base rate) and p = 0.5 are BASELINE references scored on the same test rows.",
        "",
        f"Model hash: `{report['model_hash']}`",
        "",
        "Switch rule: v1 is used for a direction only if the pooled Brier skill score (BSS) on covered rows is above 0 "
        "and the lower end of its 90% block-bootstrap interval (1-hour blocks) is above 0. Otherwise the keeper stays on v0 (BASELINE).",
    ]
    for direction, r in report["directions"].items():
        name = direction.upper()
        verdict = f"v1 is used for {name}." if r["use_v1"] else f"**{NO_EDGE}** for {name}. The keeper stays on v0 (BASELINE)."
        lines += [
            "",
            f"## {name}",
            "",
            f"Verdict: {verdict}",
            "",
            f"- Pooled BSS on covered rows (BACKTEST): {fmt(r['bss'])}, 90% interval "
            f"[{fmt(r['ci90'][0])}, {fmt(r['ci90'][1])}] (BACKTEST)",
            f"- Coverage (BACKTEST): {fmt(r['coverage'], 3)} ({r['covered_rows']} of {r['test_rows']} test rows)",
            "",
            "Per fold (BACKTEST):",
            "",
            "| Fold | Train rows | Test rows | δ | Coverage | Brier model | Brier climatology (BASELINE) | Brier p = 0.5 (BASELINE) |",
            "| --- | --- | --- | --- | --- | --- | --- | --- |",
        ]
        for i, f in enumerate(r["folds"], 1):
            lines.append(
                f"| {i} | {f['train_rows']} | {f['test_rows']} | {fmt(f['delta'], 2)} | {fmt(f['coverage'], 3)} | "
                f"{fmt(f['brier_model'])} | {fmt(f['brier_clim'])} | {fmt(f['brier_half'])} |"
            )
        lines += [
            "",
            "Reliability, pooled test rows (BACKTEST):",
            "",
            "| p bin | Rows | Mean p | Observed rate |",
            "| --- | --- | --- | --- |",
        ]
        lines += [
            f"| {b['lo']:.1f}–{b['hi']:.1f} | {b['rows']} | {fmt(b['mean_p'], 3)} | {fmt(b['observed'], 3)} |"
            for b in r["reliability"]
        ]
    return "\n".join(lines) + "\n"


def run(df: pd.DataFrame, horizon: int, k: int, out: Path, docs: Path) -> dict:
    df = df.dropna(subset=["y_up", "y_down"]).sort_values("ts").reset_index(drop=True)
    model = {"features": FEATURES, "horizon": horizon, "k": k}
    model.update({d: params(df, horizon, d) for d in ("up", "down")})
    sample = df.iloc[np.linspace(0, len(df) - 1, 3).astype(int)]
    report = {
        "label": "BACKTEST",
        "horizon": horizon,
        "k": k,
        "rows": int(len(df)),
        "from_ts": int(df.ts.iloc[0]),
        "to_ts": int(df.ts.iloc[-1]),
        "model_hash": export(model, out, sample),
        "directions": summarize({d: walk_forward(df, horizon, d) for d in ("up", "down")}),
    }
    (out / "report.json").write_text(json.dumps(report, indent=2) + "\n")
    docs.mkdir(parents=True, exist_ok=True)
    (docs / "BACKTEST.md").write_text(render(report))
    return report


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--horizon", type=int, default=1800)
    ap.add_argument("--k", type=int, default=10)
    a = ap.parse_args()
    import features

    data = ROOT / "data"
    frame = features.build(pd.read_csv(data / "cex_5m.csv"), pd.read_csv(data / "pool_grid.csv"), a.horizon, a.k)
    rep = run(frame, a.horizon, a.k, ROOT, ROOT.parent / "docs")
    for d, r in rep["directions"].items():
        print(f"{d}: BSS {fmt(r['bss'])} [{fmt(r['ci90'][0])}, {fmt(r['ci90'][1])}] coverage {fmt(r['coverage'], 3)} -> {r['verdict']}")
