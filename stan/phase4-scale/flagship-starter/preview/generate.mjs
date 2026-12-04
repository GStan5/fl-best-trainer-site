// Generates preview/index.html from view-models, so the visual preview
// can never drift from the template/engine receipts. No hand mirror.
// Usage: node generate.mjs [out.html]
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { screens, PALETTE } from "../view-model.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const all = screens();
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const softBreaks = (s) => esc(s)
  .replace(/([._/])/g, "$1<wbr>")
  .replace(/(\d{4}-\d{2}-\d{2})/g, '<span class="nowrap">$1</span>');
const screenHtml = (screen) => `<section class="card" id="${esc(screen.id)}" data-screen="${esc(screen.id)}">
  <p><span class="badge ${screen.synthetic ? "fixture" : "gate"}">${screen.synthetic ? "synthetic fixture" : "real template"}</span>
  <span class="badge">${esc(screen.badge)}</span></p>
  <h2>${esc(screen.title)}</h2>
  <dl>${screen.lines.map(([k, v]) => `<div class="row"><dt>${softBreaks(k)}</dt><dd>${softBreaks(v)}</dd></div>`).join("")}</dl>
  <h3>${esc(screen.listTitle)}</h3>
  <ul>${screen.list.map((item) => `<li>${softBreaks(item)}</li>`).join("")}</ul>
</section>`;
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Flagship / Starter templates — preview (development)</title>
<style>
:root{--navy:${PALETTE.navy};--ink:${PALETTE.ink};--muted:${PALETTE.muted};--bg:${PALETTE.bg};--card:${PALETTE.card};--line:${PALETTE.line};--amber:${PALETTE.amber};--seam-bg:${PALETTE.seamBg};--seam-ink:${PALETTE.seamInk}}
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
@media(min-width:1000px){.grid{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}body.single .grid{grid-template-columns:minmax(0,1fr);max-width:900px}}
@media(min-width:1600px){body{font-size:20px}main,footer,header .inner{max-width:1500px}}
</style></head><body>
<div class="bar">Preview only — development build. Real templates are gated, not trainable, not for sale; fixture screens are synthetic wiring proof.</div>
<header><div class="inner"><div class="brand">Independent for Life</div><div class="sub">Flagship / Starter system templates with content seams.</div></div></header>
<main><h1>Templates built; content seams gated</h1>
<p class="lede">Lifelong push/pull/legs and the 18-session Starter as system templates. Exercise content, cues, demos, and prices remain seams.</p>
<div class="grid">${all.map(screenHtml).join("")}</div></main>
<footer>System template preview. Nothing here is live, for sale, or customer copy.</footer>
<script>
const wanted = new URLSearchParams(location.search).get("screen");
if (wanted) { document.body.classList.add("single"); document.querySelectorAll("[data-screen]").forEach((el) => {
  if (el.dataset.screen !== wanted) el.remove();
}); }
</script>
</body></html>`;
const out = process.argv[2] ?? join(here, "index.html");
writeFileSync(out, html);
console.log(`wrote ${out} screens=${all.length}`);
