"""Rank assets by unusual volume and movement. A ranking, not a promise."""
import math
import random
import statistics
from concurrent.futures import ThreadPoolExecutor

from .prices import binance, closed
from .util import HttpError, http_json

NEED = 24 * 7 + 1


def features(bars, bench):
    """Measurements from already-closed hourly bars; None when history is too short."""
    if len(bars) < NEED:
        return None
    w = bars[-NEED:]
    closes = [b[4] for b in w]
    base = statistics.fmean(b[5] for b in w[:-3])
    rets = [math.log(b / a) for a, b in zip(closes, closes[1:])]
    sigma = statistics.pstdev(rets)
    if base <= 0 or sigma < 0.0005:  # No volume data, or a coin pegged to a currency.
        return None
    ret6, ret24 = closes[-1] / closes[-7] - 1, closes[-1] / closes[-25] - 1
    market6 = bench[-1][4] / bench[-7][4] - 1 if bench and len(bench) >= 7 else 0
    return {
        "volume_ratio": statistics.fmean(b[5] for b in w[-3:]) / base,
        "ret6": ret6, "ret24": ret24, "rel6": ret6 - market6,
        "z6": (ret6 - market6) / (sigma * math.sqrt(6)), "z24": ret24 / (sigma * math.sqrt(24)),
        "breakout": closes[-1] > max(b[2] for b in w[-73:-1]),
    }


def clamp(x):
    return max(0.0, min(1.0, x))


def rate(f, cls, cfg, good_news=False, trending=False):
    # Heavy volume while the price falls is selling, not a pump signal.
    points = 40 * clamp((f["volume_ratio"] - 1) / 3) * (f["ret6"] >= 0) + 25 * clamp(f["z6"] / 2.5) + 15 * f["breakout"]
    points += 15 * good_news + 5 * trending
    if f["ret24"] >= cfg["radar"]["late_threshold"][cls]:
        stage = "late"
    elif f["z24"] >= 1:
        stage = "rising"
    elif f["volume_ratio"] >= 2 and f["ret6"] >= 0:
        stage = "early"
    else:
        stage = "none"
    return round(points, 1), stage


def reasons(f, good_news, trending):
    out = []
    if f["volume_ratio"] >= 1.5:
        out.append(f"{f['volume_ratio']:.1f}x normal volume")
    if f["breakout"]:
        out.append("above its 3-day high")
    if abs(f["ret6"]) >= 0.005:
        out.append(f"{f['ret6']:+.1%} in 6 hours")
    if good_news:
        out.append("recent positive news")
    if trending:
        out.append("trending on CoinGecko")
    return out


def universe(cfg, get=http_json):
    """The most traded USDT pairs, without stablecoins and wrapped tokens."""
    r, rows = cfg["radar"], []
    for t in get("https://data-api.binance.vision/api/v3/ticker/24hr?type=MINI"):
        base, vol = t["symbol"][:-4], float(t["quoteVolume"])
        if t["symbol"].endswith("USDT") and base.isascii() and base not in r["exclude_bases"] and vol >= r["min_quote_volume_24h"]:
            rows.append((vol, base, t["symbol"]))
    return sorted(rows, reverse=True)[: r["max_crypto_pairs"]]


def trending_symbols(get=http_json):
    try:
        return {c["item"]["symbol"].upper() for c in get("https://api.coingecko.com/api/v3/search/trending")["coins"]}
    except (HttpError, KeyError, TypeError):
        return set()


def scan(cfg, prices, good_symbols, now, get=http_json):
    """Return (ranked rows, error)."""
    error, rows, watched = None, [], {a["symbol"]: a for a in cfg["assets"]}
    trend = trending_symbols(get)
    bench = {c: closed(prices[s]["h"], now) if s and s in prices else None for c, s in cfg["benchmarks"].items()}
    try:
        pairs = universe(cfg, get)
    except (HttpError, KeyError, TypeError, ValueError) as e:
        pairs, error = [], f"Could not load the coin list: {e}"[:120]

    def load_pair(row):
        try:
            return row, binance(row[2], "1h", 200, get)
        except (HttpError, ValueError, TypeError, IndexError):
            return row, None

    with ThreadPoolExecutor(8) as pool:
        loaded = list(pool.map(load_pair, pairs))
    candidates = [(base, base, "crypto", vol, bars, pair) for (vol, base, pair), bars in loaded if bars]
    for sym, a in watched.items():
        p = prices.get(sym)
        if a["class"] in ("stock", "commodity") and sym != "SP500" and p and not p["stale"]:
            if now - p["h"][-1][0] < 3 * 3600:  # A closed market has no live signal.
                candidates.append((sym, a["name"], a["class"], None, p["h"], None))
    for sym, name, cls, vol, bars, pair in candidates:
        done = closed(bars, now)
        f = features(done, bench.get(cls))
        if not f:
            continue
        good, hot = sym in good_symbols, cls == "crypto" and sym in trend
        points, stage = rate(f, cls, cfg, good, hot)
        rows.append({
            "symbol": sym, "name": watched[sym]["name"] if sym in watched else name, "class": cls, "pair": pair, "score": points,
            "stage": stage, "reasons": reasons(f, good, hot), "volume_ratio": round(f["volume_ratio"], 2),
            "ret24": round(f["ret24"], 4), "price": bars[-1][4], "watched": sym in watched,
            # Small coin, big jump, no news we can find: a classic manipulation pattern.
            "suspicious": bool(cls == "crypto" and not good and vol < cfg["radar"]["suspicious_volume_24h"]
                               and (f["ret24"] >= 0.1 or f["z6"] >= 2.5)),
        })
    return sorted(rows, key=lambda r: -r["score"]), error


def track(rows, records, cfg, now, rng=random):
    """Log each new pick with a randomly chosen non-pick from the same class for comparison."""
    live = {r["symbol"] for r in records if now - r["created"] < 86400}
    picks = [r for r in rows if r["score"] >= cfg["radar"]["track_score"] and r["stage"] in ("early", "rising")][:10]
    picked, new = {r["symbol"] for r in picks}, []
    for r in picks:
        if r["symbol"] in live:
            continue
        others = [o for o in rows if o["class"] == r["class"] and o["symbol"] not in picked | live]
        for row, kind in [(r, "pick")] + ([(rng.choice(others), "control")] if others else []):
            live.add(row["symbol"])
            new.append({"id": f"{int(now)}-{row['symbol']}", "symbol": row["symbol"], "class": row["class"], "pair": row["pair"], "kind": kind,
                        "stage": row["stage"], "score": row["score"], "created": int(now), "due": int(now + 86400),
                        "entry": row["price"], "result": None})
    records.extend(new)
    return new
