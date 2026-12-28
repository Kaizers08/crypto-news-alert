"""Crash buy: a buy limit order 4 ATR under the price of a strong, much traded coin, which only a sudden crash fills.

The orders are saved before the candle that can fill them, and marked later, so the score is honest. The test is in tools/study_dips.mjs."""
import math
import re
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote

from .prices import BINANCE
from .util import HttpError, http_json

STEP, DEEP, GAIN, ROOM, HOLD, FEE, TOP, MONTH, NEED = 14400, 4, 1, 3, 12, 0.002, 20, 180, 206
SKIP = re.compile(r"^(USDC|TUSD|BUSD|FDUSD|DAI|SUSD|UST|USTC|EUR|GBP|AUD|AEUR|EURI|USD.*|XUSD|BFUSD|RLUSD|RWUSD|PAXG|XAUT|WBTC|WBETH|BNSOL|U|KGST|.*(UP|DOWN|BULL|BEAR))$")


def candles(s, now, get):
    """Closed 4h candles as (time, high, low, close, traded)."""
    return [(k[0] // 1000, float(k[2]), float(k[3]), float(k[4]), float(k[7])) for k in get(f"{BINANCE}/klines?symbol={quote(s)}USDT&interval=4h&limit=500") if k[0] // 1000 + STEP <= now]


def level(rows):
    """(is the last close above its MA 200, the ATR). The ATR moves by a 14th of each new candle."""
    a = 0.0
    for i in range(1, len(rows)):
        before = rows[i - 1][3]
        a += (max(rows[i][1], before) - min(rows[i][2], before) - a) / min(i, 14)
    return rows[-1][3] > sum(r[3] for r in rows[-200:]) / 200, a


def follow(p, rows):
    """Marks an order or an open trade with the closed candles. Gives 'gone' for an order that was not filled."""
    for t, high, low, close, _ in rows:
        if t < p["at"] or t <= p.get("seen", -1):
            continue
        p["seen"] = t
        if t == p["at"]:
            if low > p["entry"]:
                return "gone"
            p["filled"] = True
        elif high >= p["target"]:  # Never in the candle that filled the order, where nobody knows which came first.
            return close_at(p, p["target"], "target", t)
        if close < p["stop"]:
            return close_at(p, close, "stop", t)
        if t >= p["at"] + (HOLD - 1) * STEP:
            return close_at(p, close, "time", t)
    return "open" if p.get("filled") else "waiting"


def close_at(p, price, how, t):
    p["result"] = {"how": how, "exit": price, "made": round(price / p["entry"] - 1 - FEE, 5), "time": t + STEP}
    return "done"


def run(book, now, get=http_json):
    """Once per closed 4h candle. The book is changed in place."""
    last = int(now) // STEP * STEP
    book.setdefault("start", last)
    if book.get("looked", 0) >= last:
        return book
    list_ = [t for t in get(f"{BINANCE}/ticker/24hr") if t["symbol"].endswith("USDT") and not SKIP.match(t["symbol"][:-4]) and float(t["quoteVolume"]) > 0]
    names = [t["symbol"][:-4] for t in sorted(list_, key=lambda t: -float(t["quoteVolume"]))[:60]]
    held = [p["s"] for p in book.get("open", [])]

    def one(s):
        try:
            return s, candles(s, now, get)
        except (HttpError, ValueError, IndexError, TypeError):
            return s, []
    with ThreadPoolExecutor(8) as pool:
        data = dict(pool.map(one, dict.fromkeys(["BTC", *held, *names])))
    if len(data["BTC"]) < NEED or data["BTC"][-1][0] != last - STEP or sum(1 for r in data.values() if r) < 0.8 * len(data):
        return book  # Tried again on the next run.
    still, done = [], book.setdefault("done", [])
    for p in book.get("open", []):
        how = follow(p, data[p["s"]]) if data[p["s"]] else "open"
        if how == "done":
            done.insert(0, p)
        elif how != "gone":
            still.append(p)
    del done[300:]
    ready = [s for s, r in data.items() if len(r) >= NEED and r[-1][0] == last - STEP]
    top = sorted(ready, key=lambda s: -math.fsum(r[4] for r in data[s][-MONTH:]))[:TOP]
    busy = {p["s"] for p in still}
    if now - last <= 3600 and level(data["BTC"])[0]:  # Later than that is not a fair order.
        for s in top:
            up, a = level(data[s])
            entry = data[s][-1][3] - DEEP * a
            if up and entry > 0 and s not in busy:
                still.append({"s": s, "at": last, "entry": entry, "target": entry + GAIN * a, "stop": entry - ROOM * a})
    book.update(open=still, looked=last, coins=top)
    return book


def view(book):
    done = book.get("done", [])
    return {"start": book.get("start"), "looked": book.get("looked"), "coins": book.get("coins", []), "open": [p for p in book.get("open", []) if p.get("filled")], "done": done[:30],
            "score": {"n": len(done), "won": sum(p["result"]["made"] > 0 for p in done), "made": round(sum(p["result"]["made"] for p in done), 5)}}
