"""Crash buy: a buy limit order far under the price of a strong, much traded coin, which only a sudden crash fills. On 1h (intraday) and on 4h (day trade).
Panic buy: the same idea, but the order waits far under the lowest price of the last candles. On 15m (scalp) in a rising market, on 2h (intraday) and 4h (day trade) in a falling one.

An order (a bid) keeps its price until it is bought, until the trend ends, or until the price that the rule gives now is more than 1 ATR away from it.

The score uses only closed candles and fixed rules, so a late run changes nothing. The test is in tools/study_crash.mjs."""
import math
import re
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote

from .prices import BINANCE
from .util import HttpError, http_json

HOLD, FEE, TOP, MONTH, NEED, THROUGH = 12, 0.002, 20, 180, 206, 0.0005
# low: the order waits under the lowest price of so many candles, not under the last close. trend: the coin and Bitcoin against their MA 200, on the same candles or on 4h.
STYLES = {
    "hour": {"frame": "1h", "step": 3600, "low": 0, "deep": 6, "gain": 1, "room": 3, "trend": "own"},
    "day": {"frame": "4h", "step": 14400, "low": 0, "deep": 4, "gain": 1, "room": 3, "trend": "own"},
    "panic15": {"frame": "15m", "step": 900, "low": 24, "deep": 10, "gain": 2, "room": 6, "trend": "up"},
    "panic2h": {"frame": "2h", "step": 7200, "low": 96, "deep": 3, "gain": 1, "room": 6, "trend": "down"},
    "panic4h": {"frame": "4h", "step": 14400, "low": 24, "deep": 3, "gain": 1, "room": 6, "trend": "down"},
}
SIZE = {"5m": 300, "15m": 900, "1h": 3600, "2h": 7200, "4h": 14400}
SKIP = re.compile(r"^(USDC|TUSD|BUSD|FDUSD|DAI|SUSD|UST|USTC|EUR|GBP|AUD|AEUR|EURI|USD.*|XUSD|BFUSD|RLUSD|RWUSD|PAXG|XAUT|WBTC|WBETH|BNSOL|U|KGST|.*(UP|DOWN|BULL|BEAR))$")


def candles(s, now, get, frame, start=None):
    """Closed candles as (time, high, low, close, traded)."""
    url = f"{BINANCE}/klines?symbol={quote(s)}USDT&interval={frame}&limit={1000 if start else 500}" + (f"&startTime={int(start) * 1000}" if start else "")
    return [(k[0] // 1000, float(k[2]), float(k[3]), float(k[4]), float(k[7])) for k in get(url) if k[0] // 1000 + SIZE[frame] <= now]


def levels(rows):
    """For each candle: (did it close above its MA 200, the ATR). The ATR moves by a 14th of each new candle."""
    a, total, out = 0.0, 0.0, []
    for i, r in enumerate(rows):
        if i:
            before = rows[i - 1][3]
            a += (max(r[1], before) - min(r[2], before) - a) / min(i, 14)
        total += r[3] - (rows[i - 200][3] if i >= 200 else 0)
        out.append((r[3] > total / 200, a))
    return out


def fresh(rows, i, a, rule):
    """The order that the rule gives for candle i, with only the candles before it."""
    base = min(r[2] for r in rows[i - rule["low"]:i]) if rule["low"] else rows[i - 1][3]
    entry = base - rule["deep"] * a
    return {"at": rows[i][0], "base": base, "atr": a, "entry": entry, "target": entry + rule["gain"] * a, "stop": entry - rule["room"] * a}


def follow(p, style, rows):
    """Marks an open trade with 5m candles, which show what came first. The order was bought inside the candle that starts at p['at']."""
    size = STYLES[style]["step"]
    for t, high, low, close, _ in rows:
        if t < p["at"]:
            continue
        if "bought" not in p:
            if t >= p["at"] + size:
                return "gone"
            if low <= p["entry"] * (1 - THROUGH):
                p["bought"] = t
            else:
                continue
        elif t > p["bought"] and high >= p["target"] * (1 + THROUGH):
            return close_at(p, p["target"], "target", t + 300)
        if (t + 300 - p["at"]) % size == 0 and close < p["stop"]:
            return close_at(p, close, "stop", t + 300)
        if t + 300 >= p["at"] + HOLD * size:
            return close_at(p, close, "time", t + 300)
    return "open" if "bought" in p else "waiting"


def close_at(p, price, how, t):
    p["result"] = {"how": how, "exit": price, "made": round(price / p["entry"] - 1 - FEE, 5), "time": t}
    return "done"


def run(book, now, get=http_json):
    """Works through every candle that closed since the last run, with only what was known when each order was placed. The book is changed in place."""
    if "looked" in book:  # The first version had only the 4h orders.
        book["day"] = {k: book.pop(k) for k in ("start", "looked", "open", "done") if k in book}
        book["day"].update(looked=book["day"]["looked"] - 14400, open=[p for p in book["day"].get("open", []) if p.get("filled")])
    day = int(now) // 86400
    if book.get("listed") != day:
        tickers = [t for t in get(f"{BINANCE}/ticker/24hr") if t["symbol"].endswith("USDT") and not SKIP.match(t["symbol"][:-4]) and float(t["quoteVolume"]) > 0]
        names = [t["symbol"][:-4] for t in sorted(tickers, key=lambda t: -float(t["quoteVolume"]))[:60]]
        data = read(names, "4h", now, get)
        if len(data) < 0.8 * len(names):
            return book  # Tried again on the next run.
        ready = [s for s, r in data.items() if len(r) >= NEED]
        book.update(coins=sorted(ready, key=lambda s: -math.fsum(r[4] for r in data[s][-MONTH:]))[:TOP], listed=day)
    kept = {}  # Each kind of candle is loaded once in a run.

    def rows_of(frame):
        if frame not in kept:
            kept[frame] = read(["BTC", *book["coins"]], frame, now, get)
        return kept[frame]
    for style, rule in STYLES.items():
        one(book.setdefault(style, {}), style, rule, book["coins"], now, get, rows_of)
    return book


def read(names, frame, now, get, start=None):
    def ask(s):
        try:
            return s, candles(s, now, get, frame, start)
        except (HttpError, ValueError, IndexError, TypeError):
            return s, []
    with ThreadPoolExecutor(8) as pool:
        return {s: r for s, r in pool.map(ask, dict.fromkeys(names)) if r}


def above(rows, t):
    """Was the last 4h candle that closed before t above its MA 200? None when that is not known."""
    i = place(rows, t // 14400 * 14400 - 14400)
    return rows[i][3] > sum(r[3] for r in rows[i - 199:i + 1]) / 200 if i >= 199 else None


def one(log, style, rule, coins, now, get, rows_of):
    step = rule["step"]
    last = int(now) // step * step - step  # The start of the newest closed candle.
    log.setdefault("start", last + step)
    looked, held, done = log.setdefault("looked", last), log.setdefault("open", []), log.setdefault("done", [])
    if looked < last or "bids" not in log:
        data, big = rows_of(rule["frame"]), rows_of("4h") if rule["trend"] != "own" else {}
        if big and (not big.get("BTC") or big["BTC"][-1][0] != int(now) // 14400 * 14400 - 14400):
            return
        if not data.get("BTC") or data["BTC"][-1][0] != last or len(data) < 0.8 * len({"BTC", *coins}):
            return
        bids, seen = log.get("bids"), {s: levels(r) for s, r in data.items()}
        begin = max(looked + step, last - 100 * step)
        if bids is None or begin > looked + step:  # Without known orders, they are found again from the older candles.
            bids, begin = {}, last - 280 * step
        for s in [s for s in bids if s not in coins]:
            del bids[s]
        for t in range(begin, last + 1, step):
            for s in coins:
                rows = data.get(s, [])
                i, k = place(rows, t), place(data["BTC"], t)
                busy = any(p["s"] == s for p in held) or any(p["s"] == s and p["result"]["time"] > t for p in done[:60])
                if busy or i < NEED or k < NEED:
                    bids.pop(s, None)
                    continue
                up, a = seen[s][i - 1]
                if not ((up and seen["BTC"][k - 1][0]) if rule["trend"] == "own" else above(big.get(s, []), t) is above(big["BTC"], t) is (rule["trend"] == "up")):
                    bids.pop(s, None)
                    continue
                bid, new = bids.get(s), fresh(rows, i, a, rule)
                if bid is None or abs(new["entry"] - bid["entry"]) > bid["atr"]:
                    bids.pop(s, None)
                    if new["entry"] <= 0 or rule["gain"] * a <= FEE * new["entry"]:
                        continue
                    bid = bids[s] = new
                if rows[i][2] <= bid["entry"] * (1 - THROUGH):
                    del bids[s]
                    if t > looked:
                        held.append({"s": s, **bid, "at": t, "placed": bid["at"]})
        log["bids"], log["looked"] = bids, last
    for p in list(held):
        try:
            how = follow(p, style, candles(p["s"], now, get, "5m", p["at"]))
        except (HttpError, ValueError, IndexError, TypeError):
            continue
        if how in ("done", "gone"):
            held.remove(p)
        if how == "done":
            done.insert(0, p)
    del done[300:]


def place(rows, t):
    """Where the candle that starts at t is, or -1."""
    i = len(rows) - 1 - (rows[-1][0] - t) // (rows[-1][0] - rows[-2][0]) if len(rows) > 1 else -1
    return i if 0 <= i < len(rows) and rows[i][0] == t else -1


def view(book):
    def part(log):
        done = log.get("done", [])
        return {"start": log.get("start"), "looked": log.get("looked"), "open": log.get("open", []), "bids": log.get("bids", {}), "done": done[:30],
                "score": {"n": len(done), "won": sum(p["result"]["made"] > 0 for p in done), "made": round(sum(p["result"]["made"] for p in done), 5)}}
    return {"coins": book.get("coins", []), **{style: part(book.get(style, {})) for style in STYLES}}
