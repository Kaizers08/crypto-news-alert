"""Market gauges for the Correlation page that are not assets of their own: USDT.D, BTC.D, all altcoins, Nasdaq, DXY and VIX.

Only finished UTC days are used, saved as {symbol: {date: value}}."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

from . import correlation, prices
from .dominance import API
from .util import HttpError, http_json

AGAIN, DAYS, OLD = 3 * 3600, 90, 5 * 86400
YAHOO = {"NASDAQ": "^IXIC", "DXY": "DX-Y.NYB", "VIX": "^VIX"}
ERRORS = (HttpError, KeyError, TypeError, ValueError, IndexError, ZeroDivisionError)


def day(t):
    return datetime.fromtimestamp(t, timezone.utc).date().isoformat()


def shares(size, closes, usdt):
    """Daily USDT.D, BTC.D and altcoin value. closes: {coin: {date: close}}, usdt: [(time, market value)] with the newest last."""
    at_close = {day(t - 3600): cap for t, cap in usdt if t % 86400 < 600}  # The value at midnight belongs to the day that just ended.
    dates = sorted(set(closes["BTC"]) & set(at_close))
    units = dict(size["coins"])
    full = [s for s in units if s in closes and all(d in closes[s] for d in dates)]
    alts = {d: sum(units[s] * closes[s][d] for s in full) for d in dates}
    # Coins without full history are taken to move like the other altcoins.
    now = sum(units[s] * closes[s][dates[-1]] for s in units if s in closes and dates[-1] in closes[s]) + size["rest"]
    grow = now / alts[dates[-1]]
    still = size["stable"] - usdt[-1][1]
    out = {"USDT.D": {}, "BTC.D": {}, "ALTS": {}}
    for d in dates:
        btc, rest = size["btc"] * closes["BTC"][d], alts[d] * grow
        total = btc + rest + still + at_close[d]
        for name, v in (("USDT.D", at_close[d] / total), ("BTC.D", btc / total), ("ALTS", rest)):
            out[name][d] = float(f"{v:.7g}")
    return out


def coins(size, now, get):
    def one(s):
        try:
            return s, correlation.daily_returns(prices.binance(f"{s}USDT", "1d", DAYS, get), now)
        except ERRORS:
            return s, {}
    with ThreadPoolExecutor(8) as pool:
        closes = {s: c for s, c in pool.map(one, ["BTC", *(s for s, _ in size["coins"])]) if c}
    if len(closes) < 0.8 * (len(size["coins"]) + 1):
        raise ValueError("too few coins")
    usdt = get(f"{API}/coins/tether/market_chart?vs_currency=usd&days={DAYS}&interval=daily")["market_caps"]
    return shares(size, closes, [(t / 1000, cap) for t, cap in usdt if cap])


def refresh(state, now, get=http_json):
    """Every 3 hours and after each midnight UTC. What cannot be read keeps its saved days, until they are too old to use."""
    saved = state.get("market") or {"at": 0, "closes": {}}
    if now - saved["at"] >= AGAIN or day(saved["at"]) != day(now):
        closes, failed = dict(saved["closes"]), False
        if state.get("dominance"):
            try:
                closes.update(coins(state["dominance"], now, get))
            except ERRORS:
                failed = True
        for name, ticker in YAHOO.items():
            try:
                hourly = name == "DXY"  # It trades around the clock, like forex.
                rows = correlation.daily_returns(prices.yahoo(ticker, "1h" if hourly else "1d", get, "3mo" if hourly else "6mo"), now, weekdays=True)
                closes[name] = {d: rows[d] for d in sorted(rows)[-DAYS:]} or closes.get(name, {})
            except ERRORS:
                failed = True
        saved = {"at": saved["at"] if failed else int(now), "closes": closes}
        state["market"] = saved
    return {s: c for s, c in saved["closes"].items() if c and max(c) >= day(now - OLD)}
