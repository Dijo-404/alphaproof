import hashlib
import json
import os

import pytest

import news


class Resp:
    def __init__(self, payload, status=200):
        self._payload = payload
        self.status_code = status

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(f"HTTP {self.status_code}")

    def json(self):
        return self._payload


class Agent:
    def __init__(self, regime, probs, noul):
        self.answer = {
            "regime": {"type": "choice", "choice": regime, "probabilities": probs},
            "major_negative_event": {"type": "noul", "noul": noul},
        }
        self.calls = []

    def predict(self, state, questions):
        self.calls.append((state, questions))
        return {"answers": self.answer}


NEWS = {
    "success": True,
    "data": {
        "news": [
            {"title": "HashKey Chain upgrade", "url": "https://a.example/1", "snippet": "Mainnet upgrade done", "date": "2 hours ago"},
            {"title": "HSK listed", "url": "https://b.example/2", "description": "New pair"},
        ]
    },
    "creditsUsed": 2,
}


@pytest.fixture
def firecrawl(monkeypatch):
    monkeypatch.setenv("FIRECRAWL_API_KEY", "fc-test-secret")
    seen = []

    def post(url, json=None, headers=None, timeout=None):
        seen.append({"url": url, "json": json, "headers": headers})
        return Resp(NEWS)

    monkeypatch.setattr(news.requests, "post", post)
    return seen


def use(monkeypatch, a):
    monkeypatch.setattr(news, "_agent", a)
    return a


def test_search_request_and_items(firecrawl):
    items = news.search()
    req = firecrawl[0]
    assert req["url"] == "https://api.firecrawl.dev/v2/search"
    assert req["headers"]["Authorization"] == "Bearer fc-test-secret"
    assert req["json"] == {"query": news.QUERY, "limit": 10, "sources": [{"type": "news"}], "tbs": "qdr:d"}
    assert items[0] == {"title": "HashKey Chain upgrade", "url": "https://a.example/1", "description": "Mainnet upgrade done", "date": "2 hours ago"}
    assert items[1]["description"] == "New pair" and items[1]["date"] == ""


def test_calm_gate(firecrawl, monkeypatch):
    a = use(monkeypatch, Agent("calm", {"calm": 0.8, "risk_off": 0.1, "risk_on": 0.1}, 0.2))
    g = news.gate()
    assert g["regime"] == "calm" and g["risk_event"] is False and "error" not in g
    assert g["items"] == [{"title": "HashKey Chain upgrade", "url": "https://a.example/1"}, {"title": "HSK listed", "url": "https://b.example/2"}]
    assert g["probs"] == {"regime": {"calm": 0.8, "risk_off": 0.1, "risk_on": 0.1}, "major_negative_event": 0.2}
    assert g["model"] == "convaiinnovations/laya" and g["label"] == "UNCALIBRATED"
    state, questions = a.calls[0]
    assert "HashKey Chain upgrade" in state and "HSK listed" in state
    assert set(questions["regime"]["criteria"]) == {"calm", "risk_off", "risk_on"}
    assert questions["major_negative_event"]["type"] == "noul"


@pytest.mark.parametrize(
    "regime,probs,noul,risk",
    [
        ("risk_off", {"calm": 0.3, "risk_off": 0.6, "risk_on": 0.1}, 0.1, True),
        ("risk_off", {"calm": 0.35, "risk_off": 0.59, "risk_on": 0.06}, 0.1, False),
        ("calm", {"calm": 0.9, "risk_off": 0.05, "risk_on": 0.05}, 0.7, True),
        ("risk_on", {"calm": 0.2, "risk_off": 0.1, "risk_on": 0.7}, 0.69, False),
    ],
)
def test_risk_thresholds(firecrawl, monkeypatch, regime, probs, noul, risk):
    use(monkeypatch, Agent(regime, probs, noul))
    assert news.gate()["risk_event"] is risk


def test_firecrawl_error_fails_to_no_gate(monkeypatch):
    monkeypatch.setenv("FIRECRAWL_API_KEY", "fc-test-secret")
    monkeypatch.setattr(news.requests, "post", lambda *a, **k: Resp({}, 429))
    a = use(monkeypatch, Agent("risk_off", {"calm": 0, "risk_off": 1, "risk_on": 0}, 1.0))
    g = news.gate()
    assert g["risk_event"] is False and "429" in g["error"] and not a.calls
    assert "fc-test-secret" not in news.canonical(g)


def test_error_never_carries_key(monkeypatch):
    monkeypatch.setenv("FIRECRAWL_API_KEY", "fc-test-secret")

    def post(*a, **k):
        raise ValueError(f"bad header {k['headers']['Authorization']!r}")

    monkeypatch.setattr(news.requests, "post", post)
    g = news.gate()
    assert g["risk_event"] is False and "bad header" in g["error"] and "fc-test-secret" not in news.canonical(g)


def test_missing_key_and_laya_error(firecrawl, monkeypatch):
    class Broken:
        def predict(self, *a):
            raise RuntimeError("model load failed")

    use(monkeypatch, Broken())
    g = news.gate()
    assert g["risk_event"] is False and "model load failed" in g["error"]
    monkeypatch.delenv("FIRECRAWL_API_KEY")
    assert news.gate()["risk_event"] is False


def test_no_news_skips_laya(monkeypatch):
    monkeypatch.setenv("FIRECRAWL_API_KEY", "k")
    monkeypatch.setattr(news.requests, "post", lambda *a, **k: Resp({"success": True, "data": {"news": []}}))
    a = use(monkeypatch, Agent("risk_off", {"calm": 0, "risk_off": 1, "risk_on": 0}, 1.0))
    g = news.gate()
    assert g["items"] == [] and g["risk_event"] is False and g["regime"] is None and not a.calls


def test_run_writes_canonical_and_hash(firecrawl, monkeypatch, tmp_path, capsys):
    use(monkeypatch, Agent("calm", {"calm": 0.8, "risk_off": 0.1, "risk_on": 0.1}, 0.2))
    path = tmp_path / "out" / "news.json"
    digest = news.run(path)
    body = path.read_text().rstrip("\n")
    assert body == json.dumps(json.loads(body), sort_keys=True, separators=(",", ":"))
    assert digest == hashlib.sha256(body.encode()).hexdigest()
    assert digest in capsys.readouterr().out
    assert [p.name for p in path.parent.iterdir()] == ["news.json"]


def test_fixture_shape():
    g = json.loads((news.Path(__file__).parents[1] / "fixtures" / "news.json").read_text())
    assert {"ts", "query", "items", "risk_event", "model", "label"} <= set(g)
    assert g["model"] == "convaiinnovations/laya" and g["label"] == "UNCALIBRATED"


@pytest.mark.skipif(not os.environ.get("FIRECRAWL_API_KEY") or not os.environ.get("NEWS_LIVE"), reason="live: set FIRECRAWL_API_KEY and NEWS_LIVE=1")
def test_live():
    g = news.gate()
    assert "error" not in g, g["error"]
    assert g["regime"] in (None, "calm", "risk_off", "risk_on")
