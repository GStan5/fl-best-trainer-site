// S-NG3 acceptance pieces (PLAN-006 §14.6): the AC-19-pattern
// payload test (no condition token leaves for a platform), the
// assignment mechanism's stability + 50/50 guide-level split, the
// fence-pass gate on pieces, and the end-to-end attribution test —
// a test signup → test purchase carries guide + variation set end
// to end (record-level, on preview data).

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  __clearAttributionForTest,
  attributionFor,
  guideView,
  recordLead,
  recordSettlement,
  recordTouch,
} from "../chain/attribution";
import { assignControl, assignPiece, guideLevelAllocation, hashBucket } from "./assignment";
import { controlPiece, mayEnterTesting, piecesForGuide } from "./pieces";
import { platformPayload } from "./platformPayload";

test("AC-19 pattern: platform payloads carry ad_category/item_family only — no guide, niche, or variation token", () => {
  for (const ev of ["guide_signup", "checkout_start", "purchase", "trial_start"]) {
    const p = platformPayload(ev)!;
    assert.deepEqual(Object.keys(p).sort(), ["ad_category", "event", "item_family"]);
    const s = JSON.stringify(p);
    for (const token of ["guide-02", "balance", "NG-BAL", "niche", "osteoporosis", "back-pain"]) {
      assert.ok(!s.includes(token), `${ev} leaked ${token}`);
    }
  }
  // Non-platform events produce no payload at all.
  assert.equal(platformPayload("landing_view"), null);
  assert.equal(platformPayload("recheck_submit"), null);
});

test("assignment: stable per visitor+slot, guide-level split is fixed 50/50", () => {
  const alloc = guideLevelAllocation("NG-BAL-H1-A", "NG-BAL-H1-B");
  const a = assignPiece("visitor-1", "guide-02:headline", alloc);
  assert.equal(assignPiece("visitor-1", "guide-02:headline", alloc), a); // stable
  let challenger = 0;
  for (let i = 0; i < 2000; i++) {
    if (assignPiece(`v-${i}`, "guide-02:headline", alloc) === "NG-BAL-H1-B") challenger++;
  }
  assert.ok(challenger > 850 && challenger < 1150, `split ${challenger}/2000`);
  assert.equal(hashBucket("v-1", "s"), hashBucket("v-1", "s"));
  // No test running → control for everyone.
  assert.equal(assignControl("anyone", "guide-02:headline", "NG-BAL-H1-A"), "NG-BAL-H1-A");
});

test("pieces: CTA locked to control; nothing enters testing without a full fence pass", () => {
  for (const guide of ["guide-02", "guide-03", "guide-04"]) {
    const cta = controlPiece(guide, "cta")!;
    assert.equal(cta.locked, true);
    assert.equal(cta.status, "control");
    for (const piece of piecesForGuide(guide)) {
      assert.equal(mayEnterTesting(piece), true, piece.piece_id);
    }
  }
  const bare = { ...controlPiece("guide-02", "headline")!, fence_pass: null };
  assert.equal(mayEnterTesting(bare), false);
});

test("end-to-end: a test signup → test purchase carries guide + variation set end to end", () => {
  __clearAttributionForTest();
  const visitor = "e2e-visitor";
  const variationSet = ["NG-BAL-H1-A", "NG-BAL-IMG-A", "NG-BAL-SUB-A", "NG-BAL-CTA-A"];
  // Landing: assignment under the control set (no test running).
  const assigned = ["headline", "image", "subheadline", "cta"].map((slot) =>
    assignControl(visitor, `guide-02:${slot}`, controlPiece("guide-02", slot as never)!.piece_id),
  );
  assert.deepEqual(assigned, variationSet);
  // Signup.
  recordTouch(
    visitor,
    { source: "guide", placement: null, avatar_tag: "balance", post: null, guide_id: "guide-02", variation_ids: assigned, share_origin: null },
    Date.parse("2026-12-22T12:00:00Z"),
  );
  recordLead(visitor);
  // Purchase (settlement).
  const settled = recordSettlement(visitor);
  assert.equal(settled.guide_id, "guide-02");
  assert.deepEqual(settled.variation_ids, variationSet);
  assert.deepEqual(attributionFor(visitor)?.variation_ids, variationSet);
  const row = guideView().find((g) => g.guide_id === "guide-02")!;
  assert.equal(row.leads, 1);
  assert.equal(row.buyers, 1);
  __clearAttributionForTest();
});
