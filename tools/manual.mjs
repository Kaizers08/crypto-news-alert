/* Makes the two PDF manuals of the RektProof tab, in site/manual. The words and the drawings come from the page itself (site/rekt_guide.js), so run it again after they change.
   It needs a browser driver such as Playwright, which this project does not install. Serve site/ on a port, open the page there, and call this with the Playwright page:
     import make from "./tools/manual.mjs"; await make(page); */
import fs from "node:fs";
import { fileURLToPath } from "node:url";
const OUT = new URL("../site/manual/", import.meta.url);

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
  fs.mkdirSync(OUT, { recursive: true });
  const sizes = {};
  for (const lang of ["en", "tl"]) {
    await page.evaluate((lang) => {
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
      css.replaceSync(`@page { size: A4; margin: 15mm 15mm 16mm; } html, body { background: #fff; } body { --page: #fff; --surface: #fff; color: #17191b; font-size: 10.5pt; line-height: 1.45; } .sheet-pdf { padding: 0; } h1 { font-size: 21pt; line-height: 1.2; margin: 0 0 6pt; } h2 { font-size: 15pt; margin: 16pt 0 5pt; break-after: avoid; } h4 { font-size: 11pt; margin: 10pt 0 3pt; break-after: avoid; } p { margin: 4pt 0; max-width: none; } section { break-before: page; } section > h2 { margin-top: 0; }
        ol { margin: 4pt 0; padding-left: 18pt; font-size: 10.5pt; max-width: none; } li { margin: 3pt 0; break-inside: avoid; } .plan-checks { list-style: none; padding: 0; } .plan-checks li { font-size: 10.5pt; padding: 0; grid-template-columns: 10pt 1fr; } .plan-words { font-size: 10.5pt; max-width: none; } .small { font-size: 9.5pt; } figure { margin: 0 0 12pt; break-inside: avoid; } section > figure:first-of-type { break-before: page; } figure p { font-size: 9pt; } figure li { margin: 1.5pt 0; } figure svg { display: block; width: 88%; height: auto; margin: 4pt 0; } figure ol { font-size: 9pt; }`);
      document.adoptedStyleSheets = [css];
    }, lang);
    await page.waitForTimeout(400);
    const file = fileURLToPath(new URL(`rektproof-${lang}.pdf`, OUT));
    await page.pdf({ path: file, preferCSSPageSize: true, printBackground: true, displayHeaderFooter: true, headerTemplate: "<span></span>", footerTemplate: '<div style="width:100%;text-align:center;font-size:8px;color:#575d63"><span class="pageNumber"></span> / <span class="totalPages"></span></div>' });
    sizes[lang] = fs.statSync(file).size;
  }
  return { examples, sizes, errors };
}
