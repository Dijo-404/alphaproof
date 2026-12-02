from eth_abi import decode, encode

from common import GRID, WINDOW, mean_tick
import fetch


class Resp:
    def __init__(self, payload, status=200):
        self._payload = payload
        self.status_code = status

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(self.status_code)

    def json(self):
        return self._payload


def test_pool_twap_uses_mean_tick_and_drops_head(monkeypatch):
    days = 0.4
    now = 1_700_000_000
    block = "0x2a"
    n = int(days * 86400 // GRID)
    agos = [i * GRID for i in range(n + WINDOW // GRID, -1, -1)]
    assert len(agos) > 100

    def cum_at(index: int) -> int:
        return -601 * (index // 2)

    seen = []

    def post(url, json=None, headers=None, timeout=None):
        assert url == fetch.RPC
        assert headers["User-Agent"] == "alphaproof/1.0"
        method = json["method"]
        if method == "eth_getBlockByNumber":
            assert json["params"] == ["latest", False]
            return Resp({"result": {"number": block, "timestamp": hex(now)}})
        assert method == "eth_call"
        call, tag = json["params"]
        assert tag == block
        assert call["to"] == fetch.POOL
        raw = bytes.fromhex(call["data"][2:])
        assert raw[:4] == fetch.OBSERVE
        (chunk,) = decode(["uint32[]"], raw[4:])
        seen.append(list(chunk))
        idxs = [(agos[0] - a) // GRID for a in chunk]
        cums = [cum_at(i) for i in idxs]
        liqs = [0] * len(chunk)
        result = "0x" + encode(["int56[]", "uint160[]"], [cums, liqs]).hex()
        return Resp({"result": result})

    deltas = []
    real = fetch.mean_tick

    def spy(delta, window=WINDOW):
        deltas.append(int(delta))
        assert window == WINDOW
        return real(delta, window)

    monkeypatch.setattr(fetch.requests, "post", post)
    monkeypatch.setattr(fetch, "mean_tick", spy)
    df = fetch.fetch_pool_grid(days)

    assert [len(c) for c in seen] == [100, len(agos) - 100]
    assert [a for chunk in seen for a in chunk] == agos
    step = WINDOW // GRID
    expect = [mean_tick(cum_at(i) - cum_at(i - step)) for i in range(step, len(agos))]
    assert deltas == [cum_at(i) - cum_at(i - step) for i in range(step, len(agos))]
    assert expect[0] == -2
    assert df.twap_tick.tolist() == expect
    assert df.ts.tolist() == [now - a for a in agos[step:]]
    assert df.cum.tolist() == [cum_at(i) for i in range(step, len(agos))]
    assert len(df) == len(agos) - step
    assert list(df.columns) == ["ts", "cum", "twap_tick"]


def test_cex_paging_dedupes_and_stops(monkeypatch):
    now = 1_700_000_000
    days = 1.0
    want_from = int((now - days * 86400 - 3600) * 1000)
    page1 = [
        [1_700_000_000_000, "0", "0", "0", "1.5", "0"],
        [1_699_999_700_000, "0", "0", "0", "2.5", "0"],
        [1_699_999_400_000, "0", "0", "0", "3.5", "0"],
    ]
    page2 = {
        "data": [
            [1_699_999_400_000, "0", "0", "0", "99", "0"],
            [1_699_950_000_000, "0", "0", "0", "4.5", "0"],
            [1_699_910_000_000, "0", "0", "0", "5.5", "0"],
            [1_699_909_700_000, "0", "0", "0", "6.5", "0"],
        ]
    }
    calls = []

    def get(url, params=None, headers=None, timeout=None):
        assert url == fetch.CEX
        assert headers["User-Agent"] == "alphaproof/1.0"
        assert params["symbol"] == "HSKUSDT"
        assert params["interval"] == "5m"
        assert params["limit"] == 1000
        calls.append(dict(params))
        if len(calls) == 1:
            assert "endTime" not in params
            return Resp(page1)
        assert params["endTime"] == page1[-1][0] - 1
        return Resp(page2)

    monkeypatch.setattr(fetch.time, "time", lambda: now)
    monkeypatch.setattr(fetch.requests, "get", get)
    df = fetch.fetch_cex(days)

    assert len(calls) == 2
    assert df.open_ms.tolist() == [
        1_699_910_000_000,
        1_699_950_000_000,
        1_699_999_400_000,
        1_699_999_700_000,
        1_700_000_000_000,
    ]
    assert df.open_ms.min() >= want_from
    assert 1_699_909_700_000 not in set(df.open_ms)
    assert float(df.loc[df.open_ms == 1_699_999_400_000, "close"].iloc[0]) == 3.5
    assert list(df.columns) == ["open_ms", "close"]


def test_cex_stops_when_page_makes_no_progress(monkeypatch):
    now = 1_700_000_000
    page1 = [
        [1_700_000_000_000, "0", "0", "0", "1", "0"],
        [1_699_999_400_000, "0", "0", "0", "2", "0"],
    ]
    calls = []

    def get(url, params=None, headers=None, timeout=None):
        calls.append(dict(params))
        if len(calls) == 1:
            return Resp(page1)
        return Resp([[1_699_999_400_000, "0", "0", "0", "9", "0"]])

    monkeypatch.setattr(fetch.time, "time", lambda: now)
    monkeypatch.setattr(fetch.requests, "get", get)
    df = fetch.fetch_cex(1.0)

    assert len(calls) == 2
    assert calls[1]["endTime"] == page1[-1][0] - 1
    assert df.open_ms.tolist() == [1_699_999_400_000, 1_700_000_000_000]
    assert float(df.loc[df.open_ms == 1_699_999_400_000, "close"].iloc[0]) == 2.0


def test_cex_stops_on_empty_page(monkeypatch):
    calls = []

    def get(url, params=None, headers=None, timeout=None):
        calls.append(params)
        return Resp({"data": []})

    monkeypatch.setattr(fetch.time, "time", lambda: 1_700_000_000)
    monkeypatch.setattr(fetch.requests, "get", get)
    df = fetch.fetch_cex(1.0)

    assert len(calls) == 1
    assert df.empty
    assert list(df.columns) == ["open_ms", "close"]
