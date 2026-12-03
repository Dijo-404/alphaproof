from __future__ import annotations

import argparse
import hashlib
import json
import os
import time
from pathlib import Path

import requests

SEARCH = "https://api.firecrawl.dev/v2/search"
QUERY = "HashKey HSK"
MODEL = "convaiinnovations/laya"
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


def search(query: str = QUERY, limit: int = 10) -> list[dict]:
    key = os.environ["FIRECRAWL_API_KEY"].strip()
    r = requests.post(
        SEARCH,
        json={"query": query, "limit": limit, "sources": [{"type": "news"}], "tbs": "qdr:d"},
        headers={"Authorization": f"Bearer {key}"},
        timeout=60,
    )
    r.raise_for_status()
    j = r.json()
    if not j.get("success"):
        raise RuntimeError(f"firecrawl: {j.get('error', 'success=false')}")
    rows = (j.get("data") or {}).get("news") or []
    return [
        {
            "title": x.get("title") or "",
            "url": x.get("url") or "",
            "description": x.get("description") or x.get("snippet") or "",
            "date": x.get("date") or "",
        }
        for x in rows
    ]


def agent():
    global _agent
    if _agent is None:
        import laya

        _agent = laya.load(MODEL)
    return _agent


def decide(items: list[dict]) -> dict:
    state = "\n".join(f"- {x['date']} {x['title']}: {x['description']}".strip() for x in items)
    a = agent().predict(state, QUESTIONS)["answers"]
    probs = {
        "regime": a["regime"]["probabilities"],
        "major_negative_event": a["major_negative_event"]["noul"],
    }
    regime = a["regime"]["choice"]
    risk = (regime == "risk_off" and probs["regime"]["risk_off"] >= 0.6) or probs["major_negative_event"] >= 0.7
    return {"regime": regime, "probs": probs, "risk_event": bool(risk)}


def gate(query: str = QUERY) -> dict:
    out = {"ts": int(time.time()), "query": query, "model": MODEL, "label": "UNCALIBRATED"}
    try:
        items = search(query)
        out["items"] = [{"title": x["title"], "url": x["url"]} for x in items]
        if not items:
            return {**out, "regime": None, "probs": None, "risk_event": False}
        return {**out, **decide(items)}
    except Exception as e:  # fail to no-gate: a broken news check must never make the keeper abstain
        msg = f"{type(e).__name__}: {e}"
        key = os.environ.get("FIRECRAWL_API_KEY", "").strip()
        return {**out, "risk_event": False, "error": (msg.replace(key, "***") if key else msg)[:300]}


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
