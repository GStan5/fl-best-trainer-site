// S-NG2 acceptance (PLAN-006 §14.3): the generated site registry
// matches the registry of record (regenerate + diff, fields and
// values); guide_status round-trips distinctly for all eight values;
// the compound entries (#14, #15) carry the precedence value in
// guide_status and the full block set in verdict_conditions.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
// @ts-ignore — plain .mjs generator shared with the script
import { generateRegistrySource, GUIDE_STATUSES, GUIDE_STATUS_REPORTING_VIEW } from "./generate.mjs";
import { GUIDES, guideById } from "./registry";

const here = path.dirname(fileURLToPath(import.meta.url));

test("generated registry matches the registry of record exactly", async () => {
  const expected = await generateRegistrySource();
  const current = fs.readFileSync(path.join(here, "registry.ts"), "utf8");
  assert.equal(current, expected);
});

test("all 18 guides are registered, guide #1 live", () => {
  assert.equal(GUIDES.length, 18);
  assert.equal(guideById("guide-01")?.guide_status, "live");
  assert.equal(guideById("guide-01")?.avatar_id, "at-home-starter");
  assert.equal(guideById("guide-01")?.defining_thought_id, "starter-a1-start");
});

test("guide_status: eight distinct lifecycle values, reporting view covers each distinctly where the design maps it", () => {
  assert.equal(GUIDE_STATUSES.length, 8);
  assert.equal(new Set(GUIDE_STATUSES).size, 8);
  // Every stored value is a real lifecycle value.
  for (const g of GUIDES) assert.ok(GUIDE_STATUSES.includes(g.guide_status), g.guide_id);
  // The reporting view is defined for all eight and never collapses
  // two lifecycle values that §4.3 keeps apart in storage: drafted
  // and blocked-safety both report as "proposed" yet round-trip as
  // themselves.
  for (const s of GUIDE_STATUSES) assert.ok(GUIDE_STATUS_REPORTING_VIEW[s], s);
  assert.equal(guideById("guide-04")?.guide_status, "drafted");
  assert.equal(guideById("guide-17")?.guide_status, "blocked-safety");
  assert.notEqual(guideById("guide-04")?.guide_status, guideById("guide-17")?.guide_status);
  // The values actually in use span six of the eight today.
  const inUse = new Set(GUIDES.map((g) => g.guide_status));
  assert.deepEqual(
    [...inUse].sort(),
    ["blocked-evidence", "blocked-record", "blocked-safety", "drafted", "live", "registry-only"],
  );
});

test("compound blocks (#14, #15): precedence value in guide_status, full set in verdict_conditions", () => {
  const g14 = guideById("guide-14")!;
  assert.equal(g14.guide_status, "blocked-safety");
  assert.match(g14.verdict_conditions ?? "", /blocked-evidence/);
  assert.match(g14.verdict_conditions ?? "", /blocked-safety/);
  const g15 = guideById("guide-15")!;
  assert.equal(g15.guide_status, "blocked-safety");
  assert.match(g15.verdict_conditions ?? "", /blocked-evidence/);
  assert.match(g15.verdict_conditions ?? "", /blocked-record/);
  assert.match(g15.verdict_conditions ?? "", /blocked-safety/);
});

test("blocked and GENERIC discipline: blocked guides carry their block in the data, push-pull-legs is not a guide", () => {
  for (const g of GUIDES) {
    if (g.guide_status.startsWith("blocked")) {
      // The block is in the data (§4.3): either the verdict itself is
      // blocked, or — the #17/#18 shape, a conditional verdict under
      // a safety block — the block is named in verdict_conditions.
      assert.ok(
        g.filter_verdict === "blocked" || /blocked-safety|blocked-evidence|blocked-record/.test(g.verdict_conditions ?? ""),
        g.guide_id,
      );
    }
  }
  assert.equal(GUIDES.some((g) => g.niche === "push-pull-legs"), false);
  // #18's overlap is data, not prose (§3.4).
  assert.equal(guideById("guide-18")?.overlap_of, "guide-01");
});
