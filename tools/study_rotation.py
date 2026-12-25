"""Does a category that money seems to move into keep beating the others the next day?

Uses hourly Binance spot candles and today's category lists, with the same rule as the app's Category rotation view.
Run: python -m tools.study_rotation   (needs numpy, writes rotation_stats.json)"""
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote

import numpy as np

from tracker.categories import FILE, LISTS, live_prices
from tracker.util import ROOT, day, http_json, load, save

DAYS = 330
END = int(time.time()) // 86400 * 86400
HOURS = DAYS * 24


def candles(sym):
    out = np.full((HOURS, 3), np.nan)  # close, traded, bought
    start = END - HOURS * 3600
    for page in range(0, HOURS, 1000):
        for r in http_json(f"https://data-api.binance.vision/api/v3/klines?symbol={quote(sym)}USDT&interval=1h&limit=1000&startTime={(start + page * 3600) * 1000}&endTime={END * 1000 - 1}"):
            i = (r[0] // 1000 - start) // 3600
            if 0 <= i < HOURS:
                out[i] = float(r[4]), float(r[7]), float(r[10])
    return out


def typical(v):
    """The app's number: the average without the top and bottom tenth."""
    v, k = np.sort(v), 0 if len(v) < 4 else max(1, len(v) // 10)
    return v[k:len(v) - k].mean()


def main():
    lists, live = load(FILE, {})["coins"], live_prices()
    skip = set(load(ROOT / "config.json", {})["radar"]["exclude_bases"])
    rows = http_json("https://data-api.binance.vision/api/v3/ticker/24hr?type=MINI")
    traded = {r["symbol"][:-4]: float(r["quoteVolume"]) for r in rows if r["symbol"].endswith("USDT")}
    syms = sorted((s for s in live if s not in skip and s not in lists["stock"]), key=lambda s: -traded[s])[:400]
    keep = ROOT / ".cache" / f"rotation-{day(END)}.npz"
    if keep.exists():
        saved = np.load(keep)
        syms, data = [str(s) for s in saved["syms"]], saved["data"]
    else:
        with ThreadPoolExecutor(16) as pool:
            data = np.stack(list(pool.map(candles, syms)))
        keep.parent.mkdir(exist_ok=True)
        np.savez_compressed(keep, syms=np.array(syms), data=data)
    close, vol, buy = data[..., 0], np.nan_to_num(data[..., 1]), np.nan_to_num(data[..., 2])
    at = {s: i for i, s in enumerate(syms)}
    groups = {"BTC": [at["BTC"]], "ETH": [at["ETH"]], "Altcoins": [i for s, i in at.items() if s not in ("BTC", "ETH")]}
    groups.update({LISTS[k][1]: [at[s] for s in lists[k] if s in at] for k in LISTS if lists.get(k)})
    found = []  # day, name, kind, next day against the average line, next day itself
    for t in range(48, HOURS - 24, 24):  # Decide at hour t, using only candles before it.
        now, past, later = close[:, t - 1], close[:, t - 25], close[:, t + 23]
        good = np.isfinite(now) & np.isfinite(past) & np.isfinite(later)
        v24, late = vol[:, t - 24:t].sum(1), vol[:, t - 6:t].sum(1)
        line = {}
        for name, ids in groups.items():
            ids = sorted((i for i in ids if good[i]), key=lambda i: -v24[i])
            if not ids:
                continue
            line[name] = (typical(now[ids] / past[ids] - 1), 2 * buy[ids, t - 24:t].sum() / v24[ids].sum() - 1, typical(later[ids] / now[ids] - 1), ids)
        used = sorted({i for x in line.values() for i in x[3]})
        early_all, late_all = (v24 - late)[used].sum(), late[used].sum()
        mean, after = np.mean([x[0] for x in line.values()]), np.mean([x[2] for x in line.values()])
        for name, (v, net, nxt, ids) in line.items():
            share = late[ids].sum() / late_all / ((v24 - late)[ids].sum() / early_all) - 1
            kind = "into" if v > mean and net > 0 and share > 0 else "out" if v < mean and net < 0 else "other"
            found.append((t // 24, name, kind, nxt - after, nxt, v > mean))
    def score(rows):
        r = np.array([x[3] for x in rows])
        by = {}
        for x in rows:
            by.setdefault(x[0], []).append(x[3])
        d = np.array([np.mean(x) for x in by.values()])  # Categories overlap, so days are the independent cases.
        return {"cases": len(r), "days": len(d), "ahead": round(float((r > 0).mean()), 3), "gap": round(float(d.mean()), 5), "t": round(float(d.mean() / d.std(ddof=1) * len(d) ** .5), 2)}
    half = DAYS // 2
    out = {"made": day(time.time()), "tested_days": DAYS, "coins": len(syms)}
    for kind in ("into", "out"):
        rows = [x for x in found if x[2] == kind]
        out[kind] = {**score(rows), "first": score([x for x in rows if x[0] < half]), "second": score([x for x in rows if x[0] >= half])}
    out["stronger"] = score([x for x in found if x[5]])
    out["all_ahead"] = round(float(np.mean([x[3] > 0 for x in found])), 3)
    save(ROOT / "rotation_stats.json", out)
    for k, v in out.items():
        print(k, v)


if __name__ == "__main__":
    main()
