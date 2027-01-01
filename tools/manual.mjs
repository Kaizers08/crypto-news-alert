/* Makes the PDF manuals of the RektProof and Setups tabs, in site/manual. The words and the drawings come from the page itself (site/rekt_guide.js, site/setup_guide.js), so run it again after they change.
   It needs a browser driver such as Playwright, which this project does not install. Serve site/ on a port, open the page there, and call this with the Playwright page:
     import make, { setups } from "./tools/manual.mjs"; await make(page); await setups(page); */
import fs from "node:fs";
import { fileURLToPath } from "node:url";
const OUT = new URL("../site/manual/", import.meta.url);

const LOOK = `@page { size: A4; margin: 15mm 15mm 16mm; } html, body { background: #fff; } body { --page: #fff; --surface: #fff; color: #17191b; font-size: 10.5pt; line-height: 1.45; } .sheet-pdf { padding: 0; } h1 { font-size: 21pt; line-height: 1.2; margin: 0 0 6pt; } h2 { font-size: 15pt; margin: 16pt 0 5pt; break-after: avoid; } h4 { font-size: 11pt; margin: 10pt 0 3pt; break-after: avoid; } p { margin: 4pt 0; max-width: none; } section { break-before: page; } section > h2 { margin-top: 0; }
        ol { margin: 4pt 0; padding-left: 18pt; font-size: 10.5pt; max-width: none; } li { margin: 3pt 0; break-inside: avoid; } .plan-checks { list-style: none; padding: 0; } .plan-checks li { font-size: 10.5pt; padding: 0; grid-template-columns: 10pt 1fr; } .plan-words { font-size: 10.5pt; max-width: none; } .small { font-size: 9.5pt; } figure { margin: 0 0 12pt; break-inside: avoid; } section > figure:first-of-type { break-before: page; } figure p { font-size: 9pt; } figure li { margin: 1.5pt 0; } figure svg { display: block; width: 88%; height: auto; margin: 4pt 0; } figure ol { font-size: 9pt; }`;
async function print(page, name) {
  fs.mkdirSync(OUT, { recursive: true });
  const file = fileURLToPath(new URL(name, OUT));
  await page.pdf({ path: file, preferCSSPageSize: true, printBackground: true, displayHeaderFooter: true, headerTemplate: "<span></span>", footerTemplate: '<div style="width:100%;text-align:center;font-size:8px;color:#575d63"><span class="pageNumber"></span> / <span class="totalPages"></span></div>' });
  return fs.statSync(file).size;
}

export default async function make(page) {
  const base = page.url().split("#")[0], errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1120, height: 900 });
  await page.evaluate(() => { localStorage.setItem("theme", "light"); localStorage.setItem("toolsMarket", "binance|perp|100"); localStorage.setItem("rektMix", '{"on":false}'); });
  await page.goto(`${base}#/tools/rektproof`); await page.reload();
  await page.waitForSelector(".mix-bar"); await page.waitForSelector(".group-row", { timeout: 40000 }); await page.waitForFunction(() => kit.waiting === 0, null, { timeout: 60000 });
  /* One real win and one real loss of every strategy, drawn by the page. */
  const examples = await page.evaluate(() => { window.shots = []; REKT_TAB.map = () => []; /* The lines of today do not belong to an old trade. */ window.chosen = Object.keys(REKT_TAB.setups).flatMap((id) => examplesOf(id)); return chosen.length; });
  for (let i = 0; i < examples; i++) {
    await page.evaluate((i) => { document.querySelector("#view").focus(); openExample(chosen[i]); }, i);
    await page.waitForFunction((i) => plays.open === playKey(chosen[i]) && document.querySelector(".coin-open .live-chart svg .step-dot") && document.querySelector(".plan"), i, { timeout: 20000 });
    await page.waitForTimeout(500);
    await page.evaluate((i) => { const { copy } = plainSvg(document.querySelector(".coin-open .live-chart svg")); copy.removeAttribute("width"); copy.removeAttribute("height"); shots.push({ b: chosen[i], svg: copy, steps: {} }); for (const lang of ["en", "tl"]) { guide.lang = lang; shots[i].steps[lang] = [...lessonSteps(chosen[i], false).map((s) => s.text), endWords(chosen[i])]; } }, i);
  }
  const sizes = {};
  for (const lang of ["en", "tl"]) {
    await page.evaluate(({ lang, look }) => {
      guide.lang = lang; mixPick.on = true; mixPick.ids = [];
      const names = REKT_TAB.setups, frame = frameName(kit.frame), day = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
      const shot = (x) => h("figure", {}, h("figcaption", {}, h("strong", {}, `${x.b.made > 0 ? T("A win", "Panalo") : T("A loss", "Talo")}: ${x.b.s} ${wayName(x.b.way)}, ${frame}, ${share(x.b.made)}`)), x.svg, h("ol", {}, x.steps[lang].slice(0, -1).map((s) => h("li", {}, s))), h("p", {}, x.steps[lang].at(-1)));
      const sheet = h("main", { class: "sheet-pdf", lang }, h("h1", {}, T("RektProof strategies: how they work and how to plot them", "Mga strategy ng RektProof: paano gumagana at paano i-plot")), h("p", { class: "muted" }, `News Signals. ${day}. ${T("Practice only. Results change, and past results do not promise the next ones.", "Practice lang. Nagbabago ang resulta, at hindi pangako ang nakaraang resulta.")}`),
        h("p", {}, T("These are our own rules and words, made from the public ideas of the course. They do not replace it.", "Sariling rules at salita natin ito, batay sa mga idea ng course. Hindi nito pinapalitan ang course.")),
        h("h2", {}, T("How the app picks a coin", "Paano pumipili ng coin ang app")), h("ol", {}, HOW_PICKED(null).map((s) => h("li", {}, s))),
        h("h2", {}, T("How to read the chart", "Paano basahin ang chart")), pairs(COLORS_OF().slice(0, -1)), h("h2", {}, T("Words to know", "Mga salitang dapat alam")), pairs(BASICS()),
        h("h2", {}, T("Why combine them", "Bakit pinagsasama")), h("p", {}, combineWords()),
        Object.keys(names).map((id, i) => h("section", {}, h("h2", {}, `${i + 1}. ${names[id].name}`), strategyParts(id, kit.frame), shots.filter((x) => x.b.id === id).map(shot))));
      document.body.replaceChildren(sheet);
      const css = new CSSStyleSheet();
      css.replaceSync(look);
      document.adoptedStyleSheets = [css];
    }, { lang, look: LOOK });
    await page.waitForTimeout(400);
    sizes[lang] = await print(page, `rektproof-${lang}.pdf`);
  }
  return { examples, sizes, errors };
}

/* The manual of the Setups tab: every setup, with a real win and a real loss on 4h when there is one. */
export async function setups(page) {
  const base = page.url().split("#")[0], errors = [], sizes = {};
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1120, height: 900 });
  await page.evaluate(() => { localStorage.setItem("theme", "light"); localStorage.setItem("toolsMarket", "binance|perp|100"); });
  let without;
  for (const lang of ["en", "tl"]) {
    await page.goto(`${base}#/tools/setups`); await page.reload();
    await page.waitForSelector(".coin-row:visible", { timeout: 40000 }); await page.waitForFunction(() => kit.waiting === 0, null, { timeout: 60000 });
    without = await page.evaluate(({ lang, look }) => {
      guide.lang = lang;
      const day = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }), none = [];
      const one = (id) => { const l = setupExamples(id); if (!l.length) none.push(id); return h("section", {}, h("h2", {}, SETUPS[id][4] ? `${SETUPS[id][0]}, ${SETUPS[id][4].toLowerCase()}` : SETUPS[id][0]), setupManualParts(id, kit.frame), h("h4", {}, T("Real examples of the app", "Totoong halimbawa ng app")), !l.length && h("p", { class: "muted" }, T("No finished example on this timeframe lately.", "Walang tapos na halimbawa sa timeframe na ito kamakailan.")), h("div", { class: "pair" }, l.map((x) => exampleView(id, x)))); };
      const sheet = h("main", { class: "sheet-pdf setups-pdf", lang }, h("h1", {}, T("Setups: how to find and plot them", "Mga setup: paano hanapin at i-plot")), h("p", { class: "muted" }, `News Signals. ${day}. ${frameName(kit.frame)}. ${T("For learning. Results change, and past results do not promise the next ones.", "Pang-aral. Nagbabago ang resulta, at hindi pangako ang nakaraang resulta.")}`),
        h("p", {}, T("Most setups did not pass our tests. Only the ones marked as a signal in Setup bids did.", "Karamihan sa mga setup ay hindi pumasa sa tests natin. Ang mga may markang signal lang sa Setup bids ang pumasa.")),
        h("h2", {}, T("How the app finds a setup", "Paano nakikita ng app ang setup")), h("ol", {}, SETUP_HOW().map((x) => h("li", {}, x))), h("h2", {}, T("How to read the chart", "Paano basahin ang chart")), pairs(SETUP_COLORS()), h("h2", {}, T("Words to know", "Mga salitang dapat alam")), pairs(SETUP_WORDS()),
        Object.keys(SETUP_KINDS).flatMap((kind) => Object.keys(SETUPS).filter((id) => SETUPS[id][3] === kind).map(one)));
      document.body.replaceChildren(sheet);
      const css = new CSSStyleSheet();
      css.replaceSync(`${look} section > figure:first-of-type { break-before: auto; } .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 12pt; break-inside: avoid; } .pair figure { padding: 0; background: none; } .pair figure svg { width: 94%; margin: 0; } .setups-pdf section { line-height: 1.35; } .setups-pdf section li, .setups-pdf section .plan-plot, .setups-pdf section p { font-size: 9.5pt; } .setups-pdf section li { margin: 1.5pt 0; } .setups-pdf section p { margin: 2pt 0; font-size: 9pt; } .setups-pdf section h4 { margin: 7pt 0 2pt; } .setups-pdf .pair li { font-size: 8.5pt; }`);
      document.adoptedStyleSheets = [css];
      return none;
    }, { lang, look: LOOK });
    await page.waitForTimeout(400);
    sizes[lang] = await print(page, `setups-${lang}.pdf`);
  }
  return { sizes, without, errors };
}
