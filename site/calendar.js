"use strict";
/* The Calendar page: which days have news that moves crypto, and what happens at which hour. All times are those of this device. */
const cal = { month: null, day: 0, root: null, el: null };
const DAY_MS = 86400000, startOfDay = (t) => new Date(t).setHours(0, 0, 0, 0), dayAfter = (t, n = 1) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime(); };
const longDay = (t) => new Date(t).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
/* What each kind of news is, in plain words. */
const NEWS_IS = {
  cpi: ["CPI", "The US says how fast prices rose last month. Traders often see a number above the forecast as bad for crypto, and one below it as good. The first move can turn around."],
  jobs: ["Jobs", "The US says how many jobs it added last month. It changes what traders expect from interest rates, so the price can jump either way."],
  fed: ["Fed", "The US central bank sets its interest rate. Its chair speaks half an hour later, and that often moves the price again."],
  expiry: ["Opts", "Many BTC and ETH options end at this hour. On the last 48 of these days, BTC moved about as much as on other Fridays, so there is no need to stay out."],
};
/* Days the US stock market is closed. Add those of 2028 when they are known. */
const US_CLOSED = new Set(["2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31", "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24"]);
const inNewYork = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", weekday: "short", hourCycle: "h23" });
/* 9:30 in New York on this UTC date, or null when the market is closed. */
function usOpen(y, m, d) {
  if (US_CLOSED.has(new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10))) return null;
  for (const hour of [13, 14]) { const t = Date.UTC(y, m, d, hour, 30), p = inNewYork.formatToParts(t), of = (k) => p.find((x) => x.type === k).value; if (of("hour") === "09") return /Sat|Sun/.test(of("weekday")) ? null : t; }
  return null;
}
/* The last Friday of a month, 8:00 UTC, is when the monthly options end. */
function optionsEnd(y, m) { const d = new Date(Date.UTC(y, m + 1, 0, 8)); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 2) % 7)); return d.getTime() / 1000; }
/* Everything with a date. The weekly calendar corrects the official dates, and adds the forecast. */
function calEvents() {
  const kinds = app.bigNews?.study?.kinds || {}, near = app.bigNews?.list || [], out = near.map((e) => ({ ...e, level: e.from ? "stay" : "watch" }));
  for (const [time, kind] of app.bigNews?.year || []) if (kinds[kind] && !near.some((e) => e.kind === kind && Math.abs(e.time - time) < 864000)) out.push({ time, kind, name: kinds[kind].name, crypto: true, from: time - 1800, until: time + kinds[kind].calm * 60, level: "stay" });
  const seen = (e) => near.some((x) => (x.kind ? e.country === "USD" && Math.abs(x.time - e.time) <= 10800 : x.time === e.time && x.name.includes(e.title)));
  for (const e of app.calendar) if ((e.impact === "High" || e.country === "USD") && !seen(e)) out.push({ time: e.time, name: `${e.title} (${e.country})`, figures: (e.forecast || e.previous) && e, level: "small" });
  const now = new Date();
  for (let i = -2; i < 13; i++) out.push({ time: optionsEnd(now.getFullYear(), now.getMonth() + i), kind: "expiry", name: "Monthly options expiry", level: "small" });
  return out.sort((a, b) => a.time - b.time);
}
/* What happens on every day, news or not. */
function dailyOf(day) {
  const end = dayAfter(day), out = [];
  for (let t = Math.floor(day / DAY_MS) * DAY_MS; t < end; t += DAY_MS / 3) if (t >= day) {
    const d = new Date(t), first = d.getUTCHours() === 0, more = [first && d.getUTCDay() === 1 && "weekly", first && d.getUTCDate() === 1 && "monthly"].filter(Boolean);
    out.push(first ? { time: t / 1000, name: `The daily${more.length ? ` and ${more.join(" and ")}` : ""} candle closes`, text: "Setups on 1D are confirmed or gone now. Funding is also paid." } : { time: t / 1000, name: "Funding is paid", text: out.length ? "" : "On most perpetual coins, longs and shorts pay each other now. Some coins do this more often." });
  }
  for (let t = Math.floor(day / DAY_MS) * DAY_MS; t < end; t += DAY_MS) { const d = new Date(t), at = usOpen(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); if (at >= day && at < end) out.push({ time: at / 1000, name: "The US stock market opens", text: "The busiest hour of the day: BTC usually moves twice as much as in a normal hour. Leave more room for your stop loss.", busy: true }); }
  return out;
}
const chipOf = (e) => (e.kind ? NEWS_IS[e.kind][0] : e.name.replace(/ \(\w+\)$/, ""));
const onDay = (events, day) => events.filter((e) => e.time * 1000 >= day && e.time * 1000 < dayAfter(day));
function pickDay(day, focus) {
  cal.day = day; const d = new Date(day); cal.month = new Date(d.getFullYear(), d.getMonth()).getTime();
  paintCalendar();
  if (focus) cal.el.grid.querySelector('[aria-pressed="true"]')?.focus();
}
function calendar() {
  cal.day = startOfDay(Date.now()); const d = new Date(cal.day); cal.month = new Date(d.getFullYear(), d.getMonth()).getTime();
  const step = (n) => { const m = new Date(cal.month), next = new Date(m.getFullYear(), m.getMonth() + n), now = new Date(); cal.month = next.getTime(); cal.day = next.getMonth() === now.getMonth() && next.getFullYear() === now.getFullYear() ? startOfDay(now) : (calEvents().find((e) => e.level === "stay" && e.time * 1000 >= cal.month && new Date(e.time * 1000).getMonth() === next.getMonth()) || { time: cal.month / 1000 }).time * 1000; cal.day = startOfDay(cal.day); paintCalendar(); };
  const e = cal.el = { say: h("p", { class: "cal-say" }), title: h("h2", { class: "first", "aria-live": "polite" }), grid: h("div", { class: "cal-grid" }), day: h("section", { class: "panel cal-day" }), next: h("ul", { class: "cal-next" }),
    back: h("button", { type: "button", "aria-label": "Month before", onclick: () => step(-1) }, "‹"), on: h("button", { type: "button", "aria-label": "Next month", onclick: () => step(1) }, "›") };
  cal.root = h("div", { class: "cal" }, h("section", { class: "panel" }, h("div", { class: "cal-head" }, e.title, h("div", { class: "cal-move" }, e.back, h("button", { type: "button", onclick: () => pickDay(startOfDay(Date.now())) }, "Today"), e.on)), e.grid,
    h("p", { class: "cal-key small muted" }, h("span", { class: "cal-chip stay" }, "Stay out"), " news that moves crypto. ", h("span", { class: "cal-chip watch" }, "Watch"), " rated important. ", h("span", { class: "cal-chip" }, "Small"), " good to know.")), e.day);
  paintCalendar();
  return [h("h1", {}, "Calendar"), e.say, cal.root, h("h2", {}, "Next big news"), e.next,
    h("p", { class: "small muted" }, `Times are those of your device. CPI, jobs report and Fed dates are the official ones${app.bigNews?.year?.length ? `, up to ${when(app.bigNews.year.at(-1)[0], { month: "long", year: "numeric" })}` : ""}. Other US news, such as PPI and PCE, appears only in its own week.`)];
}
function paintCalendar() {
  const { el: e } = cal, events = calEvents(), now = Date.now(), today = startOfDay(now), m = new Date(cal.month), first = dayAfter(cal.month, -m.getDay()), big = events.filter((x) => x.level !== "small" && x.time * 1000 > now), here = onDay(events, today).filter((x) => x.level !== "small");
  const open = here.find((x) => x.from && now >= x.from * 1000 && now < x.until * 1000), left = here.filter((x) => x.time * 1000 > now), next = big[0];
  e.say.replaceChildren(h("strong", {}, `Today, ${longDay(now)}. `), open ? h("span", { class: "down" }, `No trade time now, until ${hourOf(open.until)}: ${open.name}.`) : left.length ? `${left.map((x) => `${x.name} at ${hourOf(x.time)}, in ${until(x.time)}`).join(". ")}.` : here.length ? `The big news is out: ${here.map((x) => x.name).join(", ")}.` : "No big news.", !open && !left.length && next ? ` Next is ${next.name}: ${dayOf(next.time)}, ${hourOf(next.time)}, in ${until(next.time)}.` : "");
  e.title.textContent = m.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const nowM = new Date(), gap = (m.getFullYear() - nowM.getFullYear()) * 12 + m.getMonth() - nowM.getMonth(), lastBig = events.filter((x) => x.level === "stay").at(-1);
  e.back.disabled = gap <= -1; e.on.disabled = !lastBig || dayAfter(cal.month, 31) > lastBig.time * 1000 && new Date(lastBig.time * 1000).getMonth() === m.getMonth();
  const weeks = Math.ceil((m.getDay() + new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate()) / 7);
  e.grid.replaceChildren(...["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => h("span", { class: "cal-dow small muted", "aria-hidden": "true" }, d)), ...Array.from({ length: weeks * 7 }, (_, i) => {
    const t = dayAfter(first, i), d = new Date(t), list = onDay(events, t).sort((a, b) => ["stay", "watch", "small"].indexOf(a.level) - ["stay", "watch", "small"].indexOf(b.level));
    return h("button", { type: "button", class: `cal-cell${d.getMonth() === m.getMonth() ? "" : " out"}${t === today ? " now" : ""}${t < today ? " past" : ""}`, "aria-pressed": String(t === cal.day), "aria-current": t === today && "date", "aria-label": `${longDay(t)}. ${list.length ? list.map((x) => `${x.name}, ${hourOf(x.time)}`).join(". ") : "No big news"}`, onclick: () => pickDay(t, true) },
      h("span", { class: "cal-num num" }, d.getDate()), list.slice(0, 2).map((x) => h("span", { class: `cal-chip ${x.level}` }, h("span", {}, chipOf(x)), x.level === "stay" && h("span", { class: "cal-hour" }, hourOf(x.time)))), list.length > 2 && h("span", { class: "small muted cal-more" }, `+${list.length - 2}`));
  }));
  paintDay(events);
  const goto = (x) => { pickDay(startOfDay(x.time * 1000)); cal.root.scrollIntoView({ block: "start" }); };
  e.next.replaceChildren(...big.slice(0, 6).map((x) => h("li", {}, h("button", { type: "button", onclick: () => goto(x) }, h("strong", {}, x.name), h("span", {}, `${dayOf(x.time)}, ${hourOf(x.time)}`), h("span", { class: "small muted" }, `in ${until(x.time)}`)))));
}
/* The chosen day, hour by hour. */
function paintDay(events) {
  const now = Date.now() / 1000, isToday = cal.day === startOfDay(Date.now()), news = onDay(events, cal.day), rows = [...news, ...dailyOf(cal.day)].sort((a, b) => a.time - b.time), next = isToday && rows.find((r) => r.time > now), stay = news.filter((e) => e.from);
  const row = (e) => {
    const k = effectOf(e), f = e.figures, past = e.time < now;
    return h("li", { class: `cal-row ${e.level || (e.busy ? "busy" : "daily")}${past ? " past" : ""}` }, h("span", { class: "cal-time num" }, hourOf(e.time), e === next && h("span", { class: "small muted" }, `in ${until(e.time)}`), past && isToday && h("span", { class: "small muted" }, "Done")),
      h("span", { class: "cal-what" }, h("strong", {}, e.name), e.from && h("span", { class: "cal-stay" }, `Stay out from ${hourOf(e.from)} to ${hourOf(e.until)}.`), k && h("span", { class: "small" }, `BTC usually moves about ${share1(k.coins.BTC.move)} in the hour after, ${k.coins.BTC.times.toFixed(1)} times normal.`),
        e.text !== "" && h("span", { class: "small muted" }, e.text || NEWS_IS[e.kind]?.[1] || (e.level === "watch" ? "Rated high impact. We have not measured how much it moves crypto." : "Usually matters less for crypto.")),
        f && h("span", { class: "small num" }, `${f.title}: ${[f.forecast && `forecast ${f.forecast}`, f.previous && `previous ${f.previous}`].filter(Boolean).join(", ")}`)));
  };
  cal.el.day.replaceChildren(h("h2", { class: "first" }, isToday ? "Today" : longDay(cal.day)), h("p", { class: stay.length ? "cal-stay" : "muted" }, isToday ? `${longDay(cal.day)}. ` : "", stay.length ? `Stay out from ${stay.map((e) => `${hourOf(e.from)} to ${hourOf(e.until)}`).join(", and from ")}.` : news.some((e) => e.level === "watch") ? "Important news today. Be careful around its hour." : "No big news. These happen on a normal day."), h("ol", { class: "cal-list" }, rows.map(row)));
}
/* Keeps the countdown right, and moves to the new day after midnight. */
let calToday = startOfDay(Date.now());
setInterval(() => {
  if (document.hidden || !app || !cal.root?.isConnected) return;
  const d = startOfDay(Date.now());
  if (d !== calToday) { if (cal.day === calToday) cal.day = d; calToday = d; }
  if (!cal.root.contains(document.activeElement)) paintCalendar();
}, 30000);
