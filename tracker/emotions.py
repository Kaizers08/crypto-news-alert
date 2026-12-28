"""The daily Fear & Greed Index of alternative.me, for the Market emotions page. Read here because some networks block that site."""
from .util import HttpError, http_json

URL, AGAIN, DAYS = "https://api.alternative.me/fng/?limit=35", 3600, 35


def refresh(state, now, get=http_json):
    """Once an hour. A failed or broken answer keeps the saved one."""
    saved = state.get("emotion")
    if saved and now - saved["at"] < AGAIN:
        return saved
    try:
        days = sorted((int(r["timestamp"]), int(r["value"])) for r in get(URL)["data"])
        if days and all(0 <= v <= 100 for _, v in days) and now - 30 * 86400 < days[-1][0] <= now + 86400:
            saved = state["emotion"] = {"at": int(now), "days": [list(d) for d in days[-DAYS:]]}
    except (HttpError, KeyError, TypeError, ValueError):
        pass
    return saved
