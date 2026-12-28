"""Write the JSON files the phone app reads."""
from . import correlation, scorer
from .prices import last_price
from .util import ROOT, load, save

OUT = ROOT / "site" / "data"


def sig(x, digits=6):
    return float(f"{x:.{digits}g}") if x is not None else None


def thin(bars, now, days=30, hours=4):
    recent = [b for b in bars if b[0] >= now - days * 86400]
    keep = recent[::hours]
    if recent and keep[-1] != recent[-1]:
        keep.append(recent[-1])
    return [[b[0], sig(b[4])] for b in keep]


def write(cfg, items, stories, preds, radar_rows, radar_error, big, plans, radar_log, prices, price_errors, feed_status, events, groups, state, cats, markets, size, gauges, now, big_news=(), monitor=None, dips=None, out=OUT):
    minimum, dates = cfg["predict"]["min_samples_for_percent"], load(ROOT / "news_events.json", {})
    labels = {e["id"]: e["label"] for e in cfg["events"]}

    def view(p):
        return {**{k: p[k] for k in ("id", "symbol", "event", "direction", "score", "agreement", "confirmed", "notes", "created", "due", "entry", "result", "story")},
                "engine": next((m for m in ("gemini", "local") if m in p["calls"]), None), "alerted": bool(p.get("alerted")),
                "confidence": scorer.confidence(groups.get(p["group"]), minimum), "samples": groups.get(p["group"], {"n": 0})["n"]}

    by_story = {}
    for p in preds:
        for sid in [p["story"], *p.get("also", [])]:
            by_story.setdefault(sid, []).append(p)
    news = []
    for sid, group in stories.items():
        lead = group[0]
        news.append({"id": sid, "title": lead["title"], "time": lead["time"], "event": lead["tags"]["event"], "people": sorted({n for i in group for n in i["tags"]["people"]}),
                     "relevant": any(i["tags"]["relevant"] for i in group), "assets": sorted({s for i in group for s in i["tags"]["assets"]}),
                     "links": [{"source": i["source"], "url": i["link"], "title": i["title"]} for i in group[:6]],
                     "predictions": [view(p) for p in sorted(by_story.get(sid, []), key=lambda p: p["rank"])],
                     "analysis": state["analyses"].get(sid)})
    news.sort(key=lambda s: -s["time"])

    closes = {a["symbol"]: correlation.asset_closes(prices[a["symbol"]], a["class"], now) for a in cfg["assets"] if a["symbol"] in prices}
    symbols = [a["symbol"] for a in cfg["assets"] if a["symbol"] in closes]
    closes.update(gauges)  # USDT.D, DXY and others have no page of their own, so they are never a peer below.
    every = symbols + list(gauges)
    grid = correlation.matrix(closes, every)
    assets = []
    for a in cfg["assets"]:
        sym = a["symbol"]
        row = {"symbol": sym, "name": a["name"], "class": a["class"], "error": price_errors.get(sym)}
        if sym in prices:
            p, i = prices[sym], symbols.index(sym)
            peers = sorted(((abs(c), symbols[j], c) for j, c in enumerate(grid[i][:len(symbols)]) if j != i and c is not None), reverse=True)
            series = thin(p["h"], now)
            line = correlation.trendline(series)
            then = [b for b in p["h"] if b[0] <= now - 86400]
            price = last_price(p["h"], now)
            week = [q for q in p["h"] if q[0] >= p["h"][-1][0] - 7 * 86400]
            row["spark"] = [sig(q[4], 5) for q in week[::max(1, len(week) // 40)]]
            row.update(price=sig(price), change24=round(price / then[-1][4] - 1, 5) if then and price else None, provider=p["provider"], stale=p["stale"])
            detail = {**row, "updated": int(now), "series": series, "trend": [sig(v) for v in line] if line else None, "peer": None,
                      "predictions": [view(q) for q in sorted((q for q in preds if q["symbol"] == sym), key=lambda q: -q["created"])[:30]]}
            if peers:
                _, other, c = peers[0]
                detail["peer"] = {"symbol": other, "corr": c, "series": thin(prices[other]["h"], now), "rolling": correlation.rolling(closes[sym], closes[other])}
            save(out / "assets" / f"{sym}.json", detail, compact=True)
        assets.append(row)

    model = load(ROOT / "big_move_model.json", {})
    save(out / "app.json", {
        "updated": int(now), "labels": labels, "minSamples": minimum, "assets": assets, "news": news[:200],
        "radar": {"rows": radar_rows[:30], "error": radar_error, "study": {k: v for k, v in load(ROOT / "radar_stats.json", {}).items() if k != "patterns"},
                  "normal": load(ROOT / "radar_stats.json", {"patterns": {}})["patterns"].get("normal"),
                  "rising": load(ROOT / "radar_stats.json", {"patterns": {}})["patterns"].get("rising")},
        "live": {"exclude": cfg["radar"]["exclude_bases"], "names": {s: c["name"] for s, c in state.get("coins", {}).get("info", {}).items()}, "cats": cats, "markets": markets}, "plans": plans, "rotation": load(ROOT / "rotation_stats.json", None),
        "setups": load(ROOT / "setups_stats.json", None), "monitor": monitor, "dips": dips,
        "emotion": state.get("emotion"),
        "dominance": size and {**size, "study": load(ROOT / "dominance_stats.json", None)},
        "big": {"rows": big, **{k: model.get(k) for k in ("usual", "test_days", "coins")}}, "corr": {"symbols": every, "grid": grid, "through": max(closes.get("BTC") or [None])},
        "track": scorer.summary(preds, radar_log), "feeds": feed_status,
        "calendar": [e for e in events if now - 6 * 3600 <= e["time"] <= now + 7 * 86400 and e["impact"] in ("High", "Medium")][:40],
        "history": [view(p) for p in sorted((p for p in preds if p["result"]), key=lambda p: -p["due"])[:100]],
        "alerts": sorted(state["alerts"], key=lambda a: -a["time"])[:30],
        "bigNews": {"list": list(big_news)[:12], "study": {k: v for k, v in dates.items() if k != "events"},
                    "year": [e for e in dates.get("events", []) if now - 62 * 86400 < e[0] < now + 400 * 86400],
                    "sent": [{"name": a["symbol"], "at": a["at"], "stage": a["stage"], "time": a["time"]} for a in sorted(state.get("news_alerts", []), key=lambda a: -a["time"])[:10]]},
    }, compact=True)
    training = load(ROOT / "data" / "training.json", None)  # Written by the nightly training, tools/nightly.mjs.
    if training:
        save(out / "training.json", training["shown"], compact=True)
