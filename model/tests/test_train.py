import json
import sys
from pathlib import Path

import numpy as np
from Crypto.Hash import keccak

sys.path.insert(0, str(Path(__file__).resolve().parent))
import synth
import train
from common import FEATURES

H = 1800


def test_purging_leaves_no_label_window_past_test_start():
    ts = synth.make().ts.to_numpy()
    n = len(ts)
    for start in np.linspace(int(train.FIRST * n), n, train.FOLDS + 1).astype(int)[:-1]:
        tr = train.purged_train_idx(ts, start, H)
        assert len(tr) == start - H // 300
        assert (ts[tr] + H < ts[start]).all()


def test_hash_stable_across_exports(tmp_path):
    df = synth.make(n=400)
    a, b = tmp_path / "a", tmp_path / "b"
    hashes = []
    for out in (a, b):
        out.mkdir()
        hashes.append(train.run(df, H, 10, out, out / "docs")["model_hash"])
    raw = (a / "model_v1.json").read_bytes()
    assert hashes[0] == hashes[1] == (a / "model_hash.txt").read_text()
    assert raw == (b / "model_v1.json").read_bytes() and not raw.endswith(b"\n")
    assert hashes[0] == "0x" + keccak.new(data=raw, digest_bits=256).hexdigest()
    parity = json.loads((a / "fixtures" / "parity.json").read_text())
    assert parity["model_hash"] == hashes[0] and len(parity["rows"]) >= 3


def test_p_from_json_matches_predict_proba():
    df = synth.make(n=400, signal=0.8)
    model = json.loads(json.dumps({"features": FEATURES, "up": train.params(df, H, "up")}))
    pipe = train.fit(df[FEATURES].to_numpy(float), df.y_up.to_numpy(int))
    expect = train.predict(pipe, df[FEATURES].to_numpy(float))
    got = [train.p_from_json(model, "up", r) for r in df[FEATURES].to_dict("records")]
    assert np.max(np.abs(np.array(got) - expect)) < 1e-9


def test_no_signal_gives_no_edge(tmp_path):
    rep = train.run(synth.make(), H, 10, tmp_path, tmp_path)
    for r in rep["directions"].values():
        assert r["verdict"] == train.NO_EDGE and not r["use_v1"]
    md = (tmp_path / "BACKTEST.md").read_text()
    assert md.count("NO EDGE shown") >= 2
    assert "significant" not in md.lower()


def test_strong_signal_switches_to_v1():
    df = synth.make(signal=1.5)
    rep = train.summarize({d: train.walk_forward(df, H, d) for d in ("up", "down")})
    assert all(r["use_v1"] for r in rep.values())


def test_failing_direction_always_abstains_in_export(tmp_path):
    df = synth.make(signal=1.5)
    df["y_down"] = synth.make(seed=1).y_down
    rep = train.run(df, H, 10, tmp_path, tmp_path)
    model = json.loads((tmp_path / "model_v1.json").read_text())
    assert rep["directions"]["up"]["use_v1"] and not rep["directions"]["down"]["use_v1"]
    assert not rep["use_v1"] and model["down"]["delta"] == 1.0
    assert "The keeper stays on v0" in (tmp_path / "BACKTEST.md").read_text()


def test_single_class_labels_still_report(tmp_path):
    df = synth.make()
    df["y_down"] = 0
    rep = train.run(df, H, 10, tmp_path, tmp_path)
    assert rep["directions"]["down"]["verdict"] == train.NO_EDGE
    assert json.loads((tmp_path / "model_v1.json").read_text())["down"]["delta"] == 1.0


def test_one_covered_row_does_not_switch():
    n = 533
    y, p, clim = np.zeros(n), np.full(n, 0.3), np.full(n, 0.3)
    covered = np.zeros(n, bool)
    covered[100], p[100], y[100] = True, 0.6, 1
    bss, lo, _ = train.block_bootstrap_bss(p, clim, y, covered)
    assert bss > 0 and lo <= 0
    assert np.isnan(train.block_bootstrap_bss(np.array([]), np.array([]), np.array([]))[0])


def test_blocks_follow_clock_hours_across_gaps():
    ts = np.r_[np.arange(0, 1800, 300), np.arange(3600, 3600 + 8 * 450, 450)]
    y = np.r_[np.ones(6), np.zeros(8)]
    _, lo, hi = train.block_bootstrap_bss(np.full(14, 0.9), np.full(14, 0.5), y, ts=ts)
    assert abs(hi - 0.96) < 1e-9 and abs(lo + 2.24) < 1e-9
