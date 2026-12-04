import test from "node:test";
import assert from "node:assert/strict";
import { runJourney } from "./journey.mjs";
import { journeyView, branchView, seamsView, SCREENS, PALETTE } from "./view-model.mjs";

const result = runJourney();
const stage = (id) => result.timeline.find((s) => s.id === id).receipt;

test("one coherent timeline, preview only, synthetic", () => {
  assert.deepEqual(result.timeline.map((s) => s.id),
    ["discovery", "guide", "offer", "checkout", "onboarding", "templates",
     "tracker", "money", "persistence", "fixture-templates", "side-plan",
     "support", "referral", "measurement"]);
  assert.equal(result.previewOnly, true);
  assert.equal(result.live, false);
  assert.equal(result.synthetic, true);
});

test("guide delivery sends in simulation; angle/source tagged", () => {
  assert.equal(stage("discovery").source.status, "tagged");
  assert.equal(stage("discovery").angle.selectable, true);
  assert.equal(stage("guide").decisions[0].action, "send");
  assert.equal(stage("guide").decisions[0].live, false);
});

test("checkout price comes from resolver; access only after webhook; replay duplicate", () => {
  const c = stage("checkout");
  assert.equal(c.packageDueMinor, stage("offer").package.dueMinor);
  assert.equal(c.accessBefore.allowed, false);
  assert.equal(c.ownership.allowed, true);
  assert.equal(c.membership.allowed, true);
  assert.equal(c.packagePayment.replay.status, "duplicate");
});

test("tracker facts feed money: 12 weeks, flat retest, tenure + guarantee credit both pay", () => {
  const d = stage("tracker").derived;
  assert.equal(d.completeWeeks, 12);
  assert.equal(d.guarantee.nothingImproved, true);
  assert.equal(d.guarantee.decision, null); // claim mechanics still open
  const m = stage("money");
  assert.equal(m.tenure.receipt.freeWeeksGranted, 4);
  assert.equal(m.guarantee.receipt.decision, "paid");
  assert.equal(m.guarantee.receipt.cashPaidMinor, 0);
  assert.equal(m.bill.receipt.creditAppliedMinor, m.guarantee.receipt.creditMinor);
  assert.equal(m.bill.receipt.netDueMinor, 0);
});

test("side plan, support checker!=builder, referral reward gated", () => {
  assert.equal(stage("side-plan").syntheticCatalog, true);
  assert.ok(stage("side-plan").completion.creditDueMinor > 0);
  assert.deepEqual(stage("support").map((r) => r.status),
    ["credit_issued", "queued", "assigned", "completed"]);
  assert.equal(stage("referral").reward.eligible, null);
  assert.equal(stage("referral").syntheticProof, true);
});

test("measurement is a single dot, unjudged, bar null", () => {
  const metric = stage("measurement");
  assert.equal(metric.status, "insufficient-sample");
  assert.equal(metric.verdict, "unjudged");
  assert.equal(metric.bar, null);
});

test("trial branch: completer gated, winback routed with no discount", () => {
  const b = result.branch[0].receipt;
  assert.equal(b.completerSummary.status, "gated");
  assert.equal(b.completerSummary.dueMinor, null);
  assert.equal(b.nextStep.status, "routed");
  assert.equal(b.nextStep.discount, null);
  assert.equal(b.nextStep.copyStatus, "gated_null");
});

test("open decisions are seams, never decided here", () => {
  const ids = result.seams.map((s) => s.id);
  for (const id of ["starter-standalone", "membership-founding-cycle",
    "template-content", "template-price", "starter-placement",
    "persistence-adapter", "account-sign-in", "last-time-display",
    "referral-reward", "trial-completer-price", "content-copy", "deliverability"]) {
    assert.ok(ids.includes(id), id);
  }
  assert.equal(stage("offer").decisions.values.starterShape, null);
  assert.equal(stage("offer").decisions.values.trialCompleterEarnsCompleterPrice, null);
});

test("view models render stages without price/copy claims", () => {
  assert.equal(SCREENS.length, 5);
  const view = journeyView(result);
  assert.equal(view.stages.length, 14);
  assert.ok(view.stages.every((s) => s.detail && !/\$\d/.test(s.detail)));
  assert.equal(branchView(result).stages.length, 2);
  assert.ok(seamsView(result).seams.length >= 12);
});

function luminance(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
test("palette contrast >= 4.5:1 for text pairs", () => {
  for (const [fg, bg] of [[PALETTE.ink, PALETTE.bg], [PALETTE.muted, PALETTE.card],
    [PALETTE.seamInk, PALETTE.seamBg], ["#FFFFFF", PALETTE.navy]]) {
    const ratio = (Math.max(luminance(fg), luminance(bg)) + 0.05) /
                  (Math.min(luminance(fg), luminance(bg)) + 0.05);
    assert.ok(ratio >= 4.5, `${fg} on ${bg}: ${ratio}`);
  }
});

import { readFileSync } from "node:fs";
test("checker regressions: chronological money, claim seam, starter flag, preview sync", () => {
  const m = stage("money");
  // Interim cycles bill before the 12 weeks/retest facts land.
  assert.deepEqual(m.interimBills.map((b) => b.receipt.chargedForDateIso),
    ["2026-10-05", "2026-11-02"]);
  assert.ok(m.interimBills.every((b) => b.receipt.netDueMinor > 0));
  assert.equal(m.tenure.receipt.nextChargeDateBeforeIso, "2026-11-30");
  assert.equal(m.bill.receipt.chargedForDateIso, "2026-12-28");
  assert.equal(m.guarantee.claimMechanicsFixture, true);
  assert.equal(m.guarantee.claimMechanics, "open_not_decided");
  assert.ok(result.seams.some((s) => s.id === "claim-mechanics"));
  const starter = result.branch[0].receipt.choice.screen.options
    .find((o) => o.id === "starter");
  assert.equal(starter.syntheticFixture, true);
  assert.equal(starter.gateReason, "starter-shape-open");
  const html = readFileSync(new URL("./preview/index.html", import.meta.url), "utf8");
  for (const s of journeyView(result).stages) assert.ok(html.includes(s.label), s.label);
  for (const s of result.seams) assert.ok(html.includes(s.id), s.id);
});
