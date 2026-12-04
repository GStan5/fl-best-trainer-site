// Generates preview/index.html from shelfView(catalog) so the visual
// preview can never drift from the wiring. Usage:
//   node generate.mjs <path-to-side-plan-catalog-DRAFT.json> [out.html]
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { shelfView } from "../shelf.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const catalogPath = process.argv[2];
if (!catalogPath) { console.error("usage: node generate.mjs <catalog.json> [out.html]"); process.exit(1); }
const view = shelfView(JSON.parse(readFileSync(catalogPath, "utf8")));
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const card = (r) => `<article class="card">
  <h2>${esc(r.workingName)}</h2>
  <p class="problem">${esc(r.problem)}</p>
  <p><span class="badge">${esc(r.maturity)}</span> <span class="badge">${esc(r.applicability)}</span>
  <span class="badge ${r.sellable ? "ok" : "gate"}">${r.sellable ? "sellable" : "not sellable"}</span></p>
  <p class="muted">Test: ${esc(r.testVariables.join(", ") || "owed")}</p>
  <p class="muted">Price: resolver seam (null) · Customer name: ${esc(r.customerName ?? "owed")}</p>
  <ul class="gates">${r.gateReasons.map((g) => `<li class="seam">${esc(g)}</li>`).join("")}</ul>
</article>`;
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Side-plan shelf — preview (development)</title>
<style>
:root{--navy:#0A1A3F;--ink:#0A1A3F;--muted:#33415C;--bg:#F5F7FA;--card:#fff;--line:#C9D4E6;--amber:#F59E0B;--seam-bg:#FFF4E0;--seam-ink:#7A4A00}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--ink);font-size:19px;line-height:1.5}
.bar{background:var(--amber);color:var(--navy);font-weight:700;text-align:center;padding:10px 16px;font-size:17px}
header{background:var(--navy);color:#fff}header .inner{max-width:1200px;margin:0 auto;padding:20px}
.brand{font-size:26px;font-weight:800}.sub{font-size:17px;opacity:.92}
main{max-width:1200px;margin:0 auto;padding:16px 20px 40px}h1{font-size:34px;line-height:1.2;margin:8px 0 6px}
.grid{display:grid;grid-template-columns:1fr;gap:14px;align-items:start}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:20px}
.card h2{font-size:22px;margin:0 0 4px}.problem{margin:0 0 8px}.muted{color:var(--muted);margin:4px 0;overflow-wrap:break-word}
.badge{display:inline-block;border:2px solid var(--navy);border-radius:999px;padding:2px 12px;font-weight:700;font-size:16px;margin:0 4px 6px 0}
.badge.gate{background:var(--seam-bg);color:var(--seam-ink);border-color:var(--seam-ink)}
.badge.ok{background:var(--navy);color:#fff}
.gates{list-style:none;margin:8px 0 0;padding:0}.seam{display:block;width:fit-content;max-width:100%;background:var(--seam-bg);color:var(--seam-ink);border:1px dashed var(--seam-ink);border-radius:8px;padding:4px 10px;margin:0 0 8px;font-size:17px;font-weight:600;overflow-wrap:break-word}
footer{padding:0 20px 36px;color:var(--muted);font-size:16px;max-width:1200px;margin:0 auto}
@media(min-width:700px){.grid{grid-template-columns:1fr 1fr}h1{font-size:38px}}
@media(min-width:1600px){body{font-size:20px}main,footer,header .inner{max-width:1500px}.grid{grid-template-columns:1fr 1fr 1fr}}
</style></head><body>
<div class="bar">Preview only — development build. Internal shelf view; nothing here is live or for sale.</div>
<header><div class="inner"><div class="brand">Independent for Life</div><div class="sub">Side-plan catalog shelf, wired from catalog data.</div></div></header>
<main><h1>Side plans: ${view.totalRows} drafted, ${view.sellableCount} sellable</h1>
<p class="muted">Customer shelf shows ${view.customerShelf.length} plans. Blocked-by-rule: ${view.blockedCount}. Content, cues, and demos are later seams.</p>
<div class="grid">${view.internalRows.map(card).join("")}</div></main>
<footer>System wiring preview. Prices, names, and copy remain gated seams.</footer>
</body></html>`;
const out = process.argv[3] ?? join(here, "index.html");
writeFileSync(out, html);
console.log(`wrote ${out} rows=${view.totalRows} sellable=${view.sellableCount} blocked=${view.blockedCount}`);
