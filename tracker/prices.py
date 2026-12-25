"""Hourly and daily prices. Bars are (open_time, open, high, low, close, volume)."""
from bisect import bisect_left
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote

from .util import HttpError, http_json

BINANCE = "https://data-api.binance.vision/api/v3"
COINBASE = "https://api.exchange.coinbase.com"
YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart"
STEP = {"1h": 3600, "1d": 86400}


def binance(symbol, interval="1h", limit=1000, get=http_json, start=None):
    url = f"{BINANCE}/klines?symbol={quote(symbol)}&interval={interval}&limit={limit}"
    if start:
        url += f"&startTime={int(start * 1000)}"
    # Field 7 is volume in USDT, which is comparable between coins.
    return [(r[0] // 1000, float(r[1]), float(r[2]), float(r[3]), float(r[4]), float(r[7])) for r in get(url)]


def coinbase(product, interval="1h", get=http_json):
    rows = get(f"{COINBASE}/products/{quote(product)}/candles?granularity={STEP[interval]}")
    return sorted((int(t), float(o), float(h), float(l), float(c), float(v) * float(c)) for t, l, h, o, c, v in rows)


def yahoo(symbol, interval="1h", get=http_json, span=None):
    span = span or ("3mo" if interval == "1h" else "1y")
    data = get(f"{YAHOO}/{quote(symbol)}?interval={interval}&range={span}")
    try:
        res = data["chart"]["result"][0]
        q = res["indicators"]["quote"][0]
        rows = zip(res["timestamp"], q["open"], q["high"], q["low"], q["close"], q["volume"])
    except (KeyError, IndexError, TypeError):
        raise HttpError(0, "Yahoo: unexpected response") from None
    return [(int(t), o, h, l, c, float(v or 0)) for t, o, h, l, c, v in rows if None not in (o, h, l, c)]


def fetch_asset(asset, interval="1h", get=http_json):
    """Return (bars, provider). Raises HttpError when every provider fails."""
    if "yahoo" in asset:
        bars, provider = yahoo(asset["yahoo"], interval, get), "Yahoo Finance"
    else:
        try:
            bars, provider = binance(asset["binance"], interval, 1000 if interval == "1h" else 365, get), "Binance"
        except (HttpError, ValueError, IndexError, TypeError):
            bars, provider = coinbase(asset["coinbase"], interval, get), "Coinbase"
    if not bars:
        raise HttpError(0, "no price data")
    return bars, provider


def fetch_many(assets, now, get=http_json):
    """{symbol: {'h': hourly, 'd': daily, 'provider', 'stale'}}; failed assets are left out."""
    def one(a):
        try:
            hourly, provider = fetch_asset(a, "1h", get)
            daily, _ = fetch_asset(a, "1d", get)
        except (HttpError, ValueError, TypeError) as e:
            return a["symbol"], None, str(e)[:100]
        # Crypto never closes. Other markets can be shut for a long weekend.
        limit = 2 * 3600 if a["class"] == "crypto" else 5 * 86400
        return a["symbol"], {"h": hourly, "d": daily, "provider": provider,
                             "stale": now - hourly[-1][0] > limit}, None

    with ThreadPoolExecutor(8) as pool:
        rows = list(pool.map(one, assets))
    return {s: p for s, p, _ in rows if p}, {s: e for s, p, e in rows if not p}


def closed(bars, now, step=3600):
    """Only bars that had finished by `now`. This is what keeps future data out of signals."""
    return bars[: bisect_left(bars, now - step + 1, key=lambda b: b[0])]


def price_at_or_after(bars, ts):
    """Open of the first bar starting at or after ts, as (time, price), or None."""
    i = bisect_left(bars, ts, key=lambda b: b[0])
    return (bars[i][0], bars[i][1]) if i < len(bars) else None


def last_price(bars, now):
    past = [b for b in bars[-50:] if b[0] <= now]
    return past[-1][4] if past else None
