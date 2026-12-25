"""Which coins belong to AI, Meme, DeFi and so on, from CoinGecko's public lists.

Run directly to rebuild the starting file: python -m tracker.categories   (about 15 minutes, because of CoinGecko's free limit)"""
import re
import time

from .util import ROOT, HttpError, day, http_json, load, save

# id: (group, name in the app, CoinGecko list). Lists are sorted by market value and read until the coins get tiny.
LISTS = {
    "ai": ("Popular", "AI", "artificial-intelligence"), "agents": ("Popular", "AI agents", "ai-agents"), "meme": ("Popular", "Meme", "meme-token"), "l1": ("Popular", "Layer 1", "layer-1"), "l2": ("Popular", "Layer 2", "layer-2"),
    "smart": ("Popular", "Smart contracts", "smart-contract-platform"), "gaming": ("Popular", "Gaming", "gaming"), "nft": ("Popular", "NFT", "non-fungible-tokens-nft"), "meta": ("Popular", "Metaverse", "metaverse"),
    "privacy": ("Popular", "Privacy", "privacy-coins"), "usa": ("Popular", "Made in USA", "made-in-usa"),
    "defi": ("DeFi and assets", "DeFi", "decentralized-finance-defi"), "dex": ("DeFi and assets", "DEX", "decentralized-exchange"), "perp": ("DeFi and assets", "Perpetuals", "decentralized-perpetuals"), "lend": ("DeFi and assets", "Lending", "lending-borrowing"),
    "stake": ("DeFi and assets", "Liquid staking", "liquid-staking-governance-tokens"), "restake": ("DeFi and assets", "Restaking", "restaking"), "rwa": ("DeFi and assets", "Real-world assets", "real-world-assets-rwa"),
    "token": ("DeFi and assets", "Tokenized assets", "tokenized-products"), "stock": ("DeFi and assets", "Tokenized stocks", "bstocks-ecosystem"), "exchange": ("DeFi and assets", "Exchange tokens", "exchange-based-tokens"),
    "infra": ("Technology", "Infrastructure", "infrastructure"), "depin": ("Technology", "DePIN", "depin"), "storage": ("Technology", "Storage", "storage"), "oracle": ("Technology", "Oracle", "oracle"), "zk": ("Technology", "Zero knowledge", "zero-knowledge-zk"),
    "interop": ("Technology", "Interoperability", "interoperability"), "modular": ("Technology", "Modular", "modular-blockchain"), "pay": ("Technology", "Payments", "payment-solutions"), "pow": ("Technology", "Proof of work", "proof-of-work-pow"),
    "social": ("Technology", "Social", "socialfi"), "fan": ("Technology", "Fan tokens", "fan-token"),
    "eth": ("Ecosystems", "Ethereum", "ethereum-ecosystem"), "sol": ("Ecosystems", "Solana", "solana-ecosystem"), "bsc": ("Ecosystems", "BNB Chain", "binance-smart-chain"), "base": ("Ecosystems", "Base", "base-ecosystem"),
    "arb": ("Ecosystems", "Arbitrum", "arbitrum-ecosystem"), "op": ("Ecosystems", "Optimism", "optimism-ecosystem"), "matic": ("Ecosystems", "Polygon", "polygon-ecosystem"), "avax": ("Ecosystems", "Avalanche", "avalanche-ecosystem"),
    "dot": ("Ecosystems", "Polkadot", "dot-ecosystem"), "cosmos": ("Ecosystems", "Cosmos", "cosmos-ecosystem"), "btc": ("Ecosystems", "Bitcoin", "bitcoin-ecosystem"), "sui": ("Ecosystems", "Sui", "sui-ecosystem"),
    "ton": ("Ecosystems", "TON", "ton-ecosystem"), "near": ("Ecosystems", "NEAR", "near-protocol-ecosystem"),
}
MAX_PAGES, SMALLEST = 6, 1_000_000
FILE = ROOT / "categories.json"


def same(sym, price, coin):
    """Tickers repeat, so the price must match as well. Some pairs are sold per 1000 or per million coins."""
    m = re.match(r"(1000000|1000|1M)(?=[A-Z])", sym)
    times = {"1000000": 1e6, "1000": 1e3, "1M": 1e6}[m[1]] if m else 1
    name, now = coin["symbol"].upper(), coin["current_price"]
    if not now or name not in (sym, sym[m.end():] if m else sym):
        return False
    room = 2 if (coin["market_cap_rank"] or 9999) <= 2000 else 1.1
    return any(1 / room < now * k / price < room for k in ({times} if m and name != sym else {1}))


def members(kind, live, get=http_json, wait=0):
    """Binance tickers on one CoinGecko list."""
    slug = LISTS[kind][2]
    by, found = {}, set()
    for s in live:
        by.setdefault(s, []).append(s)
        m = re.match(r"(?:1000000|1000|1M)(?=[A-Z])", s)
        if m:
            by.setdefault(s[m.end():], []).append(s)
    for page in range(1, MAX_PAGES + 1):
        rows = get(f"https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&category={slug}&order=market_cap_desc&per_page=250&page={page}")
        for c in rows:
            found |= {s for s in by.get(c["symbol"].upper(), []) if same(s, live[s], c)}
        if len(rows) < 250 or (rows[-1]["market_cap"] or 0) < SMALLEST:
            break
        time.sleep(wait)
    return sorted(found)


def live_prices(get=http_json):
    rows = get("https://data-api.binance.vision/api/v3/ticker/24hr?type=MINI")
    newest = max(r["closeTime"] for r in rows)
    return {r["symbol"][:-4]: float(r["lastPrice"]) for r in rows if r["symbol"].endswith("USDT") and r["count"] and newest - r["closeTime"] < 86_400_000 and float(r["lastPrice"]) > 0}


def refresh(state, now, get=http_json, per_run=2):
    """Update the oldest lists, a few per run, so new coins get a category without passing the free limit."""
    saved = state.setdefault("categories", {"at": {}, "coins": {}})
    saved["coins"] = {**load(FILE, {"coins": {}})["coins"], **saved["coins"]}  # The starting file fills the gaps.
    due = sorted((k for k in LISTS if now - saved["at"].get(k, 0) > 12 * 3600), key=lambda k: saved["at"].get(k, 0))[:per_run]
    try:
        live = live_prices(get) if due else {}
    except (HttpError, KeyError, TypeError, ValueError):
        due = []
    for kind in due:
        saved["at"][kind] = int(now)
        try:
            found = members(kind, live, get, 4)
        except (HttpError, KeyError, TypeError, ValueError, IndexError):
            saved["at"][kind] -= 11 * 3600  # Busy: keep the saved list and try this one again in an hour.
            break
        if found:  # An empty answer is a fault, not news.
            saved["coins"][kind] = found
    return view(saved["coins"])


def view(coins):
    return [{"id": k, "group": LISTS[k][0], "name": LISTS[k][1], "coins": coins[k]} for k in LISTS if coins.get(k)]


def main():
    saved = load(FILE, {"made": None, "coins": {}})
    live, coins = live_prices(), saved["coins"] if saved["made"] == day(time.time()) else {}  # Run again to fill in what failed today.
    for kind in [k for k in LISTS if k not in coins]:
        for attempt in range(6):
            try:
                coins[kind] = members(kind, live, wait=9)
                break
            except HttpError as e:
                print(kind, e, flush=True)
                time.sleep(45)
        print(kind, len(coins.get(kind, [])), flush=True)
        save(FILE, {"made": day(time.time()), "coins": coins}, compact=True)
        time.sleep(9)
    none = sorted(set(live) - {s for v in coins.values() for s in v})
    print(len(live), "coins,", len(none), "without a category:", " ".join(none))


if __name__ == "__main__":
    main()
