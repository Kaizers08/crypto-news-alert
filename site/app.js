"use strict";
const $ = (id) => document.getElementById(id);
const CLASSES = [["crypto", "Crypto"], ["forex", "Forex"], ["stock", "Stocks"], ["commodity", "Commodities"]];
const NS = "http://www.w3.org/2000/svg";
let app = null, group = "crypto", grid = "market", drawn = 0;

/* Every string from a feed or the AI goes in as text, never as HTML. */
function h(tag, attrs, ...kids) {
  const svg = ["svg", "path", "line", "circle", "text", "rect", "g", "clipPath", "defs", "linearGradient", "stop"].includes(tag);
  const el = svg ? document.createElementNS(NS, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat(3).filter((k) => k !== null && k !== undefined && k !== false));
  return el;
}
const pct = (x, d = 1) => (x === null || x === undefined ? "–" : `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x * 100).toFixed(d)}%`);
const price = (x) => (x === null || x === undefined ? "–" : x.toLocaleString("en-US", { maximumSignificantDigits: x >= 1000 ? 6 : 5 }));
const when = (t, o) => new Date(t * 1000).toLocaleString("en-US", o || { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
function ago(t) {
  const m = Math.max(0, Math.round((Date.now() / 1000 - t) / 60));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} hr ago` : `${Math.round(m / 1440)} days ago`;
}
const dir = (d) => h("span", { class: d > 0 ? "up" : d < 0 ? "down" : "muted" }, d > 0 ? "▲ UP" : d < 0 ? "▼ DOWN" : "No clear effect");
const change = (x) => h("span", { class: x > 0 ? "up" : x < 0 ? "down" : "muted" }, pct(x));
const trust = (p) => (p.confidence === null ? "Still testing" : `${p.confidence}% of similar calls were right`);
const safe = (u) => (/^https?:\/\//.test(u) ? u : "#/");
const engines = { gemini: "Gemini", local: "open-source AI" };
const chips = (options, current, pick) => h("div", { class: "chips seg", role: "group" }, options.map(([id, name]) =>
  h("button", { type: "button", "aria-pressed": String(id === current), onclick: () => pick(id) }, name)));

/* A row of choices that does not fit shows its selected one. */
const center = () => { for (const b of document.querySelectorAll(".seg > [aria-pressed=true]")) { const s = b.parentNode; s.scrollLeft = b.offsetLeft - (s.clientWidth - b.offsetWidth) / 2; } };

function analysis(a) {
  if (!a) return h("p", { class: "muted small" }, "Keyword rules only. No AI analysis for this story.");
  const parts = [["What happened", a.what_happened], ["Is it already in the price?", a.already_known], ["What could follow", a.next_effects],
    ["Case for up", a.case_up], ["Case for down", a.case_down], ["What would prove this wrong", a.would_prove_wrong]];
  return [h("dl", {}, parts.filter((p) => p[1]).map(([t, d]) => [h("dt", {}, t), h("dd", {}, d)])),
    h("p", { class: "muted small" }, `Written by ${engines[a.engine]}. It can be wrong, so check the articles.`)];
}

function story(s) {
  const sources = [...new Set(s.links.map((l) => l.source))], confirmed = s.predictions.some((p) => p.confirmed);
  return h("li", { class: "story" },
    h("h3", {}, s.title),
    h("p", { class: "muted small" }, `${sources.join(", ")}, ${ago(s.time)}. ${confirmed ? "Confirmed" : "Not confirmed yet"}.`),
    h("ul", { class: "calls" }, s.predictions.map((p) => h("li", {}, h("a", { href: `#/asset/${p.symbol}` }, h("span", { class: "sym" }, p.symbol), " ", dir(p.direction))))),
    h("details", {}, h("summary", {}, "Read why"),
      s.event && h("p", {}, `Type of news: ${app.labels[s.event]}`),
      [...new Set(s.predictions.flatMap((p) => p.notes))].map((n) => h("p", { class: "small" }, `${n}.`)),
      analysis(s.analysis), articles(s)));
}
const articles = (s) => h("div", { class: "links" }, s.links.map((l) => h("a", { href: safe(l.url), target: "_blank", rel: "noopener noreferrer" }, `${l.source}: ${l.title}`)));
/* News without a direction stays one tap away and takes one line each. */
const quiet = (s) => h("li", {}, h("a", { class: "quiet", href: safe(s.links[0].url), target: "_blank", rel: "noopener noreferrer" }, h("span", {}, s.title), h("span", { class: "muted small" }, `${s.links[0].source}, ${ago(s.time)}`)));

/* All running calls for one asset. Opposite calls are shown as mixed, never hidden. */
function signal(symbol) {
  const now = Date.now() / 1000, calls = [];
  for (const s of app.news) for (const p of s.predictions) if (p.symbol === symbol && !p.result && p.due > now && !calls.some((c) => c.p.id === p.id)) calls.push({ p, s });
  if (!calls.length) return null;
  calls.sort((a, b) => b.p.score - a.p.score);
  const up = calls.filter((c) => c.p.direction > 0).length, down = calls.length - up;
  return { calls, up, down, mixed: up > 0 && down > 0, direction: up && down ? 0 : calls[0].p.direction };
}
const verdict = (g) => (g.mixed ? h("span", { class: "mixed" }, "◆ MIXED") : dir(g.direction));

function spark(a) {
  const v = a.spark || [];
  if (v.length < 3) return null;
  const lo = Math.min(...v), hi = Math.max(...v), W = 96, H = 32, pt = (x, i) => `${((i / (v.length - 1)) * (W - 6) + 1).toFixed(1)},${(3 + (1 - (x - lo) / (hi - lo || 1)) * (H - 6)).toFixed(1)}`;
  const [ex, ey] = pt(v.at(-1), v.length - 1).split(",");
  return h("svg", { class: "spark", viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" }, h("path", { d: `M${v.map(pt).join("L")}`, fill: "none", stroke: "currentColor", "stroke-width": 1.75, "stroke-linejoin": "round" }), h("circle", { cx: ex, cy: ey, r: 2.75, fill: "currentColor" }));
}

/* LONG, SHORT or WAIT is decided in tracker/trade.py. */
const plan = (s) => (app.plans || {})[s] || { action: "WAIT", direction: 0, why: "No decision available yet." };
const action = (d) => h("span", { class: d.direction > 0 ? "up" : d.direction < 0 ? "down" : "muted" }, d.direction > 0 ? "▲ LONG" : d.direction < 0 ? "▼ SHORT" : "WAIT");
const whole = (x) => `${Math.round(x * 100)}%`;
const proof = (d) => d.direction ? h("p", { class: "small wide sig-why" }, h("strong", {}, `${whole(d.won)} of ${d.n.toLocaleString("en-US")} past cases won, averaging ${pct(d.avg)} per trade after fees.`),
  d.against10 ? ` But ${whole(d.against10)} first moved 10% or more the wrong way, which can wipe out a 10x leveraged trade.` : "", d.source === "pattern" ? " Coins that have disappeared are not counted, so real results may be worse." : "") : null;

/* Crypto prices carry a mark that live.js keeps up to date. */
const livePrice = (a) => h("span", { "data-p": a.class === "crypto" ? a.symbol : null }, price(a.price));
const liveChange = (a, x) => h("span", { "data-c": a.class === "crypto" ? a.symbol : null }, change(x));

function signalRow(a, g) {
  const d = plan(a.symbol);
  if (!g) return h("li", {}, h("a", { class: `signal${d.direction > 0 ? " long-now" : d.direction < 0 ? " short-now" : ""}`, href: `#/asset/${a.symbol}` }, h("span", { class: "sig-head" }, h("span", { class: "sig-sym" }, a.symbol), h("span", { class: "sig-dir" }, action(d))),
    h("span", { class: "sig-side" }, spark(a), h("span", { class: "num" }, livePrice(a), " ", liveChange(a, a.change24))), h("span", { class: "sig-why" }, d.why), proof(d), helper(a, d)));
  const { p, s } = g.calls[0];
  return h("li", {}, h("a", { class: `signal${d.direction > 0 ? " long-now" : d.direction < 0 ? " short-now" : ""}`, href: `#/asset/${a.symbol}` },
    h("span", { class: "sig-head" }, h("span", { class: "sig-sym" }, a.symbol), h("span", { class: "sig-dir" }, action(d))),
    h("span", { class: "sig-side" }, spark(a), h("span", { class: "num" }, livePrice(a), " ", liveChange(a, a.change24))),
    d.direction ? [h("span", { class: "sig-why" }, d.why), proof(d), helper(a, d)] : null,
    h("span", { class: "sig-why" }, g.mixed ? `The news disagrees: ${g.up} up, ${g.down} down.` : ["News leans ", dir(g.direction), `: ${s.title}`]),
    h("span", { class: "muted small sig-meta" }, `${p.confidence === null ? "Still testing" : `${p.confidence}% of similar calls were right`}. ${p.confirmed ? "Confirmed" : "Not confirmed yet"}. Result due ${when(p.due)}.`)));
}
const priceRow = (a) => h("li", {}, h("a", { class: "price", href: `#/asset/${a.symbol}` },
  h("span", {}, h("span", { class: "sym" }, a.symbol), h("span", { class: "muted small name" }, a.name === a.symbol ? "" : a.name)), spark(a),
  h("span", { class: "num" }, a.price === undefined ? "No price" : livePrice(a), h("br"), h("span", { class: "small" }, a.price === undefined ? "" : a.stale ? "Old price" : liveChange(a, a.change24)))));

/* ---- Big news: CPI, the jobs report, the Fed. The times and the measured effect come from the tracker. ---- */
const hourOf = (t) => when(t, { hour: "numeric", minute: "2-digit" }), dayOf = (t) => { const d = new Date(t * 1000), gap = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000); return gap === 0 ? "Today" : gap === 1 ? "Tomorrow" : when(t, { weekday: "short", month: "short", day: "numeric" }); };
function until(t) { const m = Math.max(1, Math.ceil(t - Date.now() / 1000) / 60); return m < 60 ? `${Math.ceil(m)} min` : m < 2880 ? `${Math.floor(m / 60)} hr${m < 720 && Math.floor(m % 60) ? ` ${Math.floor(m % 60)} min` : ""}` : `${Math.round(m / 1440)} days`; }
const bigNews = () => (app.bigNews?.list || []).filter((e) => (e.until || e.time + 3600) > Date.now() / 1000);
const effectOf = (e) => app.bigNews?.study?.kinds?.[e.kind];
const share1 = (x) => `${(x * 100).toFixed(1)}%`;
/* What to watch now: news that moves crypto, within a day. inside: the time to stay out has started. */
function newsNow() { const now = Date.now() / 1000, e = bigNews().find((x) => x.crypto && x.time - now < 86400); return e && { e, inside: Boolean(e.from) && now >= e.from && now < e.until, out: now >= e.time }; }
/* The line above every page. */
function paintNewsBar() {
  const box = $("news-bar"), n = app && newsNow();
  if (!box) return;
  box.hidden = !n;
  if (!n) return;
  const { e, inside, out } = n, k = effectOf(e);
  box.classList.toggle("stop", inside);
  const text = inside ? ["No trade time now. ", `${e.name} ${out ? "came out" : "comes out"} at ${hourOf(e.time)}. Better to wait until ${hourOf(e.until)}, when moves are usually back to normal.`]
    : [`${e.name}: ${dayOf(e.time).toLowerCase()} at ${hourOf(e.time)}${out ? "" : `, in ${until(e.time)}`}. `, k ? `Better not to open a trade from ${hourOf(e.from)} to ${hourOf(e.until)}.` : "Rated high impact for crypto."];
  if (box.dataset.text !== text.join("")) { box.dataset.text = text.join(""); box.replaceChildren(h("strong", {}, text[0]), text[1]); }
}
function newsRow(e) {
  const k = effectOf(e), f = e.figures;
  return h("li", { class: "event big-event" }, h("span", { class: "big-when" }, h("strong", {}, `${dayOf(e.time)}, ${hourOf(e.time)}`), h("span", { class: "small muted" }, Date.now() / 1000 < e.time ? `in ${until(e.time)}` : "Already out")),
    h("span", { class: "big-what" }, h("strong", {}, e.name), k ? h("span", { class: "small" }, `Moves crypto: BTC about ${share1(k.coins.BTC.move)} in the hour after, ${k.coins.BTC.times.toFixed(1)} times normal.`) : h("span", { class: "small muted" }, e.crypto ? "Rated high impact for crypto. We have not measured it." : "Important for the US dollar. We have not measured its effect on crypto."),
      e.from && h("span", { class: "small mixed" }, `Better not to open a trade from ${hourOf(e.from)} to ${hourOf(e.until)}.`),
      f && h("span", { class: "small muted num" }, `${f.title}: ${[f.forecast && `forecast ${f.forecast}`, f.previous && `previous ${f.previous}`].filter(Boolean).join(", ")}`)));
}
function newsPanel(first) {
  const list = bigNews(), s = app.bigNews?.study;
  if (!app.bigNews) return null;
  return [h("h2", { class: first ? "first" : "" }, "Big news ahead"), list.length ? h("ul", { class: "lines" }, list.slice(0, 3).map(newsRow)) : h("p", { class: "muted" }, "Nothing big is scheduled in the next weeks."), h("p", {}, h("a", { href: "#/calendar" }, "Open the calendar")),
    s?.kinds && h("details", {}, h("summary", {}, "How hard does it move crypto?"), h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["News", "BTC", "ETH", "SOL", "Back to normal"].map((x) => h("th", { scope: "col" }, x)))), h("tbody", {}, Object.values(s.kinds).map((k) => h("tr", {}, h("td", {}, k.name), ["BTC", "ETH", "SOL"].map((c) => h("td", {}, `${share1(k.coins[c].move)}, ${k.coins[c].times.toFixed(1)}x`)), h("td", {}, `after ${k.calm / 60} hr`)))))),
      h("p", { class: "small muted" }, `The usual distance between the highest and lowest price in the hour after the news, and how many times bigger that is than the same hour on other weekdays. From ${Object.values(s.kinds).map((k) => `${k.n} ${k.name}`).join(", ")} releases since ${s.since}. It does not say up or down, and a surprise can move the price for much longer.`))];
}
const newsAlerts = () => (app.bigNews?.sent || []).map((a) => ({ time: a.time, text: `${a.name}, ${when(a.at)}` }));

function today() {
  const of = (c) => app.assets.filter((a) => a.class === c).map((a) => [a, signal(a.symbol)]), rows = of(group), names = new Set(rows.map(([a]) => a.symbol));
  // A coin outside the watch list still belongs here when it gets a LONG or SHORT.
  if (group === "crypto") for (const r of app.radar.rows) if (!app.assets.some((a) => a.symbol === r.symbol) && r.class === "crypto" && plan(r.symbol).direction) rows.push([{ symbol: r.symbol, class: "crypto", price: r.price, change24: r.ret24 }, null]);
  const busy = ([a, g]) => g || plan(a.symbol).direction, rank = ([a, g]) => (plan(a.symbol).direction ? 10 : 0) + (g ? g.calls[0].p.score : 0);
  const on = rows.filter(busy).sort((x, y) => rank(y) - rank(x)), off = rows.filter((r) => !busy(r)), named = (d) => rows.filter(([a]) => plan(a.symbol).direction === d).map(([a]) => a.symbol).join(", ");
  const mine = app.news.filter((s) => s.relevant && (s.assets.some((x) => names.has(x)) || s.predictions.some((p) => names.has(p.symbol))));
  const called = mine.filter((s) => s.predictions.some((p) => names.has(p.symbol))), rest = mine.filter((s) => !called.includes(s));
  const soon = app.calendar.filter((e) => e.time > Date.now() / 1000 && (e.impact === "High" || group === "forex")).slice(0, 5);
  const missed = [...new Set(app.feeds.filter((f) => !f.ok).map((f) => f.source))], label = { crypto: "crypto", forex: "forex", stock: "stock", commodity: "commodity" }[group];
  const more = h("ul", { class: "lines" }, rest.slice(0, 6).map(quiet));
  const button = rest.length > 6 && h("button", { type: "button", class: "more", onclick: () => { const n = more.children.length; more.append(...rest.slice(6, 40).map(quiet)); button.remove(); more.children[n].querySelector("a").focus(); } }, `Show ${Math.min(rest.length, 40) - 6} more stories`);
  const title = [named(1) && `Long ${named(1)}`, named(-1) && `Short ${named(-1)}`].filter(Boolean).join(". ");
  return [h("div", { class: "answer-row" }, h("div", {}, h("h1", {}, title || `Wait. No ${label} long or short now`),
    h("p", { class: "muted" }, title ? "For the next 24 hours, based on past cases. It can still lose, so only risk what you can afford to lose." : "LONG or SHORT appears only when similar past cases made money after fees.")), h("a", { class: "go", href: "#/tools/setupbids" }, "See where to bid")), marketStrip(),
    !newsNow() && bigNews().some((e) => e.crypto) && h("p", { class: "next-news" }, ((e) => ["Next big news: ", h("strong", {}, `${e.name}, ${dayOf(e.time)}, ${hourOf(e.time)}`)])(bigNews().find((e) => e.crypto))),
    h("div", { class: "tabs", role: "group", "aria-label": "Market" }, CLASSES.map(([id, name]) => { const n = of(id).filter(([, g]) => g).length; return h("button", { type: "button", "data-group": id, "aria-pressed": String(id === group), onclick: () => { group = id; render().then(() => document.querySelector(`[data-group=${id}]`).focus()); } }, name, n > 0 && h("span", { class: "count" }, h("span", { class: "sr" }, ", signals: "), n)); })),
    h("div", { class: "split" },
      h("section", {}, on.length > 0 && h("ul", { class: "signals" }, on.map(([a, g]) => signalRow(a, g))),
        off.length > 0 && [h("h2", {}, "No signal now"), h("ul", { class: "lines" }, off.map(([a]) => priceRow(a)))], h("p", { class: "muted small" }, "Lines show the last 7 days. Changes are over 24 hours."), group === "crypto" && h("p", { class: "muted small", "data-status": true })),
      h("section", {}, newsPanel(true), group === "crypto" && monitorBrief(), group === "forex" && soon.length > 0 && [h("h2", {}, "Coming up for forex"), h("ul", { class: "lines" }, soon.map((e) => h("li", { class: "event" }, h("span", {}, `${e.country} ${e.title}`), h("span", { class: "muted small" }, `${when(e.time)}. ${e.impact} impact, so the price may swing either way.`))))],
        called.length > 0 && [h("h2", { class: app.bigNews ? "" : "first" }, "News behind the signals"), h("ul", { class: "lines" }, called.slice(0, 3).map(story)), called.length > 3 && sect("called", `${Math.min(20, called.length) - 3} more stories behind the signals`, h("ul", { class: "lines" }, called.slice(3, 20).map(story)))],
        sect("other-news", "News with no clear effect", rest.length ? [more, button] : h("p", { class: "muted" }, "Nothing else in the last 3 days.")),
        missed.length > 0 && h("p", { class: "muted small" }, `Could not read ${missed.join(" and ")} on the last update.`)))];
}

const bar = (x) => h("span", { class: "bar", "aria-hidden": "true" }, h("span", { style: `width:${Math.min(100, x)}%` }));
const TYPE = { crypto: "Crypto coin", stock: "Stock", commodity: "Commodity" };
const odds = (r) => { const p = r.past; return r.direction > 0 ? `Rose in ${Math.round(p.up * 100)}%` : `Fell in ${Math.round(p.down * 100)}%`; };
const what = (r) => `${r.name && r.name !== r.symbol ? `${r.name}. ` : ""}${TYPE[r.class]}${r.rank ? `, number ${r.rank} by market value` : ""}`;

function radarRow(r) {
  const p = r.past, n = p && p.n.toLocaleString("en-US");
  return h("li", { class: "radar" },
    h("div", { class: "sig-head" }, h("span", { class: "sig-sym" }, chartLink(r.symbol)), h("span", { class: "sig-dir" }, r.direction ? dir(r.direction) : h("span", { class: "muted" }, "No clear direction"))),
    h("div", { class: "sig-side num" }, livePrice(r), h("br"), liveChange(r, r.ret24), h("span", { class: "muted" }, " 24 hr")),
    h("p", { class: "muted small wide" }, `${what(r)}.`),
    r.direction ? h("p", { class: "wide" }, h("strong", {}, `${odds(r)} of ${n} similar past cases.`)) : null,
    r.direction ? [h("p", { class: "wide" }, "Long or short? ", h("strong", {}, action(plan(r.symbol))), plan(r.symbol).direction ? "" : `. ${plan(r.symbol).why}`), proof(plan(r.symbol)), helper(r, plan(r.symbol))] : null,
    r.suspicious && h("p", { class: "wide small mixed" }, "⚠ Small coin, sharp move and no news found. This can be a pump-and-dump."),
    h("details", { class: "wide" }, h("summary", {}, "Full explanation"),
      h("dl", {}, h("dt", {}, "What happened"), h("dd", {}, r.happened), r.why && [h("dt", {}, "What it may mean"), h("dd", {}, r.why)], r.class === "crypto" && catsOf(r.symbol).length > 0 && [h("dt", {}, "Categories"), h("dd", {}, catsOf(r.symbol).slice(0, 6).join(", "))], h("dt", {}, "What we measured"), h("dd", {}, `${r.facts.join("; ")}.`.replace(/^./, (c) => c.toUpperCase())),
        p && [h("dt", {}, "What happened after similar moves"), h("dd", {}, `Within 24 hours, ${Math.round(p.up * 100)}% rose and ${Math.round(p.down * 100)}% fell. ${Math.round(p.big_up * 100)}% rose 5% or more, and ${Math.round(p.big_down * 100)}% fell 5% or more.`)],
        !r.direction && [h("dt", {}, "Why there is no call"), h("dd", {}, p ? (p.n < 150 ? `Only ${p.n} similar past cases, which is too few to trust.` : "Past cases did not lean clearly or steadily enough to one side.") : "The past study covers crypto coins only.")],
        r.wrong && [h("dt", {}, "What could prove this wrong"), h("dd", {}, r.wrong)],
        h("dt", {}, "News"), h("dd", {}, r.news ? h("a", { href: safe(r.news.link), target: "_blank", rel: "noopener noreferrer" }, `${r.news.source}, ${ago(r.news.time)}: ${r.news.title}`) : "We found no recent headline that names it, so the reason for the move is unknown.")),
      r.watched && h("p", {}, h("a", { href: `#/asset/${r.symbol}` }, `Open the ${r.symbol} charts`))));
}
/* Early warning: a large move is likely, but its direction is not known. */
function bigRow(r) {
  const normal = r.range24 / r.typical;
  return h("li", { class: "radar" }, h("div", { class: "sig-head" }, h("span", { class: "sig-sym" }, chartLink(r.symbol)), h("span", { class: "sig-dir mixed" }, "◆ BIG MOVE")),
    h("div", { class: "sig-side num" }, livePrice({ ...r, class: "crypto" }), h("br"), liveChange({ ...r, class: "crypto" }, r.ret24), h("span", { class: "muted" }, " 24 hr")),
    h("p", { class: "muted small wide" }, `${what({ ...r, class: "crypto" })}.`),
    h("p", { class: "wide" }, h("strong", {}, `${whole(r.rate)} of ${r.n} similar past warnings moved 8% or more within 24 hours.`), ` The usual share is ${whole(app.big.usual)}.`),
    h("details", { class: "wide" }, h("summary", {}, "Full explanation"), h("p", {}, `It could go up or down. ${r.calm ? "The price has not moved much yet, so this is an early warning. " : ""}In the last day it swung ${whole(r.range24)} between its high and low${normal >= 1.2 ? `, ${normal.toFixed(1)} times its usual day` : ""}, and trading was ${r.volume.toFixed(1)} times its weekly average.`)));
}
function bigMoves() {
  const b = app.big, rows = (b && b.rows) || [], strong = rows.filter((r) => r.strong), rest = rows.filter((r) => !r.strong).slice(0, 8), t = app.track.big;
  if (!b || !b.usual) return null;
  return [h("h2", {}, "Big move likely in 24 hours"), h("p", {}, "This tells you a coin may swing hard soon, not which way. Do not go long or short because of this alone."),
    strong.length ? h("ul", { class: "signals wide-grid" }, strong.map(bigRow)) : h("p", { class: "muted" }, "No strong warnings right now."),
    rest.length > 0 && h("details", {}, h("summary", {}, `${rest.length} weaker warning${rest.length > 1 ? "s" : ""}`), h("ul", { class: "signals wide-grid" }, rest.map(bigRow))),
    h("p", { class: "muted small" }, `Tested on ${b.test_days} days the model had not seen, with ${b.coins} coins. ${t && t.n ? `Live results: ${t.hits} of ${t.n} strong warnings were right.` : "Live results: none yet."}`)];
}
function radar() {
  const rows = app.radar.rows, calls = rows.filter((r) => r.direction), rest = rows.filter((r) => !r.direction && r.score >= 30), s = app.radar.study, t = app.track.radar, min = app.minSamples, strong = ((app.big && app.big.rows) || []).some((r) => r.strong);
  return [h("h1", {}, calls.length ? `${calls.length} coin${calls.length > 1 ? "s" : ""} making unusual moves` : "No radar calls right now"),
    app.radar.error && h("p", { class: "note" }, app.radar.error),
    strong && bigMoves(),
    calls.length > 0 && [h("h2", {}, "Unusual moves with a lean"), h("p", {}, "UP or DOWN is where the price more often went in the next 24 hours after a similar move. It is a small lean, not a promise."), h("ul", { class: "signals wide-grid" }, calls.map(radarRow))],
    rest.length > 0 && sect("radar-rest", `Unusual, but no clear direction (${rest.length})`, h("ul", { class: "signals wide-grid" }, rest.map(radarRow))),
    !strong && bigMoves(),
    sect("radar-score", "How accurate is it?", h("p", {}, t.n ? `Live results: ${t.hits} of ${t.n} calls were right (${Math.round(t.rate * 100)}%). Always guessing the same direction would have been right ${Math.round(t.baseline * 100)}% of the time.${t.n < min ? " That is still too few calls to judge." : ""}` : "Live results: none yet. Each call is checked after 24 hours."),
    h("p", {}, `Past study: ${s.coins} coins over ${s.days} days. The calls were right a little more than half of the time, so expect many to be wrong. For comparison, on ordinary days coins rose ${Math.round(app.radar.normal.up * 100)}% and fell ${Math.round(app.radar.normal.down * 100)}% of the time.`),
    h("p", { class: "muted small" }, "Coins that have since disappeared are not in the study, which makes UP calls look better than they really are. Trading fees are not included in the UP and DOWN percentages, but they are included when we decide LONG or SHORT. Radar UP and DOWN calls do not send alerts."))];
}

/* What each view of the Correlation page compares. The gauges have no page of their own. */
const GAUGES = ["USDT.D", "BTC.D", "ALTS", "NASDAQ", "DXY", "VIX"], kind = (c) => () => app.assets.filter((a) => a.class === c).map((a) => a.symbol);
const SETS = { market: () => ["BTC", "ETH", "ALTS", "USDT.D", "BTC.D", "SP500", "NASDAQ", "VIX", "DXY", "GOLD", "OIL"], crypto: () => [...kind("crypto")(), "ALTS", "USDT.D", "BTC.D"],
  stock: () => ["BTC", "ETH", "SP500", "NASDAQ", "VIX", "COIN", "MSTR", "NVDA", "TSLA", "AAPL", "MSFT"], forex: () => ["BTC", "DXY", ...kind("forex")()], commodity: () => ["BTC", "DXY", "SP500", ...kind("commodity")()] };
const MEANS = [["USDT.D", "The share of the whole crypto market that is in USDT. It usually rises when traders sell coins and falls when they buy. We use this because the price of USDT itself stays near $1, so its correlation would mean nothing."],
  ["BTC.D", "The share of the whole crypto market that is in Bitcoin."], ["ALTS", "The total value of the altcoins, without stablecoins."], ["NASDAQ and SP500", "The two main US stock indexes."],
  ["VIX", "How much traders expect US stocks to swing. It usually rises when stocks fall."], ["DXY", "The strength of the US dollar against six other currencies."]];
const WEAK = 0.36; // With 30 days, smaller links often appear by chance.
function correlation() {
  const syms = SETS[grid]().filter((s) => app.corr.symbols.includes(s)), at = (s) => app.corr.symbols.indexOf(s);
  const of = (a, b) => app.corr.grid[at(a)][at(b)], two = (c) => c.toFixed(2).replace("-", "−");
  const pairs = syms.flatMap((a, i) => syms.slice(i + 1).map((b) => [a, b, of(a, b)])).filter((p) => p[2] !== null).sort((x, y) => y[2] - x[2]);
  const same = pairs.filter((p) => p[2] >= WEAK).slice(0, 5), opposite = pairs.filter((p) => p[2] <= -WEAK).reverse().slice(0, 5), name = (s) => (/\.D$/.test(s) ? h("a", { class: "sym", href: "#/dominance" }, s) : GAUGES.includes(s) ? h("span", { class: "sym" }, s) : h("a", { class: "sym", href: `#/asset/${s}` }, s));
  const fold = (s) => (/^[A-Z]{6}$/.test(s) ? [s.slice(0, 3), h("wbr"), s.slice(3)] : s); // EURUSD takes two lines on a phone.
  const list = (title, about, rows) => [h("h2", {}, title), h("p", { class: "small muted" }, about), h("ul", { class: "lines pairs" }, rows.map(([a, b, c]) => h("li", {}, h("span", {}, name(a), " and ", name(b)), h("span", { class: `num ${c < 0 ? "down" : "up"}` }, two(c)))))];
  return [h("h1", {}, "Correlation"), h("p", { class: "muted" }, `How closely daily moves matched over the last 30 finished days that both traded${app.corr.through ? `, through ${when(Date.parse(app.corr.through) / 1000, { month: "short", day: "numeric", timeZone: "UTC" })}` : ""}. Green means they moved together, red means opposite.`),
    chips([["market", "Market"], ["crypto", "Crypto"], ["stock", "Stocks"], ["forex", "Forex"], ["commodity", "Commodities"]], grid, (g) => { grid = g; render(); }),
    h("div", { class: "match" }, h("section", {}, h("div", { class: "heat-scroll", tabindex: 0, role: "region", "aria-label": "Correlation table" }, h("table", { class: "heat", style: `--n:${syms.length}` }, h("thead", {}, h("tr", {}, h("th", {}), syms.map((s) => h("th", { scope: "col" }, fold(s))))),
      h("tbody", {}, syms.map((a) => h("tr", {}, h("th", { scope: "row" }, GAUGES.includes(a) ? fold(a) : h("a", { href: `#/asset/${a}` }, h("span", {}, fold(a)))), syms.map((b) => {
        const c = of(a, b);
        if (a === b || c === null) return h("td", { class: "self" }, a === b ? "" : "–");
        const m = Math.round(Math.abs(c) ** 3 * 72); // Steeper than the number, so 0.95 and 0.80 look different, and pale enough to read.
        return h("td", { title: `${a} and ${b}: ${two(c)}`, style: `background:color-mix(in oklab, var(${c < 0 ? "--neg" : "--pos"}) ${m}%, var(--mid))` }, two(c));
      })))))),
      h("div", { class: "scale" }, h("span", {}, "−1 opposite"), h("span", { class: "ramp", "aria-hidden": "true" }), h("span", {}, "1 together")),
      h("p", { class: "small muted" }, "Tap a name on the left to see its trendline.")),
    h("section", {}, same.length > 0 && list("Move together", "The strongest links in the same direction.", same), opposite.length > 0 && list("Move opposite", "When one rises, the other usually falls.", opposite),
      h("p", { class: "small muted" }, "Numbers between −0.36 and 0.36 are weak and can be chance. Each day ends at midnight UTC, or at the close for stocks, so sites that end the day at another hour can show different numbers. A link can change, and it does not show that one causes the other."),
      h("details", {}, h("summary", {}, "What do these names mean?"), h("dl", {}, MEANS.map(([t, d]) => [h("dt", {}, t), h("dd", {}, d)]))))), averages()];
}
function averages() {
  const rows = Object.entries(app.track.groups).filter(([, g]) => g.n >= 3).sort((a, b) => b[1].n - a[1].n);
  return [h("h2", {}, "Average move after each type of news"), rows.length ? h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["News", "Cases", "Average, 24 hr"].map((t) => h("th", { scope: "col" }, t)))),
    h("tbody", {}, rows.map(([k, g]) => { const [e, c, d] = k.split("|"); return h("tr", {}, h("td", {}, `${app.labels[e] || "AI only"}, ${c}, called ${d}`), h("td", {}, g.n), h("td", {}, pct(g.avg_move, 2))); }))))
    : h("p", { class: "muted" }, "Shown after at least 3 finished cases of the same type.")];
}

function record() {
  const t = app.track, o = t.overall, min = app.minSamples;
  const line = (n, x) => h("tr", {}, h("td", {}, n), h("td", {}, x.n), h("td", {}, x.n ? `${Math.round(x.rate * 100)}%` : "–"), h("td", {}, x.n ? `${Math.round(x.baseline * 100)}%` : "–"));
  const summary = !o.n ? "No finished predictions yet. Each one is marked after 24 hours." : o.n < min ? `Only ${o.n} finished so far. That is too few to judge.`
    : o.rate > o.baseline ? "So far the signals beat simply always saying UP or always saying DOWN." : "So far the signals do not beat simply always saying UP or always saying DOWN. Do not rely on them.";
  /* Only what has a result gets a row. The rest is named in one line. */
  const kinds = [["All signals", o], ["Sent as alerts", t.alerted], ["Keyword rules", t.methods.rules], ["Gemini", t.methods.gemini], ["Open-source AI", t.methods.local], ["Radar calls", t.radar], t.trades && ["LONG and SHORT calls", t.trades], t.big && ["Big move warnings", { ...t.big, baseline: app.big.usual }], ...Object.entries(t.people).map(([n, x]) => [`News about ${n}`, x])].filter(Boolean);
  const done = kinds.filter(([, x]) => x.n), none = kinds.filter(([, x]) => !x.n).map(([n]) => n), now = Date.now() / 1000;
  const running = [...new Map(app.news.flatMap((s) => s.predictions).filter((p) => !p.result && p.due > now).map((p) => [p.id, p])).values()].sort((a, b) => a.due - b.due);
  return [h("h1", {}, "Record"), h("p", { class: "about muted" }, "How often the news signals were right."), h("div", { class: "split" }, h("section", {}, h("div", { class: "panel first" }, h("div", { class: "big" }, o.n ? `${o.hits} of ${o.n} right` : "0 finished"), h("p", {}, summary),
    o.n < min && [bar((o.n / min) * 100), h("p", { class: "small" }, `${o.n} of the ${min} results needed for a fair first look`)], h("p", { class: "muted small" }, `${t.open} predictions still running. Wrong ones are never removed.`)),
    h("h2", {}, "Who was right"), done.length > 0 && h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["", "Cases", "Right", "Simple guess"].map((x) => h("th", { scope: "col" }, x)))),
      h("tbody", {}, done.map(([n, x]) => line(n, x))))),
    none.length > 0 && h("p", { class: done.length ? "small muted" : "muted" }, `No results yet: ${none.join(", ")}.`),
    done.length > 0 && h("p", { class: "small muted" }, "“Simple guess” is the better of always saying UP or always saying DOWN. For big move warnings it is how often any coin moves that much."),
    t.trades && t.trades.n > 0 && h("p", {}, `LONG and SHORT calls averaged ${pct(t.trades.avg_net)} per trade after estimated fees.`)),
    h("section", {}, h("h2", { class: "first" }, "Finished predictions"), app.history.length ? results(app.history.slice(0, 8)) : h("p", { class: "empty" }, "Nothing finished yet."), app.history.length > 8 && sect("rec-old", `${app.history.length - 8} older predictions`, results(app.history.slice(8))),
    running.length > 0 && sect("rec-next", "Next results", results(running.slice(0, 6))),
    sect("rec-alerts", "Alerts sent", app.alerts.length || newsAlerts().length ? h("ul", { class: "list" }, newsAlerts().map((a) => h("li", {}, h("div", { class: "row" }, h("span", {}, h("strong", {}, a.text)), h("span", { class: "r small muted" }, `sent ${when(a.time)}`)))), app.alerts.map((a) => h("li", {}, h("div", { class: "row" }, h("span", {}, h("span", { class: "sym" }, chartLink(a.symbol)), " ", a.action ? action(a) : dir(a.direction)), h("span", { class: "r small muted" }, when(a.time)), h("span", { class: "small" }, a.why))))) : h("p", { class: "empty" }, "No alerts yet.")))), ...trainingPanel()];
}
/* The training runs on GitHub (tools/nightly.mjs), so it goes on while every device here is off. */
function trainedName(id) {
  const [frame, what, exit] = id.split("|"), way = what.endsWith("-1") ? -1 : 1, key = what.replace(/-?1$/, "");
  if (!key.startsWith("play:")) return `${setupName(key, way)} ${wayName(way)}, ${frameName(frame)}, ${SETUP_EXITS[exit]?.name || exit}`;
  const [, tab, setup] = key.split(":");
  return `${tab === "range" ? "Range play" : "RektProof"}, ${setup === "best" ? "Best pair" : PLAY_TABS[tab]().setups[setup]?.name || setup} ${wayName(way)}, ${frameName(frame)}`;
}
/* Only Binance can say which new listings are coins and which are stocks. That answer is kept, so it is asked once for each new name. */
async function coinsOnly(names) {
  let kinds = {};
  try { kinds = JSON.parse(localStorage.getItem("coinKinds") || "{}"); } catch { /* Asked again. */ }
  if (names.some((s) => !kinds[s])) {
    const all = new Map((await getFrom(limits.futures, `${FUTURES}/fapi/v1/exchangeInfo`, 1)).symbols.map((x) => [x.symbol, x.underlyingType]));
    kinds = Object.fromEntries(names.map((s) => [s, all.get(`${s}USDT`) || kinds[s] || "gone"]));
    try { localStorage.setItem("coinKinds", JSON.stringify(kinds)); } catch { /* Asked again. */ }
  }
  return names.filter((s) => kinds[s] === "COIN");
}
/* Why the losses of the followed setups lost, from the training. why: losses of each kind, then the losses and wins with Bitcoin against them. */
function lossesOf(named) {
  const n = LOSS_KINDS.length, rows = named.filter((x) => x.why).map((x) => { const l = x.why.slice(0, n), lost = l.reduce((a, v) => a + v, 0), top = Math.max(...l); return { name: x.name, lost, won: x.n - lost, top, main: LOSS_KINDS.filter((_, i) => l[i] === top).map((k) => LOSS_NAMES[k]).join("; "), lostBtc: x.why[n], wonBtc: x.why[n + 1] }; }).filter((x) => x.lost);
  return tuck("training-losses", "Why their losses lost", rows.length ? h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["Setup", "Main reason", "Losses", "Losses with Bitcoin against", "Wins with Bitcoin against"].map((x) => h("th", { scope: "col" }, x)))), h("tbody", {}, rows.map((x) => h("tr", {}, h("td", {}, x.name), h("td", {}, `${x.main} (${x.top})`), h("td", {}, x.lost), h("td", {}, `${x.lostBtc} of ${x.lost}`), h("td", {}, x.won ? `${x.wonBtc} of ${x.won}` : "–")))))) : h("p", {}, "No loss has been read yet."), h("p", { class: "small muted" }, "In our long tests of the 4h signal with the Small stop, a turn of Bitcoin was the main reason in 67% of the losses in the older period and 50% in the later one. Nobody knows that turn before the entry. We tested six warning signs, and none was clear in both periods, so the robot keeps counting but changes no rule by itself."));
}
function trainingPanel() {
  const box = h("section", { class: "panel training" }, h("p", { class: "muted" }, "Loading…"));
  const table = (rows) => h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["Setup", "Trades", "Won", "Each, after fees"].map((x) => h("th", { scope: "col" }, x)))),
    h("tbody", {}, rows.map((x) => h("tr", {}, h("td", {}, x.name || trainedName(x.id)), h("td", {}, x.n), h("td", {}, x.n ? whole(x.won) : "–"), h("td", { class: x.n ? (x.each > 0 ? "up" : "down") : null }, x.n ? share(x.each) : "–"))))));
  const some = (l, name) => { const d = l.filter((x) => x !== null); return { name, n: d.length, won: d.filter((x) => x > 0).length / (d.length || 1), each: d.reduce((a, x) => a + x, 0) / (d.length || 1) }; };
  get("data/training.json").then(async (t) => {
    const day = (s) => when(Date.parse(`${s}T00:00:00Z`) / 1000, { month: "short", day: "numeric", year: "numeric" }), good = [...t.named.filter((x) => x.ok), ...t.passed], fresh = h("div", {}, h("p", { class: "muted" }, "Loading…"));
    box.replaceChildren(...[h("p", { class: "leader" }, good.length ? `${good.length} setup${good.length === 1 ? "" : "s"} passed on new candles` : t.trades ? "Nothing has passed on new candles yet" : "The test has started"),
      h("p", {}, t.trades ? `${t.trades.toLocaleString("en-US")} pretend trades of ${t.tried} setups and exits since ${day(t.start)}, on ${t.coins} large coins.` : `It counts signals from ${day(t.start)}. The first results come when those pretend trades end.`), h("p", { class: "small muted" }, `Last training ${when(t.at)}, with candles until ${when(t.through)}. It runs on GitHub every hour, also when your laptop and phone are off.`),
      good.length > 0 && table(good), h("h3", {}, "The setups we follow"), table(t.named), lossesOf(t.named), h("h3", {}, "New coin short"), fresh,
      t.best.length > 0 && [h("h3", {}, "Doing best now"), h("p", { class: "small muted" }, `The best 5 of ${t.tried}. With so many, some look good by luck, so do not follow them yet.`), table(t.best)],
      tuck("training-help", "How this test works", h("p", {}, "Our earlier tests used old candles, and those have been studied many times. This test uses only candles that came after the rules were made, so it cannot be fitted to the past."), h("p", {}, `To pass, a setup needs ${t.least} trades or more over at least 60 days, and a profit that is very unlikely to be luck. A setup that passes does not become a signal by itself.`), h("p", { class: "small muted" }, "Every signal counts by itself, also when the coin already has a bid, so the numbers differ a little from History. The newest hours use Binance spot prices. About a day later the futures prices replace them, so a result can still change a little. Results are after 0.2% fees, without funding. All trades are pretend."))].flat().filter(Boolean));
    try {
      const coins = await coinsOnly(t.fresh.map(([s]) => s)), rows = t.fresh.filter(([s]) => coins.includes(s)), open = rows.filter((x) => x[3] === null || x[4] === null).length;
      fresh.replaceChildren(table([some(rows.map((x) => x[3]), "Take profit 20%, stop 20%"), some(rows.map((x) => x[4]), "Take profit 20%, stop 10%")]), h("p", { class: "small muted" }, `Practice: a pretend short 12 to 28 hours after a coin is listed on Binance futures, when sellers are ahead. ${rows.length} coin${rows.length === 1 ? "" : "s"} since ${day(t.newStart)}, ${open} still open. Stocks are left out.`));
    } catch { fresh.replaceChildren(h("p", { class: "small muted" }, "Binance did not say which new listings are coins, so this part is empty for now.")); }
  }).catch(() => box.replaceChildren(h("p", { class: "muted" }, "No training result yet. The first one comes within an hour.")));
  return [h("h2", {}, "Training"), box];
}
const results = (rows) => h("ul", { class: "list" }, rows.map((p) => h("li", {}, h("a", { class: "row", href: `#/asset/${p.symbol}` },
  h("span", {}, h("span", { class: "sym" }, p.symbol), " ", dir(p.direction)), h("span", { class: "r" }, p.result ? (p.result.hit ? "✓ Right" : "✗ Wrong") : "Running"),
  h("span", { class: "small muted" }, `${app.labels[p.event] || "AI only"} · ${when(p.created)}`), h("span", { class: "r small" }, p.result ? change(p.result.move) : `Due ${when(p.due)}`)))));

/* Line chart on one shared axis. series: [{name, color, points:[[t, v]], dash}]. It redraws itself at any size.
   candles gives [time, open, high, low, close] rows, drawn in place of the first line. step is the seconds in one candle and recent is how many to show at first.
   bands gives [{ points: [[t, one edge, other edge], ...], color, fill, edge }], shaded areas behind the candles. */
let charts = 0;
function chart(series, { fmt, axis, marks = [], range = null, zero = false, strip = null, candles = null, bands = null, plot: drawing = null, trades = null, pane = null, step: size = 0, recent = 0, deep = null, label }) { // deep: { older(), nodes(scale) } for a chart that can go back as far as there are candles, with drawings on it.
  const id = `chart${++charts}`, all = series.flatMap((s) => s.points), main = series[0].points, daily = label.includes("Correlation");
  const back = h("g", {}), front = h("g", {}), svg = h("svg", { role: "img", "aria-label": label }, back, front), tip = h("div", { class: "tip", hidden: true });
  const box = h("div", { class: "chart live-chart", tabindex: 0, role: "group", "aria-label": `${label}. Use plus and minus to zoom, arrow keys to move, 0 to reset.` }, svg, tip);
  let first = Math.min(...all.map((p) => p[0])), last = Math.max(...all.map((p) => p[0])) + size / 2, following = false, moving = false, view = null, manual = null, scale = null, hover = null, frame = 0;
  const near = (pts, t) => pts.reduce((a, b) => (Math.abs(b[0] - t) < Math.abs(a[0] - t) ? b : a));
  const start = () => { const w = recent * size; return recent ? (deep ? [last - w * (trades ? 0.73 : 1), last + w * (trades ? 0.27 : 0.06)] : [Math.max(first, last - w), last]) : null; };
  view = start();
  const level = (pts, t) => { const k = pts.findIndex((p) => p[0] >= t), i = k < 0 ? pts.length - 1 : Math.max(1, k), a = pts[i - 1], b = pts[i]; return a[1] + ((b[1] - a[1]) * (Math.max(a[0], Math.min(b[0], t)) - a[0])) / (b[0] - a[0] || 1); };
  function draw() {
    frame = 0;
    const W = box.clientWidth;
    if (!W) return;
    const large = Boolean(box.closest(".filled")), small = W < 560, H = Math.round(large ? Math.max(180, innerHeight - box.getBoundingClientRect().top - 14) : small ? 250 : Math.min(460, W * 0.42)) + (pane && !large ? (small ? 96 : 120) : 0), below = pane ? (large ? Math.round(Math.min(150, H * 0.26)) : small ? 96 : 120) : 0, L = 2, R = Math.max(70, 18 + 8 * Math.max(...series.map((s) => (axis || fmt)(s.points.at(-1)[1]).length))), T = 14, B = 28 + below, X1 = W - R, plot = H - T - B;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const [t0, t1] = view || [first, last], ink = [[], []];
    if (deep && t0 < first + (t1 - t0) * 0.4) deep.older();
    const near = (pts) => { if (!deep) return pts; const a = pts.findIndex((p) => p[0] >= t0), b = pts.findIndex((p) => p[0] > t1); return pts.slice(Math.max(0, (a < 0 ? pts.length : a) - 2), b < 0 ? pts.length : b + 2); };
    let lo, hi;
    if (manual) [lo, hi] = manual;
    else if (range) [lo, hi] = typeof range === "function" ? range() : range;
    else {
      const seen = series.flatMap((s) => [...s.points.filter((p) => p[0] >= t0 && p[0] <= t1).map((p) => p[1]), level(s.points, t0), level(s.points, t1)]);
      if (candles) for (const c of candles()) if (c[0] >= t0 && c[0] <= t1) seen.push(c[2], c[3]);
      if (bands) for (const b of bands()) for (const [t, a, z] of b.points) if (t >= t0 && t <= t1) seen.push(a, z);
      if (trades) seen.push(...tradeValues(trades(), t0, t1));
      lo = Math.min(...seen); hi = Math.max(...seen);
      if (drawing) { const far = (hi - lo) / 3; for (const z of drawing().zones) { if (z.high > hi && z.high < hi + far) hi = z.high; if (z.low < lo && z.low > lo - far) lo = z.low; } } // Levels just outside are shown too.
      const pad = (hi - lo || Math.abs(hi) || 1) * 0.08; lo -= pad; hi += pad;
    }
    const x = (t) => L + ((t - t0) / (t1 - t0 || 1)) * (X1 - L), y = (v) => T + (1 - (v - lo) / (hi - lo)) * plot;
    scale = { W, H, L, T, B, X1, below, plot, t0, t1, lo, hi, x, y };
    if (deep) ink.splice(0, 2, ...deep.nodes(scale));
    const rough = (hi - lo) / Math.max(2, plot / 60), ten = 10 ** Math.floor(Math.log10(rough)), step = [1, 2, 5, 10].map((k) => k * ten).find((s) => s >= rough), ticks = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(Math.abs(v) < step / 1e6 ? 0 : v);
    const every = TIMES.find((s) => (t1 - t0) / s <= (X1 - L) / (small ? 85 : 115)) || (t1 - t0 > 94608000 ? 31536000 * Math.ceil((t1 - t0) / 31536000 / ((X1 - L) / 85)) : 7776000), zone = new Date(t1 * 1000).getTimezoneOffset() * 60, times = [];
    for (let t = Math.ceil((t0 - zone) / every) * every + zone; t <= t1; t += every) if (x(t) > 22 && x(t) < X1 - 20) times.push(t);
    const path = (pts) => curve(pts.map((p) => [x(p[0]), y(p[1])])), solid = series.filter((s) => !s.dash), fill = solid.length === 1 && !zero && !candles && !bands;
    /* The latest value of each line, in its color, on the scale. */
    const ends = solid.map((s) => ({ color: s.color, v: s.points.at(-1)[1], y: Math.min(H - B - 9, Math.max(T + 9, y(s.points.at(-1)[1]))) })).sort((a, b) => a.y - b.y);
    if (ends.length === 2 && ends[1].y - ends[0].y < 20) { const mid = Math.min(H - B - 19, Math.max(T + 19, (ends[0].y + ends[1].y) / 2)); ends[0].y = mid - 10; ends[1].y = mid + 10; }
    if (ends.length > 2) { // Push labels down where they touch, then back up from the bottom.
      ends.forEach((e, i) => { if (i) e.y = Math.max(e.y, ends[i - 1].y + 21); });
      for (let i = ends.length - 1, floor = H - B - 9; i >= 0; i--) { ends[i].y = Math.min(ends[i].y, floor); floor = ends[i].y - 21; }
    }
    back.replaceChildren(
      h("defs", {}, h("clipPath", { id }, h("rect", { x: L, y: T, width: X1 - L, height: plot })), pane && h("clipPath", { id: `${id}r` }, h("rect", { x: L, y: H - B, width: X1 - L, height: below })), h("linearGradient", { id: `${id}f`, x1: 0, y1: 0, x2: 0, y2: 1 }, h("stop", { offset: 0, "stop-color": "var(--s1)", "stop-opacity": 0.32 }), h("stop", { offset: 1, "stop-color": "var(--s1)", "stop-opacity": 0 }))),
      ...ticks.flatMap((v) => [h("line", { x1: L, x2: X1, y1: y(v), y2: y(v), stroke: "var(--grid)" }), !ends.some((e) => Math.abs(e.y - y(v)) < 17) && h("text", { x: X1 + 8, y: y(v) + 4 }, (axis || fmt)(v))].filter(Boolean)),
      ...times.flatMap((t) => [h("line", { x1: x(t), x2: x(t), y1: T, y2: H - 28, stroke: "var(--grid)" }), h("text", { x: x(t), y: H - 8, "text-anchor": "middle" }, (t - zone) % 86400 ? when(t, { hour: "numeric", minute: "2-digit" }) : when(t, t1 - t0 > 34560000 ? { month: "short", year: "numeric" } : { month: "short", day: "numeric" }))]),
      h("g", { "clip-path": `url(#${id})` }, zero && h("line", { x1: L, x2: X1, y1: y(0), y2: y(0), stroke: "var(--ink-2)", "stroke-dasharray": "3 4" }),
        fill && h("path", { d: `${path(main)}L${x(main.at(-1)[0]).toFixed(1)},${H - B}L${x(main[0][0]).toFixed(1)},${H - B}Z`, fill: `url(#${id}f)` }),
        bands && bands().flatMap((b) => bandShapes(b, x, y, t0, t1)),
        drawing && drawing().zones.map((z) => { const top = y(z.high), tall = Math.max(3, y(z.low) - top); return h("rect", { x: Math.max(L, x(z.from)), y: top - (tall === 3 ? 1.5 : 0), width: Math.max(0, X1 - Math.max(L, x(z.from))), height: tall, fill: z.way > 0 ? "var(--pos)" : "var(--neg)", "fill-opacity": 0.2 }); }),
        candles && candles().filter((c) => c[0] >= t0 - size && c[0] <= t1 + size).map(([t, o, top, low, c, tint]) => { // Green closed higher than it opened, red lower.
          const color = tint || (c >= o ? "var(--pos)" : "var(--neg)"), w = Math.max(1, (x(t0 + size) - x(t0)) * 0.7);
          return [h("line", { x1: x(t), x2: x(t), y1: y(top), y2: y(low), stroke: color, "stroke-width": Math.min(1.5, w) }), h("rect", { class: "candle", x: x(t) - w / 2, y: y(Math.max(o, c)), width: w, height: Math.max(1, Math.abs(y(o) - y(c))), fill: color })];
        }),
        series.filter((s) => (!candles || s !== series[0]) && near(s.points).length > 1).map((s) => h("path", { d: path(near(s.points)), fill: "none", stroke: s.color, "stroke-width": s.width || (s.dash ? 2 : large ? 3 : 2.5), "stroke-linejoin": "round", "stroke-linecap": "round", "stroke-dasharray": s.dash ? "7 7" : null })),
        pane && pane().marks.filter((m) => m.to >= t0 && m.from <= t1).map((m) => divergenceLine(m, x, y, m.price)),
        drawing && drawing().lines.map(([a, v, b, w]) => h("line", { class: "plot-line", x1: x(a), y1: y(v), x2: x(b), y2: y(w) })),
        drawing && zoneNames(drawing().zones.filter((z) => z.low < hi && z.high > lo), y).map(([z, at]) => h("text", { class: "zone-name", x: L + 6, y: at }, z.text)),
        trades && tradeShapes(trades(), scale),
        series.filter((s) => s.dots).flatMap((s) => s.points.filter((p) => p[0] >= t0 && p[0] <= t1).map((p) => h("circle", { cx: x(p[0]), cy: y(p[1]), r: 2.2, fill: s.color }))),
        strip && strip().filter((b) => b.to >= t0 && b.from <= t1).map((b) => h("rect", { x: x(b.from), y: H - B - 10, width: Math.max(0.5, x(b.to) - x(b.from) + 0.4), height: 10, fill: b.v > 0 ? "var(--pos)" : b.v < 0 ? "var(--neg)" : "var(--axis)" })),
        marks.filter((m) => m.t >= t0 && m.t <= t1).map((m) => h("circle", { cx: x(m.t), cy: y(level(main, m.t)), r: 5, fill: "var(--surface)", stroke: "var(--ink)", "stroke-width": 2 })), ink[0]),
      ...solid.map((s) => s.points.at(-1)).map((p, i) => [p, solid[i].color]).filter(([p], i) => !(candles && !i) && p[0] <= t1 && p[1] >= lo && p[1] <= hi).map(([p, color]) => h("circle", { cx: x(p[0]), cy: y(p[1]), r: 4.5, fill: color, stroke: "var(--surface)", "stroke-width": 2 })),
      ...ends.flatMap((e) => [h("rect", { x: X1 + 4, y: e.y - 10, width: R - 5, height: 20, rx: 4, fill: "var(--surface)", stroke: e.color, "stroke-width": 2 }), h("text", { class: "value", x: X1 + 9, y: e.y + 4 }, (axis || fmt)(e.v))]), ...(pane ? paneShapes(pane(), { x, L, X1, t0, t1, top: H - B + 14, bottom: H - 32, id }) : []), ...ink[1]);
    cross();
  }
  function cross() {
    const g = scale, [hx, hy] = hover || [-1, -1];
    if (!g || hx < g.L || hx > g.X1 || hy < g.T || hy > g.H - 28) { tip.hidden = true; return front.replaceChildren(); }
    const t = g.t0 + ((hx - g.L) / (g.X1 - g.L)) * (g.t1 - g.t0), p = near(main.filter((q) => q[0] >= g.t0 && q[0] <= g.t1).length ? main.filter((q) => q[0] >= g.t0 && q[0] <= g.t1) : main, t), px = g.x(p[0]), solid = series.filter((s) => !s.dash);
    const day = daily ? { month: "short", day: "numeric" } : last - first > 34560000 ? { month: "short", day: "numeric", year: "numeric" } : undefined, news = marks.filter((m) => Math.abs(m.t - p[0]) < (g.t1 - g.t0) / 40).slice(0, 2);
    front.replaceChildren(h("path", { d: `M${px},${g.T}V${g.H - 28}${hy < g.H - g.B ? `M${g.L},${hy}H${g.X1}` : ""}`, stroke: "var(--ink-2)", "stroke-dasharray": "4 4", fill: "none" }),
      ...(hy < g.H - g.B ? [h("rect", { x: g.X1 + 4, y: hy - 10, width: g.W - g.X1 - 5, height: 20, rx: 4, fill: "var(--raise)", stroke: "var(--axis)" }), h("text", { class: "mark", x: g.X1 + 9, y: hy + 4 }, (axis || fmt)(g.hi - ((hy - g.T) / g.plot) * (g.hi - g.lo)))] : []),
      h("g", { "clip-path": `url(#${id})` }, solid.slice(candles ? 1 : 0).map((s) => { const q = near(s.points, p[0]); return h("circle", { cx: g.x(q[0]), cy: g.y(q[1]), r: 5, fill: "var(--surface)", stroke: s.color, "stroke-width": 2.5 }); })));
    const k = candles && candles().find((c) => c[0] === p[0]);
    tip.replaceChildren(h("div", {}, when(p[0], day)), ...(k ? ["Open", "High", "Low", "Close"].map((n, i) => h("div", {}, `${n}: ${fmt(k[i + 1])}`)) : []), ...solid.slice(k ? 1 : 0).map((s) => h("div", {}, `${s.name}: ${fmt(near(s.points, p[0])[1])}`)), ...(pane ? [h("div", {}, `RSI: ${near(pane().line, p[0])[1].toFixed(0)}`)] : []), ...news.map((m) => h("div", {}, m.text)));
    tip.hidden = false;
    tip.style.left = px > g.X1 / 2 ? "auto" : `${px + 14}px`; tip.style.right = px > g.X1 / 2 ? `${g.W - px + 14}px` : "auto";
  }
  const again = () => { if (!frame) frame = requestAnimationFrame(draw); };
  const show = (t0, t1) => {
    if (deep) { const w = Math.max(12 * size, Math.min(700 * size, t1 - t0)), end = Math.max(first + w * 0.3, Math.min(last + w * 0.6, t1)); view = [end - w, end]; return again(); } // Room on the right, to draw ahead of the price.
    const w = Math.max((last - first) / 40, t1 - t0), end = Math.max(first + w, Math.min(last, t1)); view = w >= (last - first) * 0.995 ? null : [end - w, end]; again(); };
  const c = box.control = {
    get scale() { return scale; }, get zoomed() { return [view, manual]; }, set zoomed(z) { [view, manual] = z; again(); }, hover(p) { hover = p; cross(); }, idle: () => !view, reset() { view = deep ? start() : null; manual = null; again(); }, draw: again,
    /* The newest price becomes the last point of the line. */
    live(v) { const p = [Date.now() / 1000, v], end = view && view[1] >= last - 1; if (following) main.pop(); following = true; main.push(p); last = p[0]; if (end) view = [last - (view[1] - view[0]), last]; again(); },
    /* New points for every line. The zoom stays, and moves along when it shows the newest price. */
    update(lists) { const end = view && view[1] >= last - 1, was = last; series.forEach((s, i) => s.points.splice(0, s.points.length, ...lists[i])); first = main[0][0]; last = main.at(-1)[0] + size / 2; moving = true; if (end) view = deep ? view.map((t) => t + last - was) : [last - (view[1] - view[0]), last]; again(); },
    zoom(f, at) { if (!scale) return; const [a, b] = view || [first, last], m = at ?? (moving && b >= last - 1 ? b : (a + b) / 2); show(m - (m - a) * f, m + (b - m) * f); },
    zoomY(f, at) { if (!scale) return; const { lo, hi } = scale, m = at ?? (lo + hi) / 2; manual = [m - (m - lo) * f, m + (hi - m) * f]; again(); },
    drag(seconds, pixels) { if (manual) { const up = (pixels / scale.plot) * (scale.hi - scale.lo); manual = [scale.lo + up, scale.hi + up]; } if (view) show(view[0] - seconds, view[1] - seconds); again(); },
  };
  gestures(box, svg, c);
  new ResizeObserver(again).observe(box);
  return box;
}
/* Where the name of each level goes. The levels nearest to the price come first, and a name that would touch another is left out. */
function zoneNames(zones, y) {
  const out = [];
  for (const z of [...zones].sort((a, b) => a.near - b.near)) { const at = z.way > 0 ? y(z.low) + 13 : y(z.high) - 5; if (out.every(([, b]) => Math.abs(at - b) > 13)) out.push([z, at]); }
  return out;
}
/* Neighbouring pieces of a band with the same color become one shape. color: (point) => css color. */
function bandShapes(b, x, y, t0, t1) {
  const from = Math.max(0, b.points.findIndex((p) => p[0] >= t0) - 1), last = b.points.findIndex((p) => p[0] > t1), pts = b.points.slice(from, last < 0 ? undefined : last + 1), out = [];
  for (let i = 1; i < pts.length;) {
    const color = b.color(pts[i]), run = [pts[i - 1]];
    while (i < pts.length && b.color(pts[i]) === color) run.push(pts[i++]);
    const side = (k) => run.map((p) => `${x(p[0]).toFixed(1)},${y(p[k]).toFixed(1)}`), top = side(1), low = side(2);
    if (!b.single) out.push(h("path", { d: `M${top.join("L")}L${low.reverse().join("L")}Z`, fill: color, "fill-opacity": b.fill }));
    out.push(...(b.single ? [top] : [top, low]).map((l) => h("path", { d: `M${l.join("L")}`, fill: "none", stroke: color, "stroke-opacity": b.edge, "stroke-width": b.thick || 1.5 })));
  }
  return out;
}
/* A chart with its title and its own zoom and full screen buttons. stage() gives a larger part to fill the screen with, which stays when the chart in it is replaced. go is the arrow to TradingView. */
function chartPanel(title, about, lines, box, table, stage, go) {
  const c = box.control, panel = h("section", { class: "panel chart-panel" });
  const full = tool("Full screen", () => fullScreen(stage ? stage() : panel, full, c.draw));
  if (stage && bigger && bigger.part === stage()) { full.textContent = "Exit full screen"; Object.assign(bigger, { button: full, after: c.draw }); }
  panel.append(h("div", { class: "chart-head" }, h("div", {}, h("h2", {}, title), about && h("p", { class: "small muted" }, about)), h("div", { class: "chips", role: "group", "aria-label": `View of ${title}` }, tool("+", () => c.zoom(0.7), "Zoom in"), tool("−", () => c.zoom(1.4), "Zoom out"), tool("Reset", c.reset), full, go)), ...(lines ? [lines] : []), box, table);
  return panel;
}
const legend = (rows) => h("div", { class: "legend" }, rows.map(([n, c, k]) => h("span", { style: `--c:${c}`, class: k || "" }, n)));
const asTable = (heads, rows) => h("details", {}, h("summary", {}, "Show as table"), h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, heads.map((t) => h("th", { scope: "col" }, t)))), h("tbody", {}, rows.map((r) => h("tr", {}, r.map((c) => h("td", {}, c))))))));

async function asset(sym) {
  const a = app.assets.find((x) => x.symbol === sym);
  if (!a) { // Radar alerts can be about coins without their own chart page.
    const r = app.radar.rows.find((x) => x.symbol === sym);
    return [h("h1", {}, sym), r ? h("ul", { class: "signals" }, radarRow(r)) : h("p", { class: "muted" }, "This coin is no longer on the radar."), h("p", {}, h("a", { href: "#/radar" }, "Open the radar"))];
  }
  if (a.price === undefined) return [h("h1", {}, a.name), h("p", { class: "empty" }, "No price available right now, so there are no signals for it.")];
  const d = await get(`data/assets/${encodeURIComponent(sym)}.json`);
  let priceLine;
  const g = signal(sym), base = d.series[0][1], end = d.trend ? d.trend[1] / d.trend[0] - 1 : 0;
  const trend = Math.abs(end) < 0.01 ? "flat" : end > 0 ? "rising" : "falling";
  const marks = d.predictions.map((p) => ({ t: p.created, text: `${app.labels[p.event] || "AI signal"}: ${p.direction > 0 ? "UP" : "DOWN"}` }));
  const out = [h("a", { class: "back", href: "#/" }, "Back to all signals"), h("h1", {}, a.name), h("div", { class: "big" }, livePrice(d), " ", h("span", { style: "font-size:17px" }, liveChange(d, d.change24))), h("p", { class: "muted small" }, `${d.provider}, change over 24 hours${d.class === "crypto" && catsOf(sym).length ? `. Category: ${catsOf(sym).join(", ")}` : ""}`), d.class === "crypto" && app.live.markets && h("p", { class: "muted small" }, `Available on: ${venues(sym)}.`),
    d.stale && h("p", { class: "note" }, "This price is old, so no new signals are made for it."),
    h("section", { class: "panel" }, h("h2", { class: "sig-dir" }, action(plan(sym))), h("p", {}, plan(sym).why), proof(plan(sym)), helper(a, plan(sym))),
    g && h("section", { class: "panel" }, h("h2", {}, "News: ", verdict(g)),
      g.mixed && h("p", {}, `The news disagrees: ${g.up} up, ${g.down} down.`),
      g.calls.map(({ p, s }) => h("div", { class: "reason" }, h("p", {}, g.mixed && [dir(p.direction), " "], s.title),
        h("p", { class: "small muted" }, `${trust(p)}. ${p.confirmed ? "Confirmed" : "Not confirmed yet"}. Result due ${when(p.due)}.`), p.notes.map((n) => h("p", { class: "small" }, `${n}.`)),
        h("details", {}, h("summary", {}, "Read why"), p.event && h("p", {}, `Type of news: ${app.labels[p.event]}`), analysis(s.analysis), articles(s))))),
    chartPanel(`30-day trend: ${trend}`, null, legend([["Price", "var(--s1)"], ["Trendline", "var(--ink-2)", "dash"], ...(marks.length ? [["News signal", "var(--ink)", "dot"]] : [])]),
      priceLine = chart([{ name: "Price", color: "var(--s1)", points: [...d.series] }, ...(d.trend ? [{ name: "Trendline", color: "var(--ink-2)", dash: true, points: [[d.series[0][0], d.trend[0]], [d.series.at(-1)[0], d.trend[1]]] }] : [])], { fmt: price, axis: (v) => v.toLocaleString("en-US", { maximumSignificantDigits: 5 }), marks, label: `${sym} price over 30 days, ${trend}` }),
      asTable(["Date", "Price"], d.series.filter((_, i) => i % 6 === 0).map((p) => [when(p[0]), price(p[1])])), null, tvGo(tvAsset(a), a.name, "4h"))];
  if (d.class === "crypto" && !d.stale) { priceLine.dataset.line = sym; }
  if (d.peer) {
    const p = d.peer, b2 = p.series[0][1], rel = (s, b) => s.map(([t, v]) => [t, v / b - 1]), roll = p.rolling.map(([t, v]) => [Date.parse(t) / 1000, v]);
    out.push(chartPanel(`Moves most like ${p.symbol}`, `Correlation ${p.corr.toFixed(2).replace("-", "−")}${p.corr < 0 ? ", so they usually move opposite ways" : ""}. Both lines start at 0%.`, legend([[sym, "var(--s1)"], [p.symbol, "var(--s2)"]]),
      chart([{ name: sym, color: "var(--s1)", points: rel(d.series, base) }, { name: p.symbol, color: "var(--s2)", points: rel(p.series, b2) }], { fmt: (v) => pct(v), zero: true, label: `${sym} and ${p.symbol}, change over 30 days` }),
      asTable(["", "30-day change"], [[sym, pct(d.series.at(-1)[1] / base - 1)], [p.symbol, pct(p.series.at(-1)[1] / b2 - 1)]])));
    if (roll.length > 5) out.push(chartPanel(`Is the link with ${p.symbol} getting stronger?`, "Correlation over the previous 30 shared trading days.", null,
      chart([{ name: "Correlation", color: "var(--s1)", points: roll }], { fmt: (v) => v.toFixed(2).replace("-", "−"), range: [-1, 1], zero: true, label: `Correlation of ${sym} and ${p.symbol} over time` }),
      asTable(["Date", "Correlation"], p.rolling.filter((_, i) => i % 7 === 0).map(([t, v]) => [t, v.toFixed(2)]))));
  }
  out.push(h("h2", {}, "Past signals"), d.predictions.length ? results(d.predictions) : h("p", { class: "empty" }, "None yet."));
  return out;
}

async function get(url, rush) {
  const r = url.startsWith(REST) ? await ask(gate, url, unitsOf(url), rush) : await fetch(url, { cache: "no-cache" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
/* The menu: four things to do, and under each its own pages. */
const GROUPS = [["Today", [["", "Overview"], ["calendar", "Calendar"], ["record", "Record"]]],
  ["Scanner", [["tools/setupbids", "Setup bids"], ["tools/setups", "Setups"], ["tools/watch", "Watchlist"], ["tools/tryout", "Try-out"], ["tools/range", "Range play"], ["tools/rektproof", "RektProof"], ["tools/guides", "Indicators"], ["tools/ema", "EMA 36"], ["radar", "Radar"]]],
  ["Strategies", [["tools/bids", "Strategy bids"], ["tools/crash", "Crash buy"], ["tools/panic", "Panic buy"], ["tools/picks", "Monitor picks"]]],
  ["Market", [["tools/pulse", "Pulse"], ["dominance", "BTC.D"], ["tools/total3", "TOTAL3"], ["tools/volatility", "Volatility"], ["correlation", "Correlation"], ["spaghetti", "Spaghetti"], ["tools/emotions", "Market emotions"]]]];
$("menu").append(...GROUPS.map(([name, pages]) => h("a", { href: `#/${pages[0][0]}` }, name)));
function paintMenu(page, arg) {
  const at = page === "asset" ? "" : page === "coin" ? paintMenu.at || "tools/setups" : page === "tools" ? `tools/${tabOf(KIT_VIEWS.includes(arg) ? arg : kit.lastTime[arg] || kit.view)}` : page, group = Math.max(0, GROUPS.findIndex(([, l]) => l.some(([p]) => p === at)));
  paintMenu.at = at; // The page of a coin keeps the menu where you came from.
  [...$("menu").querySelectorAll("a")].forEach((a, n) => (n === group ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
  $("pages").replaceChildren(...GROUPS[group][1].map(([p, name]) => h("a", { href: `#/${p}`, "aria-current": p === at ? "page" : null }, name)));
  const on = $("pages").querySelector("[aria-current]"); if (on) $("pages").scrollLeft = on.offsetLeft - ($("pages").clientWidth - on.offsetWidth) / 2;
}
/* The line under the menu is the market: green is the share of coins that rose in 24 hours, red the share that fell. */
async function paintBreadth() {
  if (document.hidden || Date.now() - paintBreadth.at < 300000) return;
  paintBreadth.at = Date.now();
  try {
    const rows = (await get(`${REST}/ticker/24hr?type=MINI`)).filter((r) => r.symbol.endsWith("USDT") && r.count && Date.now() - r.closeTime < 86400000), up = rows.filter((r) => +r.lastPrice > +r.openPrice).length, down = rows.filter((r) => +r.lastPrice < +r.openPrice).length;
    if (up + down < 50) return;
    $("breadth").style.setProperty("--up", `${(up / (up + down)) * 100}%`); $("breadth").classList.add("known");
    $("mood").textContent = `${whole(up / (up + down))} of coins are up`; $("mood").title = `${up} coins rose and ${down} fell in the last 24 hours, on Binance spot`;
  } catch { paintBreadth.at = Date.now() - 240000; }
}
paintBreadth.at = 0;
setInterval(paintBreadth, 20000); setTimeout(paintBreadth, 1500);
/* The menu leaves when you read down, and comes back when you scroll up or touch the top with the mouse. */
let y = 0, turn = 0, heading = 0;
addEventListener("scroll", () => {
  const way = Math.sign(scrollY - y);
  if (way && way !== heading) { heading = way; turn = y; }
  if (scrollY < 80 || turn - scrollY > 40) document.body.classList.remove("away"); else if (scrollY - turn > 60) document.body.classList.add("away");
}, { passive: true });
new ResizeObserver(() => document.documentElement.style.setProperty("--head", `${document.querySelector("header").offsetHeight}px`)).observe(document.querySelector("header"));
function board() { if (app) paintNewsBar(); }
/* Moves the lit tab behind the chosen group. It only slides after a click, never while the page loads. */
function slide(still) {
  const on = document.querySelector("#menu a[aria-current]"), slab = document.querySelector(".slab");
  if (!on) return;
  slab.classList.toggle("still", Boolean(still));
  slab.style.setProperty("--x", `${on.offsetLeft}px`); slab.style.setProperty("--w", `${on.offsetWidth}px`);
}
new ResizeObserver(() => slide(true)).observe($("menu"));
setInterval(() => { if (!document.hidden) board(); }, 5000);
async function render(top = false) {
  const id = ++drawn, [, page = "", arg = ""] = location.hash.split("/"), view = $("view");
  const pages = { "": today, calendar, radar, correlation, spaghetti, dominance, tools: () => tools(decodeURIComponent(arg)), record, coin: () => tools("coin", decodeURIComponent(arg) || "BTC"), asset: () => asset(decodeURIComponent(arg)) };
  paintMenu(page, decodeURIComponent(arg)); document.body.classList.remove("away");
  board(); slide(!top);
  let body;
  try { body = await (pages[page] || today)(); } catch (e) { body = h("p", { class: "note" }, "This page could not be loaded. Check your connection and try again."); console.warn(e); }
  if (id !== drawn) return;
  if (page !== "spaghetti") sp.run++; // Stop loading its coins, so the next page does not wait for them.
  document.body.dataset.page = page;
  const old = Date.now() / 1000 - app.updated;
  $("updated").textContent = `Updated ${ago(app.updated)}`;
  view.replaceChildren(...[h("p", { id: "news-bar", class: "note news-bar", role: "status", hidden: true }), old > 5400 && h("p", { class: "note" }, `The last update was ${ago(app.updated)}. Signals here may be out of date.`), body].flat(3).filter(Boolean));
  paintNewsBar();
  center();
  follow(page);
  fillHelpers();
  if (top) { scrollTo(0, 0); view.focus({ preventScroll: true }); }
}
async function load() {
  const early = window.early;
  window.early = null;
  if (!app) try { // The saved copy first, if it is recent, so there is something to read at once.
    const saved = await (await caches.match("data/app.json"))?.json();
    if (saved && Date.now() / 1000 - saved.updated < 5400) { app = saved; await render(); }
  } catch { /* No saved copy. */ }
  const old = app && app.updated;
  try { app = (early && (await early)) || (await get("data/app.json")); if (old === app.updated || (old && /^#\/(spaghetti|dominance|tools|coin)/.test(location.hash))) { $("updated").textContent = `Updated ${ago(app.updated)}`; return; } } catch (e) {
    if (!app) return $("view").replaceChildren(h("p", { class: "note" }, "Could not load the data. Check your connection, then reopen the app."));
  }
  await render();
}
/* New signals appear by themselves, unless something on the page is being read or used. */
setInterval(async () => {
  if (document.hidden || bigger || !app || Date.now() / 1000 - app.updated < 300) return;
  try {
    const next = await get("data/app.json");
    if (next.updated === app.updated) return;
    app = next;
    if (/^#\/(spaghetti|dominance|tools|coin|calendar)/.test(location.hash) || document.querySelector("#view details[open], #view :focus")) $("updated").textContent = `Updated ${ago(app.updated)}`;
    else await render();
  } catch { /* Offline: the page already shows how old it is. */ }
}, 120000);
/* Going back from an asset returns to the same row; any other move starts at the top. */
const spots = {};
addEventListener("scroll", () => { y = scrollY; }, { passive: true });
addEventListener("hashchange", async (e) => {
  if (!app) return;
  const from = new URL(e.oldURL).hash || "#/", to = location.hash || "#/", back = /^#\/(asset|coin)\//.test(from) && !/^#\/(asset|coin)\//.test(to) && spots[to] !== undefined;
  spots[from] = y;
  await render(!back);
  if (back) { scrollTo(0, spots[to]); document.querySelector(`main a[href="${CSS.escape(from)}"]`)?.focus({ preventScroll: true }); }
});
document.addEventListener("visibilitychange", () => { if (!document.hidden && !bigger && app && Date.now() / 1000 - app.updated > 900) load(); });
if ("serviceWorker" in navigator) {
  const updating = Boolean(navigator.serviceWorker.controller);
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (updating && !reloaded) { reloaded = true; location.reload(); } });
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(() => {});
}
load();
