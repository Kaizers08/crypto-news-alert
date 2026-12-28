"""Crash buy: a buy limit order far under the price of a strong, much traded coin, which only a sudden crash fills. On 1h (intraday) and on 4h (day trade).

The score uses only closed candles and fixed rules, so a late run changes nothing. The test is in tools/study_crash.mjs."""
import math
import re
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote

from .prices import BINANCE
from .util import HttpError, http_json

GAIN, ROOM, HOLD, FEE, TOP, MONTH, NEED, THROUGH = 1, 3, 12, 0.002, 20, 180, 206, 0.0005
STYLES = {"hour": {"frame": "1h", "step": 3600, "deep": 6}, "day": {"frame": "4h", "step": 14400, "deep": 4}}
SIZE = {"5m": 300, "1h": 3600, "4h": 14400}
SKIP = re.compile(r"^(USDC|TUSD|BUSD|FDUSD|DAI|SUSD|UST|USTC|EUR|GBP|AUD|AEUR|EURI|USD.*|XUSD|BFUSD|RLUSD|RWUSD|PAXG|XAUT|WBTC|WBETH|BNSOL|U|KGST|.*(UP|DOWN|BULL|BEAR))$")


def candles(s, now, get, frame, start=None):
    """Closed candles as (time, high, low, close, traded)."""
    url = f"{BINANCE}/klines?symbol={quote(s)}USDT&interval={frame}&limit={1000 if start else 500}" + (f"&startTime={int(start) * 1000}" if start else "")
    return [(k[0] // 1000, float(k[2]), float(k[3]), float(k[4]), float(k[7])) for k in get(url) if k[0] // 1000 + SIZE[frame] <= now]


def level(rows):
    """(is the last close above its MA 200, the ATR). The ATR moves by a 14th of each new candle."""
    a = 0.0
    for i in range(1, len(rows)):
        before = rows[i - 1][3]
        a += (max(rows[i][1], before) - min(rows[i][2], before) - a) / min(i, 14)
    return rows[-1][3] > sum(r[3] for r in rows[-200:]) / 200, a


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
    for style, rule in STYLES.items():
        one(book.setdefault(style, {}), style, rule, book["coins"], now, get)
    return book


def read(names, frame, now, get, start=None):
    def ask(s):
        try:
            return s, candles(s, now, get, frame, start)
        except (HttpError, ValueError, IndexError, TypeError):
            return s, []
    with ThreadPoolExecutor(8) as pool:
        return {s: r for s, r in pool.map(ask, dict.fromkeys(names)) if r}


def one(log, style, rule, coins, now, get):
    step = rule["step"]
    last = int(now) // step * step - step  # The start of the newest closed candle.
    log.setdefault("start", last + step)
    looked, held, done = log.setdefault("looked", last), log.setdefault("open", []), log.setdefault("done", [])
    if looked < last:
        data = read(["BTC", *coins], rule["frame"], now, get)
        if not data.get("BTC") or data["BTC"][-1][0] != last or len(data) < 0.8 * len({"BTC", *coins}):
            return
        for t in range(max(looked + step, last - 100 * step), last + 1, step):
            for s in coins:
                rows = data.get(s, [])
                i, k = place(rows, t), place(data["BTC"], t)
                busy = any(p["s"] == s for p in held) or any(p["s"] == s and p["result"]["time"] > t for p in done[:60])
                if busy or i < NEED or k < NEED:
                    continue
                up, a = level(rows[:i])
                entry = rows[i - 1][3] - rule["deep"] * a
                if entry > 0 and GAIN * a > FEE * entry and up and rows[i][2] <= entry * (1 - THROUGH) and level(data["BTC"][:k])[0]:
                    held.append({"s": s, "at": t, "entry": entry, "target": entry + GAIN * a, "stop": entry - ROOM * a})
            log["looked"] = t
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
        return {"start": log.get("start"), "looked": log.get("looked"), "open": log.get("open", []), "done": done[:30],
                "score": {"n": len(done), "won": sum(p["result"]["made"] > 0 for p in done), "made": round(sum(p["result"]["made"] for p in done), 5)}}
    return {"coins": book.get("coins", []), **{style: part(book.get(style, {})) for style in STYLES}}
