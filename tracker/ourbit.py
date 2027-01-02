"""The candles of Ourbit futures. Ourbit does not let websites read them, so the tracker copies those of the large coins for the app.

They only go to the published site, not into the repository. Each run reads the last published copy and asks Ourbit for the newest 1h candles only.
Run directly to make the files here: python -m tracker.ourbit"""
import os
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor

from .exchanges import bare
from .util import ROOT, HttpError, http_json, save

API = "https://futures.ourbit.com/api/v1/contract"
OUT = ROOT / "site" / "data" / "ourbit"
HOUR, DAY, WEEK, MONDAY = 3600, 86400, 604800, 345600
FRAMES = {"1h": HOUR, "2h": 2 * HOUR, "3h": 3 * HOUR, "4h": 4 * HOUR, "8h": 8 * HOUR, "1d": DAY, "1w": WEEK}
WHOLE = {"1h": "Min60", "4h": "Hour4", "1d": "Day1"}  # Read for a coin that is new here. The others are joined from these.
FROM = {"2h": "1h", "3h": "1h", "8h": "4h", "1w": "1d"}
KEEP, MOST, GAP = 500, 2000, 0.13  # Candles kept, candles in one answer, seconds between two requests (Ourbit allows about 10 a second).


def start_of(t, step):
    return (t - MONDAY) // step * step + MONDAY if step == WEEK else t // step * step


def join(rows, step):
    """Small candles to larger ones. A candle is [time, high, low, close, open]. A first candle that is cut in half is left out."""
    out = []
    for t, high, low, close, first in rows:
        at = start_of(t, step)
        if out and out[-1][0] == at:
            b = out[-1]
            b[1], b[2], b[3] = max(b[1], high), min(b[2], low), close
        elif out or at == t:
            out.append([at, high, low, close, first])
    return out


def whole(rows, step):
    """Fill hours without a trade with the last close, so that only the first time has to be saved."""
    out = []
    for r in rows:
        while out and out[-1][0] + step < r[0]:
            c = out[-1][3]
            out.append([out[-1][0] + step, c, c, c, c])
        out.append(list(r))
    return out


def pack(rows, at):
    return [int(at), rows[0][0], [v for r in rows for v in r[1:]]]


def unpack(coin, step):
    _, first, flat = coin
    return [[first + i // 4 * step, *flat[i:i + 4]] for i in range(0, len(flat), 4)]


def grow(old, fresh):
    """old: the candles of each timeframe. fresh: 1h candles from the start of a day. Every candle from that day on is made again."""
    day, out = fresh[0][0], {}
    for f, step in FRAMES.items():
        if f == "1w":
            week = start_of(day, WEEK)
            out[f] = [r for r in old[f] if r[0] < week] + join([r for r in out["1d"] if r[0] >= week], step)
        else:
            out[f] = [r for r in old[f] if r[0] < day] + join(fresh, step)
        out[f] = whole(out[f], step)[-KEEP:]
    return out


_turn = threading.Lock()


def candles(symbol, interval, start, get=http_json):
    for attempt in range(3):
        with _turn:
            time.sleep(GAP)
        r = get(f"{API}/kline/{symbol}?interval={interval}&start={int(start)}")
        if r.get("code") == 510 and attempt < 2:  # Too many requests.
            time.sleep(2 + attempt)
            continue
        if not r.get("success"):
            raise HttpError(0, "Ourbit refused")
        d = r["data"]
        rows = sorted([int(t), float(h), float(low), float(c), float(o)] for t, h, low, c, o in zip(d["time"], d["high"], d["low"], d["close"], d["open"]))
        return [r for r in rows if min(r[1:]) > 0]


def read_coin(symbol, saved, now, get=http_json):
    """The candles of one coin on every timeframe. saved: the last published copy, or None."""
    if saved:
        old = {f: unpack(saved[f], step) for f, step in FRAMES.items()}
        day = old["1h"][-1][0] // DAY * DAY
        if (now - day) / HOUR < MOST - 50:
            fresh = candles(symbol, "Min60", day, get)
            if fresh and fresh[0][0] == day:
                return grow(old, fresh)
    made = {f: candles(symbol, name, now - FRAMES[f] * (MOST - 1), get) for f, name in WHOLE.items()}
    if not all(made.values()):
        raise HttpError(0, "no candles")
    for f, small in FROM.items():
        made[f] = join(made[small], FRAMES[f])
    return {f: whole(made[f], step)[-KEEP:] for f, step in FRAMES.items()}


def large_coins():
    """The same coins as the setups of the app."""
    text = (ROOT / "site" / "setup_tests.js").read_text("utf-8")
    return set(re.findall(r'"([^"]+)"', re.search(r"SETUP_COINS = new Set\(\[(.*?)\]\)", text)[1]))


def published():
    repo = os.environ.get("GITHUB_REPOSITORY", "")
    if "/" not in repo:
        return {}
    owner, name = repo.split("/")
    out = {}
    for f in FRAMES:
        try:
            out[f] = http_json(f"https://{owner.lower()}.github.io/{name}/data/ourbit/{f}.json")["coins"]
        except (HttpError, KeyError, TypeError):
            return {}  # All of them or none, so that the timeframes always agree.
    return out


def refresh(now, old=None, get=http_json, out=OUT):
    old = published() if old is None else old
    saved = {s: {f: old[f][s] for f in FRAMES} for s in old.get("1h", {}) if all(s in old.get(f, {}) for f in FRAMES)}
    coins, failed = dict(saved), []
    try:
        wanted = large_coins()
        names = [r["symbol"] for r in get(f"{API}/ticker")["data"] if r["symbol"].endswith("_USDT")]
        names = [s for s in names if s[:-5].upper() in wanted or bare(s[:-5].upper())[0] in wanted]
        coins = {s: saved[s] for s in names if s in saved}

        def one(s):
            at = time.time()
            try:
                made = read_coin(s, saved.get(s), now, get)
                return s, {f: pack(made[f], at) for f in FRAMES}
            except Exception as e:  # The last copy of this coin stays.
                failed.append(f"{s} {type(e).__name__}")
                return s, None
        with ThreadPoolExecutor(4) as pool:
            coins.update({s: made for s, made in pool.map(one, names) if made})
    except (HttpError, KeyError, TypeError) as e:
        failed.append(str(e))
    if coins:
        for f, step in FRAMES.items():
            save(out / f"{f}.json", {"step": step, "coins": {s: c[f] for s, c in coins.items()}}, compact=True)
    print(f"Ourbit candles: {len(coins)} coins, {len(saved)} known before, {len(failed)} failed{': ' + ', '.join(failed[:5]) if failed else ''}.")


if __name__ == "__main__":
    refresh(time.time())
