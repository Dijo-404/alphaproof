from __future__ import annotations

import argparse
import hashlib
import html
import json
import math
import numbers
import os
import re
import time
import unicodedata
from pathlib import Path
from urllib.parse import urlparse

import requests

SEARCH = "https://api.firecrawl.dev/v2/search"
QUERY = "HashKey HSK"
MODEL = "convaiinnovations/laya"
TIMEOUT = 20
ITEM = 300
STATE = 4000
REGIMES = ("calm", "risk_off", "risk_on")
FIELDS = ("ts", "query", "model", "label", "items", "regime", "probs", "risk_event", "error")
TAG = re.compile(r"<[^>]*>")
LINK = re.compile(r"(?:https?://|www\.)\S+", re.I)
OUT = Path(os.environ.get("NEWS_OUT") or Path(__file__).parent / "data" / "news.json")
QUESTIONS = {
    "regime": {
        "type": "choice",
        "instructions": "Read these HashKey Chain / HSK headlines from the last day. Which market regime do they point to for the HSK token?",
        "criteria": {
            "calm": "routine or no material news; nothing likely to move the price sharply",
            "risk_off": "negative news: hack, exploit, outage, depeg, delisting, regulatory action, insolvency or large outflows",
            "risk_on": "clearly positive news: major listing, partnership, approval or large inflows",
        },
    },
    "major_negative_event": {
        "type": "noul",
        "instructions": "Do these headlines report a major negative event for HashKey Chain or HSK, such as a hack, exploit, chain halt, depeg, delisting or enforcement action?",
    },
}
_agent = None


def clean(s, n: int = ITEM) -> str:
    s = LINK.sub(" ", TAG.sub(" ", html.unescape(str(s or ""))))
    s = "".join(" " if unicodedata.category(c)[0] == "C" else c for c in s)
    return " ".join(s.split())[:n]


def backoff(r) -> float:
    try:
        v = float(r.headers.get("Retry-After", 5))
    except (TypeError, ValueError):
        return 5
    return 5 if math.isnan(v) else min(max(v, 1), 30)


def post(body: dict, key: str):
    for attempt in range(2):
        try:
            r = requests.post(SEARCH, json=body, headers={"Authorization": f"Bearer {key}"}, timeout=TIMEOUT)
        except (requests.Timeout, requests.ConnectionError):
            if attempt:
                raise
            time.sleep(5)
            continue
        if attempt == 0 and (r.status_code == 429 or r.status_code >= 500):
            time.sleep(backoff(r))
            continue
        r.raise_for_status()
        return r


def search(query: str = QUERY, limit: int = 10) -> list[dict]:
    key = os.environ["FIRECRAWL_API_KEY"].strip()
    j = post({"query": query, "limit": limit, "sources": [{"type": "news"}], "tbs": "qdr:d"}, key).json()
    if not j.get("success"):
        raise RuntimeError(f"firecrawl: {clean(j.get('error', 'success=false'))}")
    out, seen = [], set()
    for x in (j.get("data") or {}).get("news") or []:
        url = str(x.get("url") or "").strip()
        u = urlparse(url)
        if u.scheme not in ("http", "https") or not u.netloc or not url.isprintable() or " " in url or len(url) > 2048 or url in seen:
            continue
        seen.add(url)
        out.append(
            {
                "title": clean(x.get("title")),
                "url": url,
                "description": clean(x.get("description") or x.get("snippet")),
                "date": clean(x.get("date"), 40),
            }
        )
    return out


def agent():
    global _agent
    if _agent is None:
        import laya

        _agent = laya.load(MODEL)
    return _agent


def prob(v) -> float:
    if isinstance(v, bool) or not isinstance(v, numbers.Real) or not 0 <= v <= 1:
        raise ValueError("laya: probability not a number in [0, 1]")
    return float(v)


def decide(items: list[dict]) -> dict:
    lines = (f"- {x['date']} {x['title']}: {x['description']}".strip()[:ITEM] for x in items)
    a = agent().predict("\n".join(lines)[:STATE], QUESTIONS)["answers"]
    regime = a["regime"]["choice"]
    if not isinstance(regime, str) or regime not in REGIMES:
        raise ValueError("laya: regime not one of calm, risk_off, risk_on")
    p = a["regime"]["probabilities"]
    probs = {"regime": {k: prob(p[k]) for k in REGIMES}, "major_negative_event": prob(a["major_negative_event"]["noul"])}
    risk = (regime == "risk_off" and probs["regime"]["risk_off"] >= 0.6) or probs["major_negative_event"] >= 0.7
    return {"regime": regime, "probs": probs, "risk_event": bool(risk)}


def gate(query: str = QUERY) -> dict:
    out = {"ts": int(time.time()), "query": query, "model": MODEL, "label": "UNCALIBRATED"}
    try:
        items = search(query)
        out["items"] = [{"title": x["title"], "url": x["url"]} for x in items]
        out.update(decide(items) if items else {"regime": None, "probs": None, "risk_event": False})
    except Exception as e:  # fail to no-gate: a broken news check must never make the keeper abstain
        msg = f"{type(e).__name__}: {e}"
        key = os.environ.get("FIRECRAWL_API_KEY", "").strip()
        out.update(risk_event=False, error=(msg.replace(key, "***") if key else msg)[:300])
    return {k: out[k] for k in FIELDS if k in out}


def canonical(g: dict) -> str:
    return json.dumps(g, sort_keys=True, separators=(",", ":"))


def run(path: Path = OUT) -> str:
    body = canonical(gate())
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(body + "\n")
    os.replace(tmp, path)
    digest = hashlib.sha256(body.encode()).hexdigest()
    print(f"news gate {path} sha256 {digest}")
    return digest


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--once", action="store_true")
    args = ap.parse_args()
    every = float(os.environ.get("NEWS_EVERY_MIN", "30")) * 60
    while True:
        run()
        if args.once:
            break
        time.sleep(every)
