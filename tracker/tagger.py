"""Keyword rules: which assets, what kind of event, which direction."""
import re

CREDIT = r"(?:according to|reported by|first reported by|told|citing)\s+(?:the\s+)?"
STOP = set("the a an of to in on for and or as at by with from is are was be its it this that after over into new says say amid us".split())


class Tagger:
    def __init__(self, cfg):
        self.cfg = cfg
        self.assets = []
        for a in cfg["assets"]:
            pats = []
            if a["words"]:
                pats.append(re.compile(r"\b(?:" + "|".join(a["words"]) + r")(?![\w])", re.I))
            exact = [rf"\$?\b{re.escape(t)}\b" for t in a["tickers"]] + [rf"\b(?:{p})\b" for p in a.get("proper", [])]
            if exact:
                pats.append(re.compile("|".join(exact)))  # Case-sensitive: "SOL", not "sol".
            self.assets.append((a["symbol"], pats))
        self.classes = {a["symbol"]: a["class"] for a in cfg["assets"]}
        self.events = [(e, re.compile("|".join(e["patterns"]), re.I), re.compile(e["needs"], re.I) if e.get("needs") else None,
                        re.compile(e["unless"], re.I) if e.get("unless") else None)
                       for e in cfg["events"]]
        self.people = [(p["name"], re.compile(p["pattern"], re.I)) for p in cfg["people"]]
        self.opinion = re.compile("|".join(cfg["opinion_patterns"]), re.I)
        self.relevant = re.compile(cfg["relevance_words"], re.I)
        self.sources = {f["source"] for f in cfg["feeds"]}

    def tag(self, item):
        title, text = item["title"], f"{item['title']}. {item.get('summary', '')}"
        in_title = [s for s, pats in self.assets if any(p.search(title) for p in pats)]
        mentioned = in_title or [s for s, pats in self.assets if any(p.search(text) for p in pats)]
        # Only the headline decides the event: summaries often recap unrelated old news.
        hits = [e for e, pat, needs, unless in self.events
                if pat.search(title) and (not needs or needs.search(text)) and not (unless and unless.search(title))]
        ids = {e["id"] for e in hits}
        for good, bad in (("etf_yes", "etf_no"), ("etf_yes", "etf_out"), ("etf_yes", "etf_in")):
            if good in ids and bad in ids:
                hits = [e for e in hits if e["id"] != good]
        if "reg_good" in ids:  # "SEC drops lawsuit" is good news, not a new lawsuit.
            hits = [e for e in hits if e["id"] != "enforcement"]
        event = max(hits, key=lambda e: e["strength"], default=None)
        mixed = len({e["mentioned"] for e in hits if e["mentioned"]}) > 1
        opinion = bool(self.opinion.search(title))
        effects = {}
        if event and not opinion and not mixed:
            effects = dict(event["default"]) if not mentioned else {}
            for s in mentioned:
                # A currency pair has two sides, so naming it never implies a direction by itself.
                direction = event["default"].get(s, 0 if self.classes[s] == "forex" else event["mentioned"])
                if direction:
                    effects[s] = direction
        credited = [s for s in self.sources if s != item["source"] and re.search(CREDIT + re.escape(s), text, re.I)]
        return {
            "assets": mentioned,
            "event": event["id"] if event else None,
            "strength": event["strength"] if event else 0,
            "effects": effects,
            "opinion": opinion,
            "people": [n for n, p in self.people if p.search(text)],
            "relevant": bool(mentioned or effects or self.relevant.search(text)),
            # A site repeating another site's report is not a second source.
            "origin": credited[0] if credited else item["source"],
        }


def words(title):
    return {w[:6] for w in re.findall(r"[a-z0-9$%]+", title.lower()) if w not in STOP and len(w) > 1}


def same_story(a, b):
    """Two items report the same story when their headlines overlap enough."""
    if a["id"] == b["id"]:
        return True
    if abs(a["time"] - b["time"]) > 24 * 3600:
        return False
    wa, wb = words(a["title"]), words(b["title"])
    if len(wa) < 3 or len(wb) < 3:
        return False
    shared = len(wa & wb)
    overlap = shared / min(len(wa), len(wb))
    ta, tb = a["tags"], b["tags"]
    if ta["event"] and ta["event"] == tb["event"] and set(ta["assets"]) == set(tb["assets"]):
        return shared >= 3 and overlap >= 0.4
    return shared >= 4 and overlap >= 0.6


def group_stories(items):
    """Assign item['story'] (the id of the first item in the story)."""
    items = sorted(items, key=lambda i: (i["time"], i["id"]))
    for n, item in enumerate(items):
        if item.get("story"):
            continue
        match = next((o for o in items[:n][::-1] if o.get("story") and same_story(o, item)), None)
        item["story"] = match["story"] if match else item["id"]
    return items


def confirmation(items):
    origins = {i["tags"]["origin"] for i in items}
    return {"confirmed": any(i["official"] for i in items) or len(origins) >= 2, "sources": sorted(origins)}
