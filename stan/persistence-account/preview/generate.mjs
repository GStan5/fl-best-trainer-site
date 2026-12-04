// Generates the account preview HTML from the view-model (no hand mirror).
// Fixture account is labelled synthetic; content/prices are null seams.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createStore } from "../store.mjs";
import { accountViewModel } from "../account.mjs";

const T = "2027-01-05T12:00:00Z";
const s = createStore({ profileId: "profile-1" });
s.appendEvent({ accountId: "fixture", eventId: "e1", type: "account_created", atIso: T });
s.appendEvent({ accountId: "fixture", eventId: "e2", type: "ownership_granted", atIso: T, payload: { itemId: "Flagship (fixture)" } });
s.appendEvent({ accountId: "fixture", eventId: "e3", type: "membership_started", atIso: T, payload: { tier: "top" } });
s.appendEvent({ accountId: "fixture", eventId: "e4", type: "credit_issued", atIso: T, payload: { amountCents: 19600 } });
s.appendEvent({ accountId: "fixture", eventId: "e5", type: "tenure_week_banked", atIso: T });
s.appendEvent({ accountId: "fixture", eventId: "e6", type: "progress_recorded", atIso: T, payload: { label: "Chair stands (fixture)", value: "12" } });
const vm = accountViewModel(s.getState("fixture"), { sync: "Saved offline — will sync", pendingCount: 1 });

const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const cards = vm.screens.map((sc) => `
<section class="card"><h2>${esc(sc.title)}</h2><dl>
${sc.rows.map(([k, v]) => `<div class="row"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("\n")}
</dl>${sc.seam ? `<p class="seam">Seam: ${esc(sc.seam)} — content later, not invented.</p>` : ""}</section>`).join("\n");

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Stan account preview (simulation)</title><style>
*{box-sizing:border-box}body{margin:0;font-family:system-ui,sans-serif;background:#f4f6f8;color:#14202b}
main{max-width:1100px;margin:0 auto;padding:24px}h1{font-size:28px;margin:0 0 8px}
.sub{color:#3d4c5c;margin:0 0 20px}.grid{display:grid;grid-template-columns:1fr;gap:16px;align-items:start}
@media(min-width:700px){.grid{grid-template-columns:1fr 1fr}}
.card{background:#fff;border:1px solid #c9d3dc;border-radius:12px;padding:18px;min-width:0}
h2{font-size:20px;margin:0 0 12px}dl{margin:0}.row{display:grid;grid-template-columns:minmax(120px,1fr) 1.4fr;gap:12px;padding:8px 0;border-top:1px solid #e3e9ee}
dt{font-weight:600}dd{margin:0;overflow-wrap:anywhere}.seam{color:#5a3b00;background:#fff3d6;border-radius:8px;padding:8px 10px}
</style></head><body><main>
<h1>Your account — preview simulation</h1>
<p class="sub">Synthetic fixture account. No real database, no live data. Owned items stay yours; membership access lasts while active.</p>
<div class="grid">${cards}</div></main></body></html>`;

const out = join(dirname(fileURLToPath(import.meta.url)), "index.html");
writeFileSync(out, html);
console.log(`wrote ${out}`);
