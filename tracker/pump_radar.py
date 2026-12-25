"""Find unusual moves and say what similar moves led to in the past. Odds, not a promise."""
import math
import re
import statistics
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote

from . import big_move
from .prices import binance, closed
from .util import ROOT, HttpError, http_json, load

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


def pattern(f):
    """The kind of move. tools/study_radar.py measures what followed each one."""
    if f["ret24"] >= 0.15:
        return "surge_volume" if f["volume_ratio"] >= 3 else "surge"
    if f["ret24"] <= -0.3:
        return "collapse"  # Not the same as a normal crash: these rarely bounced.
    if f["ret24"] <= -0.15:
        return "crash"
    if f["volume_ratio"] >= 2:
        return "jump" if f["z6"] >= 1 else "drop" if f["z6"] <= -1 else "busy"
    if f["breakout"]:
        return "breakout"
    return "rising" if f["z24"] >= 1 else "falling" if f["z24"] <= -1 else "normal"


# (what happened, why it may continue that way, what would prove it wrong)
WHY = {
    "surge_volume": ("The price shot up in one day on very heavy trading.", "Early buyers may now sell to lock in their profit, and few new buyers may be left at this higher price.", "Fresh good news or steady heavy buying could push it higher."),
    "surge": ("The price shot up in one day without very heavy trading.", "", ""),
    "crash": ("The price fell very hard in one day.", "Many worried holders may have sold already, and bargain buyers sometimes step in after a fall this big.", "Bad news that is still developing, such as a hack or delisting, could push it lower."),
    "collapse": ("The price collapsed by 30% or more in one day. Falls this deep are rare, and most of the few we studied kept falling. Be very careful.", "", ""),
    "jump": ("The price jumped within 6 hours on heavy trading.", "Quick traders may take their profit soon, which often pulls the price back.", "A real reason for the jump, such as confirmed good news, could keep it rising."),
    "drop": ("The price dropped within 6 hours on heavy trading.", "The rush to sell may be ending, and buyers sometimes return at the lower price.", "More bad news or a falling Bitcoin could keep it going down."),
    "breakout": ("The price passed its highest point of the last 3 days without heavy trading.", "With little extra trading behind it, a new high like this often fades.", "Heavier trading or good news could carry it higher."),
    "busy": ("Trading is much heavier than usual, but the price has not moved much yet.", "", ""),
    "rising": ("The price is rising more than usual today.", "", ""),
    "falling": ("The price is falling more than usual today.", "", ""),
    "normal": ("Nothing unusual.", "", ""),
}


def unusual(f):
    """0..100, how far from normal this is in either direction. Used only for sorting."""
    return round(50 * clamp((f["volume_ratio"] - 1) / 4) + 50 * clamp(max(abs(f["z6"]) / 2.5, abs(f["z24"]) / 3)), 1)


def reasons(f, trending):
    out = [f"trading volume is {f['volume_ratio']:.1f} times normal", f"price {f['ret6']:+.1%} in 6 hours", f"price {f['ret24']:+.1%} in 24 hours"]
    if f["breakout"]:
        out.append("above its 3-day high")
    if trending:
        out.append("trending on CoinGecko")
    return out


def coin_info(state, live, now, get=http_json):
    """{ticker: {name, rank}}. A ticker can belong to many coins, so the price must match too."""
    saved = state.setdefault("coins", {"fetched": 0, "info": {}, "unknown": []})
    if now - saved["fetched"] > 7 * 86400:  # Names rarely change; ask again weekly for new ranks.
        saved.update(fetched=int(now), unknown=[], stale=sorted(saved["info"]))
    ask = sorted(s for s in live if (s not in saved["info"] and s not in saved["unknown"]) or s in saved.get("stale", []))
    for k in range(0, len(ask), 40):
        part, found = ask[k:k + 40], {}
        try:
            rows = get("https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&include_tokens=all&order=market_cap_desc&per_page=250&symbols=" + quote(",".join(part).lower()))
            for c in rows:
                sym, price = c["symbol"].upper(), c["current_price"]
                # A coin in free fall can be quoted late, so ranked coins get more room. Lookalikes differ by far more.
                room = 2 if (c["market_cap_rank"] or 9999) <= 2000 else 1.1
                if sym in part and sym not in found and price and 1 / room < price / live[sym] < room:
                    found[sym] = {"name": str(c["name"])[:40], "rank": c["market_cap_rank"]}
        except (HttpError, KeyError, TypeError, ZeroDivisionError):
            break  # Busy: keep what we have and ask for the rest on the next run.
        saved["info"].update(found)
        saved["unknown"] = sorted(set(saved["unknown"]) | {s for s in part if s not in saved["info"]})
        saved["stale"] = [s for s in saved.get("stale", []) if s not in part]
    return saved["info"]


def find_news(sym, name, items, now):
    """Newest headline from the last 48 hours that clearly names this asset."""
    names = [re.escape(name)] if len(name) >= 6 or " " in name else []
    if len(sym) >= 3 and sym not in ("ONE", "THE", "NEW", "ETF", "SEC", "CEO", "CPI", "GDP", "USA"):
        names.append(re.escape(sym))
    if not names:
        return None
    pat = re.compile(r"\b(?:" + "|".join(names) + r")\b")
    hit = next((i for i in sorted(items, key=lambda i: -i["time"]) if now - i["time"] < 48 * 3600 and pat.search(i["title"])), None)
    return {k: hit[k] for k in ("title", "link", "source", "time")} if hit else None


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


def scan(cfg, prices, items, state, now, get=http_json, stats=None):
    """Return (rows, error, big-move warnings). Crypto rows get a direction only where the past study found a lean."""
    stats = stats or load(ROOT / "radar_stats.json", {"patterns": {}})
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
        loaded = [(row, bars) for row, bars in pool.map(load_pair, pairs) if bars]
    info = coin_info(state, {base: bars[-1][4] for (_, base, _), bars in loaded}, now, get) if loaded else {}
    candidates = [(base, "crypto", vol, bars, pair) for (vol, base, pair), bars in loaded]
    for sym, a in watched.items():
        p = prices.get(sym)
        if a["class"] in ("stock", "commodity") and sym != "SP500" and p and not p["stale"]:
            if now - p["h"][-1][0] < 3 * 3600:  # A closed market has no live signal.
                candidates.append((sym, a["class"], None, p["h"], None))
    for sym, cls, vol, bars, pair in candidates:
        f = features(closed(bars, now), bench.get(cls))
        if not f:
            continue
        kind, known = pattern(f), info.get(sym, {})
        if kind == "normal":
            continue
        past = stats["patterns"].get(kind) if cls == "crypto" else None
        name = watched[sym]["name"] if sym in watched else known.get("name")
        news = find_news(sym, name or sym, items, now)
        happened, why, wrong = WHY[kind]
        rows.append({
            "symbol": sym, "name": name, "class": cls, "rank": known.get("rank"), "pair": pair, "score": unusual(f), "pattern": kind,
            "direction": past["direction"] if past else 0, "past": past, "happened": happened, "why": why, "wrong": wrong,
            "facts": reasons(f, cls == "crypto" and sym in trend), "news": news, "ret24": round(f["ret24"], 4), "price": bars[-1][4], "watched": sym in watched,
            # Small coin, big jump, no news we can find: a classic manipulation pattern.
            "suspicious": bool(cls == "crypto" and not news and vol < cfg["radar"]["suspicious_volume_24h"] and (f["ret24"] >= 0.1 or f["z6"] >= 2.5)),
        })
    btc = next((closed(bars, now) for (_, base, _), bars in loaded if base == "BTC"), [])
    big = big_move.warnings([(base, pair, closed(bars, now), bars[-1][4]) for (_, base, pair), bars in loaded], btc, info)
    return sorted(rows, key=lambda r: (not r["direction"], -r["score"])), error, big


def track_big(rows, records, now):
    """Log each strongest warning once per coin per day."""
    live = {r["symbol"] for r in records if r["kind"] == "big" and now - r["created"] < 86400}
    records.extend({"id": f"{int(now)}-{r['symbol']}-big", "symbol": r["symbol"], "class": "crypto", "pair": r["pair"], "kind": "big", "p": r["p"],
                    "created": int(now), "due": int(now + 86400), "entry": r["price"], "result": None} for r in rows if r["strong"] and r["symbol"] not in live)


def track(rows, records, now):
    """Log every call once per coin per day, so the live record can confirm or refute the study."""
    live = {r["symbol"] for r in records if r["kind"] == "call" and now - r["created"] < 86400}
    new = [{"id": f"{int(now)}-{r['symbol']}", "symbol": r["symbol"], "class": r["class"], "pair": r["pair"], "kind": "call", "pattern": r["pattern"],
            "direction": r["direction"], "created": int(now), "due": int(now + 86400), "entry": r["price"], "result": None}
           for r in rows if r["direction"] and r["symbol"] not in live]
    records.extend(new)
    return new
