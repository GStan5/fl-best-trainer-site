// Generates preview/index.html from vertical receipts via the
// view-model, so the visual preview can never drift from the wiring.
// Usage: node generate.mjs <path-to-side-plan-catalog-DRAFT.json> [out.html]
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runGripVertical, fixtureScenario } from "../vertical.mjs";
import { evaluateGrip } from "../grip.mjs";
import { gripScreens } from "../view-model.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const catalogPath = process.argv[2];
if (!catalogPath) { console.error("usage: node generate.mjs <catalog.json> [out.html]"); process.exit(1); }
const catalogDoc = JSON.parse(readFileSync(catalogPath, "utf8"));

// Synthetic fixture inputs, labelled as such on every fixture screen.
const FIXTURE_PRICE_MINOR = 12300;
const real = runGripVertical({ catalogDoc, mode: "real" });
const improvedScenario = fixtureScenario("improved");
const improved = runGripVertical({
  catalogDoc, mode: "fixture", fixturePriceMinor: FIXTURE_PRICE_MINOR,
  events: improvedScenario.events, asOfDate: improvedScenario.retestDate,
});
const flatScenario = fixtureScenario("flat");
// As of the claim date (retest + 2 days in the fixture scenario), so
// the evaluation receipt includes the claim it displays.
const flatClaimDate = new Date(`${flatScenario.retestDate}T00:00:00Z`);
flatClaimDate.setUTCDate(flatClaimDate.getUTCDate() + 2);
const flat = runGripVertical({
  catalogDoc, mode: "fixture", memberTier: "core", fixturePriceMinor: FIXTURE_PRICE_MINOR,
  events: flatScenario.events, asOfDate: flatClaimDate.toISOString().slice(0, 10),
});
// Mid-on-ramp progress: replay only the first weeks of fixture events.
const progressEvents = improvedScenario.events.filter((e) => e.date <= "2027-02-02");
const progressRun = runGripVertical({
  catalogDoc, mode: "fixture", fixturePriceMinor: FIXTURE_PRICE_MINOR,
  events: progressEvents, asOfDate: "2027-02-02",
});
const progressEvaluation = evaluateGrip(progressRun.state, progressRun.config, "2027-02-02");

const screens = gripScreens({ real, improved, flat, progressEvaluation });
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
// Break opportunities only at token separators, never mid-token and
// never inside a date.
const softBreaks = (s) => esc(s)
  .replace(/([._/])/g, "$1<wbr>")
  .replace(/(\d{4}-\d{2}-\d{2})/g, '<span class="nowrap">$1</span>');
const screenHtml = (screen) => `<section class="card" id="${esc(screen.id)}">
  <p><span class="badge ${screen.synthetic ? "fixture" : "gate"}">${screen.synthetic ? "synthetic fixture" : "real catalog"}</span>
  <span class="badge">${esc(screen.badge)}</span></p>
  <h2>${esc(screen.title)}</h2>
  <dl>${screen.lines.map(([k, v]) => `<div class="row"><dt>${softBreaks(k)}</dt><dd>${softBreaks(v)}</dd></div>`).join("")}</dl>
  <h3>${esc(screen.listTitle)}</h3>
  <ul>${screen.list.map((item) => `<li>${softBreaks(item)}</li>`).join("")}</ul>
</section>`;
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Grip side-plan vertical — preview (development)</title>
<style>
:root{--navy:#0A1A3F;--ink:#0A1A3F;--muted:#33415C;--bg:#F5F7FA;--card:#fff;--line:#C9D4E6;--amber:#F59E0B;--seam-bg:#FFF4E0;--seam-ink:#7A4A00}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--ink);font-size:19px;line-height:1.5}
.bar{background:var(--amber);color:var(--navy);font-weight:700;text-align:center;padding:10px 16px;font-size:17px}
header{background:var(--navy);color:#fff}header .inner{max-width:1200px;margin:0 auto;padding:20px}
.brand{font-size:26px;font-weight:800}.sub{font-size:17px}
main{max-width:1200px;margin:0 auto;padding:16px 20px 40px}h1{font-size:34px;line-height:1.2;margin:8px 0 6px}
.lede{color:var(--muted);margin:0 0 18px}
.grid{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;align-items:start}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:20px;overflow-wrap:break-word;min-width:0}
.card h2{font-size:24px;line-height:1.25;margin:6px 0 12px}.card h3{font-size:19px;margin:16px 0 6px}
.badge{display:inline-block;border:2px solid var(--navy);border-radius:999px;padding:2px 12px;font-weight:700;font-size:16px;margin:0 4px 6px 0}
.badge.gate{background:var(--seam-bg);color:var(--seam-ink);border-color:var(--seam-ink)}
.badge.fixture{background:var(--navy);color:#fff}
dl{margin:0}.row{display:grid;grid-template-columns:1fr;gap:0;padding:7px 0;border-top:1px solid var(--line)}
dt{font-weight:700;min-width:0;overflow-wrap:break-word}dd{margin:0;color:var(--muted);min-width:0;overflow-wrap:break-word}
ul{margin:0;padding-left:22px}li{margin:0 0 5px;overflow-wrap:break-word}.nowrap{white-space:nowrap}
footer{padding:0 20px 36px;color:var(--muted);font-size:16px;max-width:1200px;margin:0 auto}
@media(min-width:700px){h1{font-size:38px}.row{grid-template-columns:215px minmax(0,1fr);gap:12px}}
@media(min-width:1000px){.grid{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.card:last-child{grid-column:span 2}}
@media(min-width:1600px){body{font-size:20px}main,footer,header .inner{max-width:1500px}.grid{grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1fr)}}
</style></head><body>
<div class="bar">Preview only — development build. Real grip plan is gated and not for sale; fixture screens are synthetic wiring proof.</div>
<header><div class="inner"><div class="brand">Independent for Life</div><div class="sub">Grip side-plan vertical, wired from catalog data and slice receipts.</div></div></header>
<main><h1>Grip vertical: real path gated, fixture path proven</h1>
<p class="lede">Catalog to shelf to match to price seam to checkout to baseline to counted weeks to retest to claim seam. Content, name, legal review, and real price remain seams.</p>
<div class="grid">${screens.map(screenHtml).join("")}</div></main>
<footer>System wiring preview. Nothing here is live, for sale, or customer copy.</footer>
</body></html>`;
const out = process.argv[3] ?? join(here, "index.html");
writeFileSync(out, html);
console.log(`wrote ${out} screens=${screens.length} realSellable=${real.stages[0].receipt.grip.sellable} fixtureFinish=${improved.evaluation.finishDate}`);
