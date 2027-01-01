"""Which coins each exchange sells, spot and perpetual, matched to the Binance spot coins the app has live prices for.

The exchange's own public list is read first. Where it refuses us, CoinGecko's copy is used.
Run directly to rebuild the starting file: python -m tracker.exchanges"""
import re
import time

from .categories import live_prices
from .util import ROOT, HttpError, http_json, load, save

FILE = ROOT / "exchanges.json"
NAMES = {"binance": "Binance", "okx": "OKX", "bybit": "Bybit", "bingx": "BingX", "bitget": "Bitget", "ourbit": "Ourbit"}
# Own list: (address, where the rows are, ticker field, price field). Binance spot needs none: the app reads it live.
OWN = {
    "binance|perp": ("https://fapi.binance.com/fapi/v1/ticker/price", [], "symbol", "price"),
    "okx|spot": ("https://www.okx.com/api/v5/market/tickers?instType=SPOT", ["data"], "instId", "last"),
    "okx|perp": ("https://www.okx.com/api/v5/market/tickers?instType=SWAP", ["data"], "instId", "last"),
    "bybit|spot": ("https://api.bybit.com/v5/market/tickers?category=spot", ["result", "list"], "symbol", "lastPrice"),
    "bybit|perp": ("https://api.bybit.com/v5/market/tickers?category=linear", ["result", "list"], "symbol", "lastPrice"),
    "bingx|spot": ("https://open-api.bingx.com/openApi/spot/v1/ticker/24hr?timestamp={ms}", ["data"], "symbol", "lastPrice"),
    "bingx|perp": ("https://open-api.bingx.com/openApi/swap/v2/quote/ticker", ["data"], "symbol", "lastPrice"),
    "bitget|spot": ("https://api.bitget.com/api/v2/spot/market/tickers", ["data"], "symbol", "lastPr"),
    "bitget|perp": ("https://api.bitget.com/api/v2/mix/market/tickers?productType=USDT-FUTURES", ["data"], "symbol", "lastPr"),
    "ourbit|spot": ("https://api.ourbit.com/api/v3/ticker/price", [], "symbol", "price"),
    "ourbit|perp": ("https://futures.ourbit.com/api/v1/contract/ticker", ["data"], "symbol", "lastPrice"),
}
GECKO = {"binance|perp": "binance_futures", "okx|perp": "okex_swap", "bybit|perp": "bybit", "bingx|perp": "bingx_futures", "bitget|perp": "bitget_futures", "ourbit|perp": "ourbit-futures",
         "okx|spot": "okex", "bybit|spot": "bybit_spot", "bingx|spot": "bingx", "bitget|spot": "bitget", "ourbit|spot": "ourbit"}
API = "https://api.coingecko.com/api/v3"
PACK = re.compile(r"^(1000000|100000|10000|1000|100|1M)(?=[A-Z])|(?<=[A-Z])(10000|1000)$")
SIZES = {"1M": 1e6}
NEW_FOR = 3 * 86400
AGAIN = {"perp": 3600, "spot": 6 * 3600}  # CoinGecko gives all perpetuals in one answer, but spot in many pages.
SHOWN = 300


def bare(sym):
    """1000PEPE, PEPE1000 and 1MPEPE are PEPE sold in packs. Returns the coin and the pack size."""
    m = PACK.search(sym)
    if not m:
        return sym, 1
    size = m[1] or m[2]
    return sym[:m.start()] + sym[m.end():], SIZES.get(size) or float(size)


def own_list(key, get=http_json):
    url, path, name, price = OWN[key]
    rows = get(url.replace("{ms}", str(int(time.time() * 1000))))
    for p in path:
        rows = rows[p]
    out = {}
    for r in rows:
        m = re.fullmatch(r"([^-_/]+)[-_/]?USDT(-SWAP)?", r[name])
        if m and float(r[price] or 0) > 0:
            out[m[1].upper()] = float(r[price])
    return out


def gecko_list(key, get=http_json, wait=0):
    where, out = GECKO[key], {}
    if key.endswith("perp"):
        rows = get(f"{API}/derivatives/exchanges/{where}?include_tickers=unexpired")["tickers"]
        rows = [r for r in rows if r.get("contract_type") == "perpetual"]
    else:
        rows = []
        for page in range(1, 21):
            part = get(f"{API}/exchanges/{where}/tickers?page={page}")["tickers"]
            rows += [r for r in part if not r.get("is_stale")]
            if len(part) < 100:
                break
            time.sleep(wait)
    for r in rows:
        price = float((r.get("converted_last") or {}).get("usd") or 0)  # "last" is rounded, to zero for the cheapest coins.
        if r["target"] == "USDT" and price > 0:
            out[r["base"].upper()] = price
    return out


def match(listed, live):
    """Split an exchange's coins into those with a Binance spot price (Binance's tickers) and the rest.
    Different coins can share a ticker, so the price has to agree too."""
    by = {}
    for s, p in live.items():
        coin, size = bare(s)
        by.setdefault(coin, []).append((s, p / size))
        if size > 1:
            by.setdefault(s, []).append((s, p))
    both, rest = set(), set()
    for s, p in listed.items():
        coin, size = bare(s)
        found = {b for name, each in ((coin, p / size), (s, p)) for b, q in by.get(name, []) if 0.9 < each / q < 1.1}
        if found:
            both |= found
        elif re.fullmatch(r"[A-Z0-9]{1,15}", s) and not re.match(r"NC(CO|SK|FX|SI)", s):  # BingX's stock, metal and currency contracts.
            rest.add(s)
    return {"coins": sorted(both), "rest": sorted(rest)}


def refresh(state, now, get=http_json):
    """Own lists on every run. CoinGecko only for one refused list per run, to stay inside its free limit."""
    saved = state.setdefault("exchanges", {})
    for key, row in load(FILE, {}).items():
        if row["at"] > saved.get(key, {}).get("at", -1):
            saved[key] = {**saved.get(key, {}), **row}
    due = [k for k in OWN if now - saved.get(k, {}).get("at", 0) > 600]
    try:
        live = live_prices(get) if due else {}
    except (HttpError, KeyError, TypeError, ValueError):
        return view(saved)
    refused = []
    for key in due:
        try:
            keep(saved, key, own_list(key, get), live, now, "own")
        except (HttpError, KeyError, TypeError, ValueError):
            refused.append(key)
    refused.sort(key=lambda k: saved.get(k, {}).get("tried", 0))
    for key in [k for k in refused if now - saved.get(k, {}).get("tried", 0) >= AGAIN[k[-4:]]][:1]:
        saved.setdefault(key, {})["tried"] = int(now)
        try:
            keep(saved, key, gecko_list(key, get, 4), live, now, "coingecko")
        except (HttpError, KeyError, TypeError, ValueError):
            saved[key]["tried"] += 1800 - AGAIN[key[-4:]]  # Busy: again in half an hour.
    return view(saved)


def keep(saved, key, listed, live, now, source):
    row = match(listed, live)
    if len(row["coins"]) < 50:  # Every one of these exchanges has hundreds. Few means a broken answer.
        raise ValueError(key)
    old, here = saved.get(key, {}), row["coins"] + row["rest"]
    known = set(old.get("known", []))
    fresh = {s: t for s, t in old.get("new", {}).items() if now - t < NEW_FOR and s in here}
    added = [s for s in here if s not in known]
    if known and old.get("source") == source and len(added) <= 30:  # Two sources differ a little, and dozens at once is a repair, not news.
        fresh.update({s: int(now) for s in added})
    saved[key] = {**old, **row, "at": int(now), "source": source, "known": sorted(known.union(here)), "new": fresh}


def view(saved):
    out = []
    for k, name in NAMES.items():
        row = {"id": k, "name": name}
        for kind in ("spot", "perp"):
            s = saved.get(f"{k}|{kind}", {})
            if s.get("coins"):
                row[kind], row[f"{kind}Rest"], row[f"{kind}Others"] = s["coins"], s["rest"] if kind == "perp" else s["rest"][:SHOWN], len(s["rest"])  # The app needs every perpetual to notice a new one.
                row[f"{kind}New"] = sorted(s.get("new", {}), key=lambda c, new=s.get("new", {}): (-new[c], c))
        out.append(row)
    return out


def main():
    saved, live = load(FILE, {}), live_prices()
    for key in OWN:
        if time.time() - saved.get(key, {}).get("at", 0) < 86400:
            continue
        for attempt in range(8):
            try:
                try:
                    listed, source = own_list(key), "own"
                except (HttpError, KeyError, TypeError, ValueError):
                    listed, source = gecko_list(key, wait=13), "coingecko"
                keep(saved, key, listed, live, time.time(), source)
                save(FILE, saved, compact=True)
                break
            except HttpError as e:
                print(key, e, flush=True)
                time.sleep(45)
        row = saved.get(key, {})
        print(key, row.get("source"), len(row.get("coins", [])), "with a price here,", len(row.get("rest", [])), "without", flush=True)


if __name__ == "__main__":
    main()
