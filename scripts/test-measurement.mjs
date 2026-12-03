// Tests for lib/measurement.ts + lib/angleTags.ts (2026-12-03).
// No test framework in this repo: compile the two pure libs with the
// repo's TypeScript into a temp dir and assert against the result.
// Run: node scripts/test-measurement.mjs
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = mkdtempSync(join(tmpdir(), "measurement-test-"));
execFileSync(
  process.execPath,
  [
    join(root, "node_modules/typescript/bin/tsc"),
    join(root, "lib/measurement.ts"),
    join(root, "lib/angleTags.ts"),
    "--outDir",
    out,
    "--module",
    "commonjs",
    "--target",
    "es2020",
    "--moduleResolution",
    "node",
    "--skipLibCheck",
  ],
  { stdio: "inherit" }
);

const require = createRequire(import.meta.url);
const m = require(join(out, "measurement.js"));
const a = require(join(out, "angleTags.js"));

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

// --- Source derivation: allowlist, unknown = null ---
check("utm blog/search/google derive to blog/search", () => {
  assert.equal(m.deriveMeasurementSource({ utm_source: "blog" }), "blog");
  assert.equal(m.deriveMeasurementSource({ utm_source: "search" }), "search");
  assert.equal(m.deriveMeasurementSource({ utm_source: "Google" }), "search");
});
check("postId derives blog; explicit utm beats postId", () => {
  assert.equal(m.deriveMeasurementSource({ postId: "some-post" }), "blog");
  assert.equal(m.deriveMeasurementSource({ hasPostId: true }), "blog");
  assert.equal(
    m.deriveMeasurementSource({ postId: "some-post", utm_source: "email" }),
    "email"
  );
});
check("unknown attribution is null, never guessed", () => {
  assert.equal(m.deriveMeasurementSource({}), null);
  assert.equal(m.deriveMeasurementSource({ utm_source: "facebook" }), null);
  assert.equal(m.deriveMeasurementSource({ utm_source: "" }), null);
  assert.equal(m.deriveMeasurementSource({ postId: "  " }), null);
});

// --- Allowlists ---
check("event allowlist rejects junk (no faked view)", () => {
  assert.equal(m.normalizeMeasurementEvent("view"), "view");
  assert.equal(m.normalizeMeasurementEvent("guide_download"), "guide_download");
  assert.equal(m.normalizeMeasurementEvent("checkout_success"), "checkout_success");
  assert.equal(m.normalizeMeasurementEvent("pageview"), null);
  assert.equal(m.normalizeMeasurementEvent(42), null);
  assert.equal(m.normalizeMeasurementEvent(undefined), null);
});
check("download surface allowlist", () => {
  assert.equal(m.normalizeDownloadSurface("start_success"), "start_success");
  assert.equal(m.normalizeDownloadSurface("guide_popup"), "guide_popup");
  assert.equal(m.normalizeDownloadSurface("email_link"), null);
});
check("angle/headline allowlists reject junk to null", () => {
  assert.equal(a.normalizeAngleTag("dream_future_self"), "dream_future_self");
  assert.equal(a.normalizeAngleTag("made_up_angle"), null);
  assert.equal(a.normalizeHeadlineVariant("start-h1-v1"), "start-h1-v1");
  assert.equal(a.normalizeHeadlineVariant("start-h1-v99"), null);
});
check("core four cell derivation, unknown null", () => {
  assert.equal(a.deriveCoreFourCell({ postId: "p" }), "cold_1_to_many");
  assert.equal(a.deriveCoreFourCell({ utm_source: "partner" }), "cold_1_to_1");
  assert.equal(a.deriveCoreFourCell({ utm_source: "email" }), "warm_1_to_many");
  assert.equal(a.deriveCoreFourCell({ utm_source: "referral" }), "warm_1_to_1");
  assert.equal(a.deriveCoreFourCell({ utm_source: "google" }), "cold_1_to_many");
  assert.equal(a.deriveCoreFourCell({}), null);
});

// --- Rates: blank when unknown or denominator zero ---
check("rates are null on unknown/zero denominator, real otherwise", () => {
  assert.equal(m.denominatorRate(5, 10), 0.5);
  assert.equal(m.denominatorRate(0, 10), 0);
  assert.equal(m.denominatorRate(5, 0), null);
  assert.equal(m.denominatorRate(null, 10), null);
  assert.equal(m.denominatorRate(5, null), null);
});
check("denominator row names visitors/opt_ins/downloads", () => {
  const row = m.buildDenominatorRow({
    visitors: 100,
    opt_ins: 25,
    downloads: 10,
  });
  assert.equal(row.visitors, 100);
  assert.equal(row.opt_ins, 25);
  assert.equal(row.downloads, 10);
  assert.equal(row.opt_in_rate, 0.25);
  assert.equal(row.download_rate, 0.4);
});

// --- Summary: gated blank, unknown null row, measured zero kept ---
check("gated channels always blank", () => {
  const s = m.buildMeasurementSummary({
    totals: { visitors: 10, opt_ins: 2, downloads: 1 },
    bySource: { visitors: [], opt_ins: [], downloads: [] },
    byAngle: { visitors: [], opt_ins: [], downloads: [] },
  });
  assert.deepEqual(
    s.gated.map((g) => g.channel),
    ["search_console", "partner", "email"]
  );
  for (const g of s.gated) {
    assert.equal(g.visitors, null);
    assert.equal(g.opt_ins, null);
    assert.equal(g.downloads, null);
  }
});
check("partner/email source rows forced blank even with tagged rows", () => {
  const rows = m.buildSourceRows({
    visitors: [
      { key: "partner", n: 7 },
      { key: "blog", n: 10 },
    ],
    opt_ins: [{ key: "email", n: 3 }],
    downloads: [],
  });
  const partner = rows.find((r) => r.source === "partner");
  assert.equal(partner.status, "gated");
  assert.equal(partner.visitors, null);
  assert.equal(partner.opt_ins, null);
  const email = rows.find((r) => r.source === "email");
  assert.equal(email.status, "gated");
  assert.equal(email.opt_ins, null);
  const blog = rows.find((r) => r.source === "blog");
  assert.equal(blog.status, "measured");
  assert.equal(blog.visitors, 10);
  // Measured metric, absent group: a real 0, distinct from blank.
  assert.equal(blog.opt_ins, 0);
  assert.equal(blog.downloads, 0);
});
check("unknown source/angle rows keep null key, sorted last", () => {
  const rows = m.buildSourceRows({
    visitors: [
      { key: null, n: 4 },
      { key: "blog", n: 10 },
    ],
    opt_ins: [{ key: null, n: 1 }],
    downloads: [{ key: null, n: 1 }],
  });
  assert.equal(rows[rows.length - 1].source, null);
  assert.equal(rows[rows.length - 1].visitors, 4);
  const angles = m.buildAngleRows({
    visitors: [{ key: null, n: 4 }],
    opt_ins: [{ key: "dream_future_self", n: 2 }],
    downloads: [],
  });
  assert.equal(angles[angles.length - 1].angle_tag, null);
});
check("unavailable metric is null everywhere, never zero", () => {
  const s = m.buildMeasurementSummary({
    totals: { visitors: null, opt_ins: null, downloads: null },
    bySource: { visitors: null, opt_ins: null, downloads: null },
    byAngle: { visitors: null, opt_ins: null, downloads: null },
  });
  assert.equal(s.totals.visitors, null);
  assert.equal(s.totals.opt_ins, null);
  assert.equal(s.totals.downloads, null);
  assert.equal(s.totals.opt_in_rate, null);
  assert.deepEqual(s.by_source, []);
});
check("definitions name all three denominators", () => {
  assert.ok(m.DENOMINATOR_DEFINITIONS.visitors.includes("/start"));
  assert.ok(m.DENOMINATOR_DEFINITIONS.opt_ins.includes("leads"));
  assert.ok(m.DENOMINATOR_DEFINITIONS.downloads.includes("guide_download"));
});

console.log(`\nMEASUREMENT_TEST_PASS ${passed}/${passed}`);
