"""Mark finished predictions and compute the honest track record."""
import statistics
from collections import defaultdict

from .big_move import SIZE
from .prices import binance, price_at_or_after
from .trade import COST
from .util import HttpError, http_json


def resolve(preds, prices, cfg, now):
    """Fill results whose time has come. Closed markets are marked at their next open."""
    done = 0
    for p in preds:
        if p["result"] or p["due"] > now or p["symbol"] not in prices:
            continue
        end = price_at_or_after(prices[p["symbol"]]["h"], p["due"])
        if not end or end[0] > now:
            continue
        move = end[1] / p["entry"] - 1
        bench, market = cfg["benchmarks"][p["class"]], None
        if bench and bench != p["symbol"] and bench in prices:
            a, b = price_at_or_after(prices[bench]["h"], p["created"]), price_at_or_after(prices[bench]["h"], end[0])
            market = b[1] / a[1] - 1 if a and b else None
        p["result"] = {"time": end[0], "price": end[1], "move": round(move, 5),
                       "vs_market": round(move - market, 5) if market is not None else None,
                       "hit": move * p["direction"] > 0}
        done += 1
    return done


def resolve_radar(records, prices, cfg, now, get=http_json):
    for r in records:
        if r["result"] or r["due"] > now:
            continue
        if now - r["due"] > 30 * 86400:
            r["result"] = {"missing": True}
            continue
        try:
            if r["kind"] == "big":
                bars = [b for b in binance(r["pair"], "1h", 30, get, start=r["created"]) if b[0] + 3600 <= r["due"]]
                up, down = max(b[2] for b in bars) / r["entry"] - 1, 1 - min(b[3] for b in bars) / r["entry"]
                r["result"] = {"move": round(up if up >= down else -down, 5), "vs_market": None, "hit": max(up, down) >= SIZE}
                continue
            bars = binance(r["pair"], "1h", 3, get, start=r["due"]) if r["pair"] else prices[r["symbol"]]["h"]
        except (HttpError, KeyError, ValueError, TypeError, IndexError):
            continue
        end = price_at_or_after(bars, r["due"])
        if end and end[0] <= now:
            move = end[1] / r["entry"] - 1
            r["result"] = {"move": round(move, 5), "vs_market": None, "hit": move * r.get("direction", 1) > 0}


def tally(rows):
    """Hit rate against always saying UP or always saying DOWN on the same cases."""
    n = len(rows)
    if not n:
        return {"n": 0, "hits": 0, "rate": None, "baseline": None, "avg_move": None, "avg_vs_market": None}
    ups = sum(r["result"]["move"] > 0 for r in rows)
    downs = sum(r["result"]["move"] < 0 for r in rows)
    vs = [r["result"]["vs_market"] for r in rows if r["result"]["vs_market"] is not None]
    hits = sum(r["result"]["hit"] for r in rows)
    return {"n": n, "hits": hits, "rate": hits / n, "baseline": max(ups, downs) / n,
            "avg_move": statistics.fmean(r["result"]["move"] for r in rows), "avg_vs_market": statistics.fmean(vs) if vs else None}


def groups(preds):
    by = defaultdict(list)
    for p in preds:
        if p["result"]:
            by[p["group"]].append(p)
    return {k: tally(v) for k, v in by.items()}


def confidence(group, minimum):
    """A percentage only after enough finished results; otherwise None (still testing)."""
    return round(group["rate"] * 100) if group and group["n"] >= minimum else None


def muted(group, minimum):
    return bool(group and group["n"] >= minimum and group["rate"] <= group["baseline"])


def summary(preds, radar):
    done = [p for p in preds if p["result"]]
    methods, people = {}, defaultdict(list)
    for m in ("rules", "gemini", "local"):
        rows = [{"result": {**p["result"], "hit": p["result"]["move"] * p["calls"][m] > 0}} for p in done if p["calls"].get(m)]
        methods[m] = tally(rows)
    for p in done:
        for name in p["people"]:
            people[name].append(p)
    def kind(name):
        return [r for r in radar if r["kind"] == name and r["result"] and not r["result"].get("missing")]

    trades = tally(kind("trade"))
    trades["avg_net"] = statistics.fmean(r["result"]["move"] * r["direction"] - COST.get(r["class"], 0.0005) for r in kind("trade")) if trades["n"] else None
    out = {"overall": tally(done), "alerted": tally([p for p in done if p.get("alerted")]), "open": len(preds) - len(done),
           "methods": methods, "people": {k: tally(v) for k, v in people.items()}, "groups": groups(preds),
           "radar": tally(kind("call")), "trades": trades, "big": tally(kind("big"))}
    return out
