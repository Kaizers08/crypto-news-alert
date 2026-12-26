"""What Bitcoin dominance (BTC.D) is made of: the size of Bitcoin, the altcoins and the coins that do not move.

The app multiplies the units saved here by Binance candles, which gives BTC.D on any timeframe."""
from .categories import live_prices, same
from .util import HttpError, config, http_json

API = "https://api.coingecko.com/api/v3"
AGAIN, COINS = 3600, 60
GOLD = {"XAUT", "PAXG"}
COPIES = {"WBTC", "CBBTC", "BTCB", "WETH", "STETH", "WSTETH", "WEETH", "WBETH", "RETH", "BNSOL", "JITOSOL", "MSOL"}  # The same money as the coin they stand for.


def split(rows, live, fixed):
    """units = market value / Binance price, so units x price is the market value at any time, also for 1000SATS."""
    btc, coins, stable, rest, used = 0, [], 0, 0, set()
    for c in rows:
        cap, name = c["market_cap"] or 0, c["symbol"].upper()
        if cap <= 0 or name in COPIES:
            continue
        here = [s for s in live if s not in used and name[-3:] in s and same(s, live[s], c)]
        moves = [abs(c.get(f"price_change_percentage_{k}_in_currency") or 0) for k in ("24h", "7d", "30d")]
        flat = moves[0] < 1 and moves[1] < 1.5 and moves[2] < 3 and (not here or 0.9 < c["current_price"] < 1.15)
        if name in fixed or name in GOLD or flat:
            stable += cap
        elif here:
            used.add(here[0])
            if here[0] == "BTC":
                btc = cap / live["BTC"]
            elif len(coins) < COINS:
                coins.append([here[0], float(f"{cap / live[here[0]]:.7g}")])
            else:
                rest += cap
        else:
            rest += cap
    return {"btc": round(btc), "coins": coins, "stable": round(stable), "rest": round(rest)}


def refresh(state, now, get=http_json):
    """Once an hour. A failed or broken answer keeps the saved one."""
    saved = state.get("dominance")
    if saved and now - saved["at"] < AGAIN:
        return saved
    try:
        rows = get(f"{API}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&price_change_percentage=24h,7d,30d")
        share = get(f"{API}/global")["data"]["market_cap_percentage"]["btc"] / 100
        new = split(rows, live_prices(get), {*config()["radar"]["exclude_bases"], "USDT"})
        if new["btc"] > 0 and len(new["coins"]) >= 30 and new["stable"] > 0 and 0.1 < share < 0.95:
            saved = state["dominance"] = {"at": int(now), "share": round(share, 5), **new}
    except (HttpError, KeyError, TypeError, ValueError, IndexError):
        pass
    return saved
