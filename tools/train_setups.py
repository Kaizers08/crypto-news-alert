"""Trains a model on every setup, for each timeframe, to tell the setups that reach their target from those that do not.

A setup wins when the price goes 2 ATR its way before it goes 2 ATR against it, within 24 candles. The rules to pass were fixed before the first run:
  grade: the best fifth wins at least 4 points more often than the weakest half, t of 3 or more, and in both halves of the test
  money: the best fifth makes money after 0.2% fees, t of 3 or more, and in both halves of the test
Each model is tested twice: on later candles while it is trained step by step, and then, unchanged, on older candles it has never seen.
Result of December 26, 2026: no timeframe made money. Only 1m passed the grade twice, and its best fifth still lost 0.19% a trade. So the app shows the result, not a grade.

Run: py -m tools.train_setups [timeframes]   (needs node; about 1.5 GB of candles are kept in .cache/train; the training itself is in train_setups.mjs)"""
import gzip
import json
import subprocess
import sys
import threading
import time
import urllib.parse
import urllib.request
from array import array
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

from tools import study_setups as z
from tracker.dominance import refresh
from tracker.util import ROOT

HOME = ROOT / ".cache" / "train"
IDS = [*z.SETUPS, *z.MORE]  # The same order as in train_setups.mjs.
AHEAD, REACH, FIRST = 24, 2.0, 210
FRAMES = {"1m": ("1m", 1), "3m": ("1m", 3), "5m": ("5m", 1), "15m": ("15m", 1), "30m": ("15m", 2), "45m": ("15m", 3), "1h": ("1h", 1), "2h": ("1h", 2), "3h": ("1h", 3), "4h": ("4h", 1), "1d": ("1d", 1)}
STEP = {"1m": 60, "5m": 300, "15m": 900, "1h": 3600, "4h": 14400, "1d": 86400}
RECENT = {"1m": 20000, "5m": 20000, "15m": 20000, "1h": 20000, "4h": 12000, "1d": 2000}
OLDER = {"1m": 40000, "5m": 50000, "15m": 50000, "1h": 34000}  # 4h and 1d already use nearly all there is.
gate, turn = threading.Lock(), [0.0]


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
        return s, [(k[0] // 1000, (float(k[2]), float(k[3]), float(k[4]))) for k in rows]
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
        return [(t, tuple(b[:3])) for t, b in rows]
    out = {}
    for t, b in rows:
        out.setdefault(t // (step * m) * step * m, []).append(b)
    return [(t, (max(b[0] for b in g), min(b[1] for b in g), g[-1][2])) for t, g in out.items() if len(g) == m]


def outcome(bars, i, way, atr):
    """1 when the target came first, and the result before fees. When both are in one candle, the stop counts."""
    c = bars[i][2]
    good, bad = c + way * REACH * atr, c - way * REACH * atr
    for high, low, _ in bars[i + 1:i + AHEAD + 1]:
        if low <= bad if way > 0 else high >= bad:
            return 0, -REACH * atr / c
        if high >= good if way > 0 else low <= good:
            return 1, REACH * atr / c
    r = way * (bars[i + AHEAD][2] / c - 1)
    return int(r > 0), r


def inputs(f, B, i, j, way, up, ids):
    """What the model reads: the coin, Bitcoin, and the share of coins above their EMA 36. Only candles up to i."""
    a, b, c, C, high, low = f["atr"][i], B["atr"][j], f["close"], B["close"], f["high"], f["low"]
    return [way, (c[i] - c[i - 1]) / a, (c[i] - low[i]) / ((high[i] - low[i]) or 1), f["rsi"][i], (c[i] - f["s"][i]) / a, (c[i] - f["m"][i]) / a, (c[i] - f["l"][i]) / a, (f["m"][i] - f["m"][i - 10]) / a,
            a / abs(c[i]), a / (sum(f["atr"][i - 100:i]) / 100), len(ids), (c[i] - c[i - 24]) / a, (c[i] - min(low[i - 100:i + 1])) / a, (max(high[i - 100:i + 1]) - c[i]) / a, (f["l"][i] - f["l"][i - 20]) / a,
            (C[j] - B["m"][j]) / b, (C[j] - B["l"][j]) / b, (C[j] - C[j - 6]) / b, B["rsi"][j], b / abs(C[j]), up if way > 0 else 1 - up]


shared = {}


def share(btc, wide):
    shared.update(btc=btc, wide=wide)


def coin(job):
    """Each new setup of one coin: its time, which setups, the outcome, and the inputs."""
    rows, step = job
    times, out, bars = array("d"), array("f"), [b for _, b in rows]
    if len(bars) < 300:
        return times.tobytes(), out.tobytes()
    x, B, at = z.lines(bars), z.lines([b for _, b in shared["btc"]]), {t: i for i, (t, _) in enumerate(shared["btc"])}
    before = {1: set(), -1: set()}
    for i in range(FIRST - 1, len(bars) - AHEAD - 1):
        now = {w: z.setups(x[w], i) for w in (1, -1)}
        new, before = {w: [k for k in now[w] if k not in before[w]] for w in now}, {w: set(v) for w, v in now.items()}
        t = rows[i][0]
        j = at.get(t, 0)
        if i < FIRST or j < FIRST or rows[i + AHEAD][0] - t != AHEAD * step:
            continue
        for way in (1, -1):
            atr = x[way]["atr"][i]
            if not new[way] or atr <= 0 or B[1]["atr"][j] <= 0:
                continue
            places = [IDS.index(k) for k in new[way]]
            times.append(t)
            out.extend([sum(1 << p for p in places if p < 20), sum(1 << p - 20 for p in places if p >= 20), *outcome(bars, i, way, atr), *inputs(x[way], B[way], i, j, way, shared["wide"][t], now[way])])
    return times.tobytes(), out.tobytes()


def collect(frame, source, kind):
    base, m = FRAMES[frame]
    data = {s: fold(rows, STEP[base], m) for s, rows in json.loads(source.read_text(encoding="utf-8")).items()}
    seen = {}
    for rows in data.values():
        if len(rows) >= 50:
            for (t, b), e in zip(rows, z.ema([b[2] for _, b in rows], 36)):
                g = seen.setdefault(t, [0, 0])
                g[0] += 1
                g[1] += b[2] > e
    with ProcessPoolExecutor(6, initializer=share, initargs=(data["BTC"], {t: up / n for t, (n, up) in seen.items()})) as pool:
        parts = list(pool.map(coin, [(rows, STEP[base] * m) for rows in data.values()]))
    (HOME / f"{frame}-{kind}.t").write_bytes(b"".join(t for t, _ in parts))
    (HOME / f"{frame}-{kind}.x").write_bytes(b"".join(x for _, x in parts))


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    HOME.mkdir(parents=True, exist_ok=True)
    frames, end = sys.argv[1:] or list(FRAMES), int(time.time()) // 86400 * 86400
    names = HOME / "names.json"
    if not names.exists():  # The same coins and the same end on every later run, until the folder is deleted.
        names.write_text(json.dumps({"end": end, "coins": ["BTC", *[c for c, _ in refresh({}, time.time())["coins"]]]}), encoding="utf-8")
    kept = json.loads(names.read_text(encoding="utf-8"))
    for f in frames:
        base = FRAMES[f][0]
        for kind, count, last in (("recent", RECENT[base], kept["end"]), ("older", OLDER.get(base), kept["end"] - (RECENT[base] - 300) * STEP[base])):
            if count:
                path = HOME / f"candles-{base}-{kind}.json"
                download(kept["coins"], base, count, last, path)
                collect(f, path, kind)
        subprocess.run(["node", "--max-old-space-size=6000", str(ROOT / "tools" / "train_setups.mjs"), f], check=True)


if __name__ == "__main__":
    main()
