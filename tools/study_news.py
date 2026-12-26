"""How hard crypto moves around the big US news: CPI, the jobs report and the Fed decision.

Writes news_events.json: the official dates up to 2027 and what happened on the past ones.
Dates: bls.gov/schedule (CPI, Employment Situation) and federalreserve.gov/monetarypolicy/fomccalendars.htm.
Compared with the same half hour on weekdays without any of the three. Run: py -m tools.study_news
"""
import json
import statistics
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
COINS, HALF, FROM = ["BTC", "ETH", "SOL"], 1800, datetime(2023, 1, 1, tzinfo=timezone.utc)
DATES = {
    "cpi": ("US CPI", (8, 30), """2023: 01-12 02-14 03-14 04-12 05-10 06-13 07-12 08-10 09-13 10-12 11-14 12-12
2024: 01-11 02-13 03-12 04-10 05-15 06-12 07-11 08-14 09-11 10-10 11-13 12-11
2025: 01-15 02-12 03-12 04-10 05-13 06-11 07-15 08-12 09-11 10-24 12-18
2026: 01-13 02-13 03-11 04-10 05-12 06-10 07-14 08-12 09-11 10-14 11-10 12-10
2027: 01-13 02-11 03-10 04-13 05-12 06-10 07-14 08-11 09-14 10-14 11-10 12-10"""),
    "jobs": ("US jobs report", (8, 30), """2023: 01-06 02-03 03-10 04-07 05-05 06-02 07-07 08-04 09-01 10-06 11-03 12-08
2024: 01-05 02-02 03-08 04-05 05-03 06-07 07-05 08-02 09-06 10-04 11-01 12-06
2025: 01-10 02-07 03-07 04-04 05-02 06-06 07-03 08-01 09-05 11-20 12-16
2026: 01-09 02-11 03-06 04-03 05-08 06-05 07-02 08-07 09-04 10-02 11-06 12-04
2027: 01-08 02-05 03-05 04-02 05-07 06-04 07-02 08-06 09-03 10-08 11-05 12-03"""),
    "fed": ("Fed rate decision", (14, 0), """2023: 02-01 03-22 05-03 06-14 07-26 09-20 11-01 12-13
2024: 01-31 03-20 05-01 06-12 07-31 09-18 11-07 12-18
2025: 01-29 03-19 05-07 06-18 07-30 09-17 10-29 12-10
2026: 01-28 03-18 04-29 06-17 07-29 09-16 10-28 12-09
2027: 01-27 03-17 04-28 06-09 07-28 09-15 10-27 11-17"""),
}


def summer(d):
    """US daylight time: from the second Sunday of March to the first Sunday of November."""
    march, november = datetime(d.year, 3, 8), datetime(d.year, 11, 1)
    return march + timedelta(days=(6 - march.weekday()) % 7) <= d < november + timedelta(days=(6 - november.weekday()) % 7)


def moment(year, day, clock):
    d = datetime.strptime(f"{year}-{day}", "%Y-%m-%d")
    return int((d + timedelta(hours=clock[0] + (4 if summer(d) else 5), minutes=clock[1])).replace(tzinfo=timezone.utc).timestamp())


def moments(kind):
    _, clock, text = DATES[kind]
    return [moment(line[:4], day, clock) for line in text.splitlines() for day in line[5:].split()]


def candles(coin):
    start, now = int(FROM.timestamp()), int(datetime.now(timezone.utc).timestamp())

    def page(t):
        url = f"https://data-api.binance.vision/api/v3/klines?symbol={coin}USDT&interval=30m&limit=1000&startTime={t * 1000}"
        with urllib.request.urlopen(url, timeout=30) as r:
            return json.load(r)
    with ThreadPoolExecutor(4) as pool:
        pages = pool.map(page, range(start, now, 1000 * HALF))
        return {r[0] // 1000: tuple(map(float, r[1:5])) for p in pages for r in p if r[6] / 1000 < now}


def swing(bars, t, n):
    """High to low over n half hours, as a share of the price at the start."""
    rows = [bars.get(t + i * HALF) for i in range(n)]
    return None if None in rows else (max(r[1] for r in rows) - min(r[2] for r in rows)) / rows[0][0]


def study():
    all_days = {datetime.fromtimestamp(t, timezone.utc).date() for k in DATES for t in moments(k)}
    data = {c: candles(c) for c in COINS}
    last = max(data["BTC"])
    out = {"made": datetime.now(timezone.utc).strftime("%Y-%m-%d"), "since": FROM.year, "kinds": {}, "events": []}
    for kind, (name, clock, _) in DATES.items():
        past = [t for t in moments(kind) if t + 26 * 3600 < last]
        plain, d = [], datetime(FROM.year, 1, 2)
        while d.timestamp() < last - 86400:
            if d.weekday() < 5 and d.date() not in all_days:
                plain.append(moment(d.year, d.strftime("%m-%d"), clock))
            d += timedelta(days=1)
        row = {"name": name, "n": len(past), "coins": {}, "hours": []}
        for c, bars in data.items():
            hit, usual = ([x for x in (swing(bars, t, 2) for t in ts) if x is not None] for ts in (past, plain))
            m, u = statistics.median(hit), statistics.median(usual)
            row["coins"][c] = {"move": round(m, 4), "usual": round(u, 4), "times": round(m / u, 2), "above": round(sum(x > u for x in hit) / len(hit), 3), "worst": round(max(hit), 4)}
        for i in range(-4, 13):  # Half hours before and after, to see how long it lasts.
            hit, usual = ([x for x in (swing(data["BTC"], t + i * HALF, 1) for t in ts) if x is not None] for ts in (past, plain))
            row["hours"].append([i * 30, round(statistics.median(hit) / statistics.median(usual), 2)])
        # Over when a half hour is less than 1.25 times its usual size. Fixed before looking at the results of a new run.
        row["calm"] = next((i for i, x in row["hours"] if i >= 0 and x < 1.25), 390)
        out["kinds"][kind] = row
        out["events"] += [[t, kind] for t in moments(kind) if t > last - 7 * 86400]
    out["events"].sort()
    return out


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    result = study()
    (ROOT / "news_events.json").write_text(json.dumps(result, indent=1) + "\n", encoding="utf-8")
    for k, r in result["kinds"].items():
        print(k, r["n"], json.dumps(r["coins"]), r["hours"])
    print(result["events"][:6], len(result["events"]))
