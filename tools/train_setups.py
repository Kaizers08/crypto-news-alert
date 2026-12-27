"""Trains a model on every setup, for each timeframe, to tell the setups that reach their target from those that do not.

A setup wins when the price goes 2 ATR its way before it goes 2 ATR against it, within 24 candles. The rules to pass were fixed before the first run:
  grade: the best fifth wins at least 4 points more often than the weakest half, t of 3 or more, and in both halves of the test
  money: the best fifth makes money after 0.2% fees, t of 3 or more, and in both halves of the test
Each model is tested twice: on later candles while it is trained step by step, and then, unchanged, on older candles it has never seen.
3h and 4h are also trained with a target of 4 ATR, the same stop of 2 ATR and 48 candles ("wide"), where a third of the setups must win to break even.
A timeframe passes only if it passes both tests. 1d has no older candles, so it can only be shown as not confirmed.
The model reads what the whole app knows: the setups and indicators, volume, the larger trend, Bitcoin, the pulse, the other coins, BTC dominance, funding, open interest, the long/short ratios, the hour, and the big US news.

Run: py -m tools.train_setups [timeframes]   (needs node; about 2 GB of candles are kept in .cache/train; the training itself is in train_setups.mjs)"""
import gzip
import http.client
import io
import json
import math
import subprocess
import sys
import threading
import time
import urllib.parse
import urllib.request
import zipfile
from array import array
from bisect import bisect_right
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone

from tracker import reader
from tracker.dominance import refresh
from tracker.util import ROOT, day, save

HOME = ROOT / ".cache" / "train"
AHEAD, REACH, NONE = 24, 2.0, reader.NONE
FRAMES = {"1m": ("1m", 1), "3m": ("1m", 3), "5m": ("5m", 1), "15m": ("15m", 1), "30m": ("15m", 2), "45m": ("15m", 3), "1h": ("1h", 1), "2h": ("1h", 2), "3h": ("1h", 3), "4h": ("1h", 4), "1d": ("1d", 1)}
STEP = {"1m": 60, "5m": 300, "15m": 900, "1h": 3600, "4h": 14400, "1d": 86400}
RECENT = {"1m": 20000, "5m": 20000, "15m": 20000, "1h": 20000, "4h": 12000, "1d": 2000}
WORKERS = 4
WIDE = {"3h": (4.0, 48)}  # The monitor uses the wide target here, because it made more in both tests.
OLDER = {"1m": 40000, "5m": 50000, "15m": 50000, "1h": 34000}  # 1d already uses all there is.
gate, turn, here = threading.Lock(), [0.0], threading.local()


def ask(url):
    """One request, at most 22 a second, so that Binance does not refuse."""
    for wait in range(8):
        with gate:
            at = turn[0] = max(turn[0] + 0.045, time.time())
        time.sleep(max(0, at - time.time()))
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"Accept-Encoding": "gzip"}), timeout=25) as r:
                body = r.read()
                if int(r.headers.get("x-mbx-used-weight-1m") or 0) > 4500:
                    time.sleep(20)
                return json.loads(gzip.decompress(body) if r.headers.get("Content-Encoding") == "gzip" else body)
        except Exception as e:
            time.sleep(65 if getattr(e, "code", 0) in (418, 429) else 1 + wait)
    raise SystemExit(f"No answer: {url}")


def download(names, frame, count, end, path):
    if path.exists():
        return
    step = STEP[frame]

    def part(job):
        s, t = job
        rows = ask(f"https://data-api.binance.vision/api/v3/klines?symbol={urllib.parse.quote(s)}USDT&interval={frame}&limit=1000&startTime={t * 1000}&endTime={min(end, t + 1000 * step) * 1000 - 1}")
        return s, [(k[0] // 1000, (float(k[2]), float(k[3]), float(k[4]), float(k[7]), float(k[10]))) for k in rows]
    out = {s: {} for s in names}
    with ThreadPoolExecutor(16) as pool:
        for s, rows in pool.map(part, [(s, end - count * step + k * 1000 * step) for s in names for k in range(count // 1000)]):
            out[s].update(rows)
    half = path.with_suffix(".part")
    half.write_text(json.dumps({s: sorted(v.items()) for s, v in out.items()}), encoding="utf-8")
    half.replace(path)


def fold(rows, step, m):
    """Larger candles out of m smaller ones. A candle with a piece missing is left out."""
    if m == 1:
        return [(t, tuple(b[:5])) for t, b in rows]
    out = {}
    for t, b in rows:
        out.setdefault(t // (step * m) * step * m, []).append(b)
    return [(t, (max(b[0] for b in g), min(b[1] for b in g), g[-1][2], sum(b[3] for b in g), sum(b[4] for b in g))) for t, g in out.items() if len(g) == m]


def outcome(bars, i, way, atr):
    """1 when the target came first, and the result before fees. When both are in one candle, the stop counts."""
    c = bars[i][2]
    good, bad = c + way * REACH * atr, c - way * REACH * atr
    for high, low, *_ in bars[i + 1:i + AHEAD + 1]:
        if low <= bad if way > 0 else high >= bad:
            return 0, -REACH * atr / c
        if high >= good if way > 0 else low <= good:
            return 1, REACH * atr / c
    r = way * (bars[i + AHEAD][2] / c - 1)
    return int(r > 0), r


def archive(path):
    """The rows of one zipped file in Binance's public archive, or None when it is not there."""
    for wait in range(6):
        try:
            line = here.line = getattr(here, "line", None) or http.client.HTTPSConnection("data.binance.vision", timeout=20)
            line.request("GET", f"/data/futures/um/{path}.zip")
            r = line.getresponse()
            body = r.read()
            if r.status == 404:
                return None
            if r.status == 200:
                z = zipfile.ZipFile(io.BytesIO(body))
                return [x.replace('"', "").split(",") for x in z.read(z.namelist()[0]).decode().splitlines()]
        except (OSError, http.client.HTTPException):
            here.line = None
        time.sleep(1 + wait * 2)
    raise SystemExit(f"No answer: {path}")


def futures(names, end):
    """Funding from 2020 and open interest from December 2021, one small file a day for each coin. About 100,000 files, so 10 to 20 minutes the first time. A stopped run goes on where it was."""
    folder, last = HOME / "futures", datetime.fromtimestamp(end, timezone.utc).date()
    folder.mkdir(exist_ok=True)
    paid = json.loads((folder / "funding.json").read_text(encoding="utf-8")) if (folder / "funding.json").exists() else {}
    months = [f"{y}-{m:02}" for y in range(2020, last.year + 1) for m in range(1, 13) if (2020, 11) <= (y, m) <= (last.year, last.month)]

    def rates(symbol, month):
        rows = archive(f"monthly/fundingRate/{symbol}/{symbol}-fundingRate-{month}") or []
        return [(int(x[0]) // 1000, float(x[-1])) for x in rows if x[0].isdigit()]

    def ratios(symbol, day):
        out = []
        for x in (archive(f"daily/metrics/{symbol}/{symbol}-metrics-{day}") or [])[1:]:
            if x[0][14:16] in ("00", "15", "30", "45"):
                out.append((datetime.fromisoformat(x[0][:19]).replace(tzinfo=timezone.utc).timestamp(), *(float(x[k] or 0) for k in (2, 3, 5, 6, 7))))
        return sorted(out)
    with ThreadPoolExecutor(48) as pool:
        for s in names:
            if (folder / f"{s}.met").exists() or not s.isascii():
                continue
            symbol = next((q for q in (f"{s}USDT", f"1000{s}USDT", f"1000000{s}USDT") if any(rates(q, m) for m in months[-3:-1])), None)
            if not symbol:
                continue  # Never a perpetual on Binance.
            paid[s] = [r for rows in pool.map(lambda m: rates(symbol, m), months) for r in rows]
            first = max(date(2021, 12, 1), date.fromtimestamp(paid[s][0][0]))
            rows = array("d", [v for day in pool.map(lambda k: ratios(symbol, (first + timedelta(k)).isoformat()), range((last - first).days)) for row in day for v in row])
            (folder / "funding.json").write_text(json.dumps(paid), encoding="utf-8")
            (folder / f"{s}.met").write_bytes(rows.tobytes())


class Futures:
    """Funding, open interest and the long/short ratios of one coin, as they were known at a moment."""
    def __init__(self, coin):
        path = HOME / "futures" / f"{coin}.met"
        rows = array("d")
        if path.exists():
            rows.frombytes(path.read_bytes())
        self.t, self.oi, self.top, self.all, self.taker = rows[0::6], rows[1::6], rows[3::6], rows[4::6], rows[5::6]
        paid = json.loads((HOME / "futures" / "funding.json").read_text(encoding="utf-8")).get(coin, [])
        self.paid, self.rate = [t for t, _ in paid], [f for _, f in paid]

    def at(self, t):
        """[funding, its average of 3 days, open interest over 4 hours, over a day, top traders, all accounts, takers]"""
        k = bisect_right(self.paid, t) - 1
        out = [NONE, NONE] if k < 9 or t - self.paid[k] > 40000 else [self.rate[k] * 1e4, sum(self.rate[k - 8:k + 1]) / 9 * 1e4]
        i = bisect_right(self.t, t - 300) - 1  # Five minutes late, as in real life.
        if i < 0 or t - self.t[i] > 7200:
            return out + [NONE] * 5
        for back in (14400, 86400):
            j = bisect_right(self.t, self.t[i] - back) - 1
            out.append(self.oi[i] / self.oi[j] - 1 if j >= 0 and self.oi[j] > 0 and self.oi[i] > 0 and self.t[i] - back - self.t[j] < 7200 else NONE)
        return out + [math.log(v[i]) if v[i] > 0 else NONE for v in (self.top, self.all, self.taker)]


shared = {}


def share(given):
    shared.update(given)


def coin(job):
    """Each new setup of one coin: its time, which setups, the outcome, and the inputs."""
    name, rows, step = job
    times, out, bars = array("d"), array("f"), [b for _, b in rows]
    if len(bars) >= 300:
        for i, way, names, atr, v in reader.cases(rows, step, shared, Futures(name).at, stop=len(rows) - AHEAD - 1):
            if rows[i + AHEAD][0] - rows[i][0] == AHEAD * step:
                places = [reader.IDS.index(k) for k in names]
                times.append(rows[i][0])
                out.extend([sum(1 << p for p in places if p < 20), sum(1 << p - 20 for p in places if p >= 20), *outcome(bars, i, way, atr), *v])
    return times.tobytes(), out.tobytes()


def collect(frame, source, kind):
    base, m = FRAMES[frame]
    data, step = {s: fold(rows, STEP[base], m) for s, rows in json.loads(source.read_text(encoding="utf-8")).items()}, STEP[base] * m
    data = {s: rows for s, rows in data.items() if rows}
    with ProcessPoolExecutor(WORKERS, initializer=share, initargs=(reader.market(data, step, json.loads((HOME / "supply.json").read_text(encoding="utf-8")), Futures("BTC").at),)) as pool:
        parts = list(pool.map(coin, [(s, rows, step) for s, rows in data.items()]))
    (HOME / f"{frame}-{kind}.t").write_bytes(b"".join(t for t, _ in parts))
    (HOME / f"{frame}-{kind}.x").write_bytes(b"".join(x for _, x in parts))


def widen(frame, kind, base):
    """The same setups again with the wide target. Checks first that the old outcome comes back, so that each one is matched to the right candle."""
    from tools.study_setups import lines
    width, (target, ahead) = 4 + 58, (4.0, 48)
    t, x = array("d"), array("f")
    t.frombytes((HOME / f"{frame}-{kind}.t").read_bytes())
    x.frombytes((HOME / f"{frame}-{kind}.x").read_bytes())
    coins = [r for r in (fold(v, STEP[base], FRAMES[frame][1]) for v in json.loads((HOME / f"candles-{base}-{kind}.json").read_text()).values()) if len(r) >= 300]

    def outcome(bars, i, way, atr, up, down, n):
        c = bars[i][2]
        for high, low, *_ in bars[i + 1:i + n + 1]:
            if (low <= c - down * atr) if way > 0 else (high >= c + down * atr):
                return 0, -down * atr / c
            if (high >= c + up * atr) if way > 0 else (low <= c - up * atr):
                return 1, up * atr / c
        r = way * (bars[i + n][2] / c - 1)
        return int(r > 0), r
    times, rows, coin, last = array("d"), array("f"), -1, math.inf
    for n, at in enumerate(t):
        if at < last:  # The next coin begins.
            coin += 1
            bars, place = [b for _, b in coins[coin]], {q: i for i, (q, _) in enumerate(coins[coin])}
            atr = lines(bars)[1]["atr"]
        last, i, row = at, place[at], x[n * width:(n + 1) * width]
        if abs(outcome(bars, i, int(row[4]), atr[i], REACH, REACH, AHEAD)[1] - row[3]) > 1e-5:
            raise SystemExit(f"{frame} {kind}: the setups do not match the candles")
        if i + ahead < len(bars):
            row[2], row[3] = outcome(bars, i, int(row[4]), atr[i], target, REACH, ahead)
            times.append(at)
            rows.extend(row)
    (HOME / "wide").mkdir(exist_ok=True)
    (HOME / "wide" / f"{frame}-{kind}.t").write_bytes(times.tobytes())
    (HOME / "wide" / f"{frame}-{kind}.x").write_bytes(rows.tobytes())


def export():
    """The models the monitor may use. It shows a timeframe only when its picks made money in both tests, and calls it proven only when both tests passed the money rule."""
    out = {"made": day(time.time()), "frames": {}}
    for f in FRAMES:
        home = HOME / "wide" if f in WIDE else HOME
        path = home / f"result-{f}-robot.json"
        r = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
        if FRAMES[f][0][-1] == "m" or "older" not in r or min(r[k]["picks"]["avg"] for k in ("later", "older")) <= 0:
            continue  # The robot looks every 15 minutes, which is too slow for the smallest candles.
        model = json.loads((home / f"model-{f}-robot.json").read_text(encoding="utf-8"))
        target, ahead = WIDE.get(f, (REACH, AHEAD))
        out["frames"][f] = {"target": target, "ahead": ahead, "proven": r["later"]["money"] and r["older"]["money"], "test": {k: r[k]["picks"] for k in ("later", "older")}, "cut": model["cut"], "base": model["base"],
                            "edges": [[float(f"{v:.9g}") for v in e] for e in model["edges"]], "trees": [[levels, [float(f"{v:.6g}") for v in leaves]] for levels, leaves in model["trees"]]}
    save(ROOT / "monitor_model.json", out, compact=True)
    print("The monitor uses:", {f: "proven" if m["proven"] else "still testing" for f, m in out["frames"].items()} or "nothing")


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    HOME.mkdir(parents=True, exist_ok=True)
    frames, end = sys.argv[1:] or list(FRAMES), int(time.time()) // 86400 * 86400
    names = HOME / "names.json"
    if not names.exists():  # The same coins and the same end on every later run, until the folder is deleted.
        info = refresh({}, time.time())
        (HOME / "supply.json").write_text(json.dumps(info), encoding="utf-8")
        names.write_text(json.dumps({"end": end, "coins": ["BTC", *[c for c, _ in info["coins"]]]}), encoding="utf-8")
    kept = json.loads(names.read_text(encoding="utf-8"))
    futures(kept["coins"], kept["end"])
    for f in frames:
        base = FRAMES[f][0]
        for kind, count, last in (("recent", RECENT[base], kept["end"]), ("older", OLDER.get(base), kept["end"] - (RECENT[base] - 300) * STEP[base])):
            if count:
                path = HOME / f"candles-{base}-{kind}.json"
                download(kept["coins"], base, count, last, path)
                collect(f, path, kind)
        for kind in ([], ["robot"]):  # With everything, and with only what the robot on GitHub can read.
            subprocess.run(["node", "--max-old-space-size=6000", str(ROOT / "tools" / "train_setups.mjs"), f, *kind], check=True)
        if f in ("3h", "4h"):
            for kind in ("recent", "older"):
                widen(f, kind, base)
            subprocess.run(["node", "--max-old-space-size=6000", str(ROOT / "tools" / "train_setups.mjs"), f, "robot", "wide"], check=True)
    export()


if __name__ == "__main__":
    main()
