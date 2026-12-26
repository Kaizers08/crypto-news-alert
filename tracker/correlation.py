"""Correlation, trendline and chart data for the app."""
import math
from datetime import datetime, timezone

WINDOW = 30


def daily_returns(bars, now=None, weekdays=False):
    """{UTC date: close}; the last bar of a date wins. With `now`, only days that have ended."""
    days = ((datetime.fromtimestamp(b[0], timezone.utc).date(), b[4]) for b in bars)
    out = {d.isoformat(): v for d, v in days if not weekdays or d.weekday() < 5}
    today = datetime.fromtimestamp(now, timezone.utc).date().isoformat() if now else "9"
    return {d: v for d, v in out.items() if d < today}


def asset_closes(price, kind, now):
    """Yahoo's daily "close" of a forex pair is really the price at the start of that day, one day late.

    So markets that trade around the clock use the last hourly price of each weekday, the same moment a crypto day ends."""
    if kind in ("forex", "commodity"):
        return daily_returns(price["h"], now, weekdays=True)
    return daily_returns(price["d"], now)


def aligned(a, b):
    """Returns between consecutive dates both assets traded, so weekends line up."""
    dates = sorted(set(a) & set(b))
    return dates[1:], [math.log(a[y] / a[x]) for x, y in zip(dates, dates[1:])], [math.log(b[y] / b[x]) for x, y in zip(dates, dates[1:])]


def pearson(x, y):
    n = len(x)
    if n < 10:
        return None
    mx, my = sum(x) / n, sum(y) / n
    sxx, syy = sum((v - mx) ** 2 for v in x), sum((v - my) ** 2 for v in y)
    if sxx <= 0 or syy <= 0:
        return None
    return sum((p - mx) * (q - my) for p, q in zip(x, y)) / math.sqrt(sxx * syy)


def matrix(closes, symbols):
    out = []
    for a in symbols:
        row = []
        for b in symbols:
            _, x, y = aligned(closes[a], closes[b])
            c = 1.0 if a == b else pearson(x[-WINDOW:], y[-WINDOW:]) if len(x) >= WINDOW else None
            row.append(None if c is None else round(c, 2))
        out.append(row)
    return out


def rolling(a, b, points=90):
    dates, x, y = aligned(a, b)
    out = []
    for i in range(max(WINDOW, len(x) - points + 1), len(x) + 1):
        c = pearson(x[i - WINDOW:i], y[i - WINDOW:i])
        if c is not None:
            out.append([dates[i - 1], round(c, 3)])
    return out


def trendline(points):
    """Least-squares line through [(time, price)]: (start price, end price)."""
    n = len(points)
    if n < 2:
        return None
    t0 = points[0][0]
    xs, ys = [p[0] - t0 for p in points], [p[1] for p in points]
    mx, my = sum(xs) / n, sum(ys) / n
    sxx = sum((x - mx) ** 2 for x in xs)
    slope = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / sxx if sxx else 0
    return my + slope * (xs[0] - mx), my + slope * (xs[-1] - mx)
