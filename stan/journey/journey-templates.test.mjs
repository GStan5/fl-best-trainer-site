import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runJourney } from "./journey.mjs";
import { templatesView, accountView } from "./view-model.mjs";

const result = runJourney();
const stage = (id) => result.timeline.find((s) => s.id === id).receipt;

test("real templates gated: access from webhook, not trainable/sellable, price null", () => {
  const t = stage("templates");
  assert.equal(t.synthetic, false);
  assert.equal(t.trainable, false);
  assert.equal(t.sellable, false);
  assert.equal(t.flagship.completeness.trainable, false);
  assert.equal(t.flagship.completeness.sellable, false);
  assert.ok(t.flagship.completeness.missingSeams.length > 0);
  assert.ok(t.flagship.completeness.sellableBlockers.includes("content-seams-open"));
  assert.ok(t.flagship.completeness.sellableBlockers.includes("price-gated-null"));
  assert.equal(t.flagship.completeness.price.priceMinor, null);
  // Offer package price never copied into the template price seam.
  assert.notEqual(t.flagship.completeness.price.priceMinor,
    stage("offer").package.dueMinor);
  assert.equal(t.flagship.access.basis, "ownership");
  assert.equal(t.flagship.access.trial.active, null); // unknown stays unknown
  assert.equal(t.starter.completeness.trainable, false);
  assert.equal(t.starter.placement.shape, null);
  assert.equal(t.starter.placement.status, "open");
});

test("persistence appends journey facts from receipts, in-memory only", () => {
  const p = stage("persistence");
  assert.equal(p.inMemoryOnly, true);
  assert.equal(p.database, null);
  assert.deepEqual(p.skipped, []);
  assert.deepEqual(p.state.ownership, ["flagship-package"]);
  assert.equal(p.state.membership.status, "active");
  assert.equal(p.state.membership.tier, "membership-top-cycle");
  // Guarantee credit issued then applied by the bill receipt: balance 0.
  const money = stage("money");
  assert.equal(money.guarantee.receipt.creditMinor,
    money.bill.receipt.creditAppliedMinor);
  assert.equal(p.state.creditBalanceCents, 0);
  assert.deepEqual(p.state.progress.map((x) => [x.label, x.value]), [
    ["complete-weeks", String(stage("tracker").derived.completeWeeks)],
    ["free-weeks-granted", String(money.tenure.receipt.freeWeeksGranted)],
    ["weeks-toward-next-earn", String(money.snapshot.tenure.weeksTowardNextEarn)],
  ]);
  const overview = Object.fromEntries(
    p.account.screens.find((s) => s.id === "overview").rows);
  assert.equal(overview["Owned forever"], "flagship-package");
  assert.match(overview["Membership access"], /^Active \(/);
  assert.match(overview["Credit balance"], /credit, never cash/);
  assert.equal(p.account.seams.signInProvider, null);
});

test("replay idempotent: credit and fixture session facts never double-count", () => {
  const p = stage("persistence");
  assert.equal(p.creditReplay.duplicate, true);
  assert.equal(p.state.creditBalanceCents, 0);
  const f = stage("fixture-templates");
  assert.equal(f.flagshipReplay.duplicate, true);
  assert.equal(f.flagshipReplay.applied, false);
  assert.equal(f.fixtureReplay.duplicate, true);
  // 3 flagship + 17 starter + 1 partial + 1 final session facts.
  assert.equal(f.fixtureState.progress.length, 22);
  assert.equal(f.starterEvaluation.fullSessions, 18);
});

test("snapshot/restore round-trip matches; cross-profile rejected", () => {
  const p = stage("persistence");
  assert.equal(p.restore.stateMatches, true);
  assert.equal(p.restore.fixtureStateMatches, true);
  assert.deepEqual(p.restore.restoredAccount, p.account);
  assert.deepEqual(p.restore.crossProfile,
    { status: "rejected", code: "cross_profile" });
});

test("offline queue flushes, conflict surfaces, trailing retained", () => {
  const p = stage("persistence");
  assert.equal(p.offline.flush.receipts.length, 1);
  assert.equal(p.offline.flush.deadLettered, 0);
  assert.equal(p.offline.conflict.code, "version_conflict");
  assert.equal(p.offline.pendingCount, 2);
  assert.deepEqual(p.offline.deadLetters, []);
  const sync = Object.fromEntries(
    p.account.screens.find((s) => s.id === "sync").rows);
  assert.equal(sync["Waiting to sync"], "2");
});

test("fixture flagship week: push/pull/legs any-3-days, 30/60 fit, labelled", () => {
  const f = stage("fixture-templates");
  assert.equal(f.syntheticFixture, true);
  assert.equal(f.completeness.flagship.synthetic, true);
  assert.equal(f.completeness.flagship.trainable, true);
  assert.equal(f.completeness.flagship.sellable, false); // fixture never sellable
  assert.equal(f.completeness.flagship.price.priceMinor, null);
  assert.deepEqual(f.flagshipWeek.sessions.map((s) => s.kind),
    ["push", "pull", "legs"]);
  assert.deepEqual(f.flagshipWeek.dayOffsets,
    stage("onboarding").free.inputs.days);
  assert.equal(f.flagshipWeek.schedule.allowed, true);
  assert.ok(f.fit30.slots.length < f.fit60.slots.length);
  assert.equal(f.flagshipEvaluation.fullSessions, 3);
  for (const session of f.flagshipWeek.sessions) {
    for (const slot of session.slots) {
      assert.match(slot.contentId, /^fixture:content:/);
    }
  }
});

test("fixture starter: partial never counts, 18th full completes, grants nothing", () => {
  const f = stage("fixture-templates");
  assert.equal(f.starterAtPartial.fullSessions, 17);
  assert.equal(f.starterAtPartial.partialSessions, 1);
  assert.equal(f.starterAtPartial.completion.completed, false);
  assert.equal(f.starterEvaluation.completion.completed, true);
  assert.equal(f.starterEvaluation.completion.requiredFullSessions, 18);
  assert.equal(f.starterEvaluation.completion.completer.eligible, null);
  assert.equal(f.starterEvaluation.completion.completer.priceMinor, null);
  assert.equal(f.starterEvaluation.completion.completer.status,
    "open-not-decided");
});

test("last-time view labelled proposed; fixture account isolated from real", () => {
  const f = stage("fixture-templates");
  assert.equal(f.lastTime.status, "proposed-g88");
  assert.equal(f.lastTime.hasHistory, true);
  assert.ok(f.lastTime.daysAgo > 0);
  const p = stage("persistence");
  assert.notEqual(f.fixtureAccountId, p.accountId);
  assert.deepEqual(f.fixtureState.ownership, []);
  assert.equal(f.fixtureState.membership, null);
  assert.ok(p.state.progress.every((x) => !x.label.startsWith("fixture-")));
});

test("seams extended honestly, unique, gated things not decided", () => {
  const ids = result.seams.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ["template-content", "template-price", "starter-placement",
    "persistence-adapter", "account-sign-in", "last-time-display"]) {
    assert.ok(ids.includes(id), id);
  }
});

test("template/account views derived from receipts, no invented price/content", () => {
  const t = templatesView(result);
  const real = Object.fromEntries(t.sections[0].rows.map((r) => [r.label, r.value]));
  assert.equal(real["Flagship trainable"], "false");
  assert.equal(real["Template price"], "blank (gated)");
  const fixture = Object.fromEntries(t.sections[1].rows.map((r) => [r.label, r.value]));
  assert.equal(fixture["Completer price"], "blank (gated)");
  assert.match(t.sections[1].title, /Synthetic fixture/);
  const a = accountView(result);
  const sync = Object.fromEntries(a.sections[2].rows.map((r) => [r.label, r.value]));
  assert.equal(sync["Database"], "blank (gated)");
  assert.match(sync["Offline conflict"], /version_conflict/);
  const html = readFileSync(new URL("./preview/index.html", import.meta.url), "utf8");
  for (const section of [...t.sections, ...a.sections]) {
    assert.ok(html.includes(section.title), section.title);
  }
  assert.ok(!html.includes("fixture:content:"), "no fixture content ids rendered");
});

import { realTemplateGate, wirePersistenceAndFixture } from "./templates-persistence.mjs";
import { JOURNEY_CONFIG } from "./config.mjs";
test("audit regressions: denied credit never issued/applied/replayed; access coerced", () => {
  const gate = realTemplateGate({
    ownershipAccess: { allowed: "yes" }, membershipAccess: { allowed: false } });
  assert.equal(gate.flagship.access.basis, null); // unknown, never granted
  const wired = wirePersistenceAndFixture({
    config: JOURNEY_CONFIG, ownershipItemId: "flagship-package",
    ownershipAccess: { allowed: true }, membershipTierId: "membership-top-cycle",
    membershipAccess: { allowed: true },
    onboardingInputs: { days: [0, 2, 4], durationMin: 30 },
    trackerDerived: { completeWeeks: 12,
      guarantee: { retestRecordedOn: "2026-11-30" } },
    tenure: { receipt: { freeWeeksGranted: 4 } },
    guarantee: { receipt: { decision: "denied", issued: false, creditMinor: 500 } },
    bill: { receipt: { creditAppliedMinor: 500, chargedForDateIso: "2026-12-28" } },
    moneyTenure: { weeksTowardNextEarn: 0 },
  });
  assert.equal(wired.persistence.state.creditBalanceCents, 0);
  assert.equal(wired.persistence.creditReplay, null);
  assert.deepEqual(wired.persistence.skipped.map((x) => x.fact),
    ["credit-issued", "credit-applied"]);
});

const wireWith = ({ ownershipAllowed = true, membershipAllowed = true,
  guaranteeReceipt = { decision: "paid", issued: true, creditMinor: 500 },
  billReceipt = { creditAppliedMinor: 500, chargedForDateIso: "2026-12-28" } } = {}) =>
  wirePersistenceAndFixture({
    config: JOURNEY_CONFIG, ownershipItemId: "flagship-package",
    ownershipAccess: { allowed: ownershipAllowed },
    membershipTierId: "membership-top-cycle",
    membershipAccess: { allowed: membershipAllowed },
    onboardingInputs: { days: [0, 2, 4], durationMin: 30 },
    trackerDerived: { completeWeeks: 12,
      guarantee: { retestRecordedOn: "2026-11-30" } },
    tenure: { receipt: { freeWeeksGranted: 4 } },
    guarantee: { receipt: guaranteeReceipt },
    bill: { receipt: billReceipt },
    moneyTenure: { weeksTowardNextEarn: 0 },
  });

test("checker P2: non-boolean allowed grants no ownership/membership in persistence", () => {
  for (const allowed of ["yes", 1, "true", {}]) {
    const wired = wireWith({ ownershipAllowed: allowed, membershipAllowed: allowed });
    assert.deepEqual(wired.persistence.state.ownership, []);
    assert.equal(wired.persistence.state.membership, null);
    assert.deepEqual(wired.persistence.skipped.slice(0, 2), [
      { fact: "ownership", reason: "webhook-access-not-granted" },
      { fact: "membership", reason: "webhook-access-not-granted" },
    ]);
    const ids = wired.persistence.appends.map((a) => a.eventId);
    assert.ok(!ids.includes("j-persist-ownership"));
    assert.ok(!ids.includes("j-persist-membership"));
  }
});

test("checker P2: non-boolean issued issues/applies/replays no credit", () => {
  for (const issued of ["yes", 1, "true"]) {
    const wired = wireWith({
      guaranteeReceipt: { decision: "paid", issued, creditMinor: 500 } });
    assert.equal(wired.persistence.state.creditBalanceCents, 0);
    assert.equal(wired.persistence.creditReplay, null);
    assert.deepEqual(wired.persistence.skipped, [
      { fact: "credit-issued", reason: "guarantee-credit-not-issued" },
      { fact: "credit-applied", reason: "credit-not-issued-or-exceeds-issued" },
    ]);
    const ids = wired.persistence.appends.map((a) => a.eventId);
    assert.ok(!ids.includes("j-persist-credit-issued"));
    assert.ok(!ids.includes("j-persist-credit-applied"));
  }
  // A non-integer amount on an issued receipt also issues nothing.
  const wired = wireWith({
    guaranteeReceipt: { decision: "paid", issued: true, creditMinor: "500" } });
  assert.equal(wired.persistence.state.creditBalanceCents, 0);
  assert.equal(wired.persistence.creditReplay, null);
  assert.equal(wired.persistence.skipped[0].reason,
    "guarantee-credit-amount-invalid");
});

test("checker P3: real vs fixture append receipts separated and labelled", () => {
  const p = stage("persistence");
  const f = stage("fixture-templates");
  assert.equal(p.appends.length, 7);
  assert.ok(p.appends.every((a) => a.accountId === p.accountId));
  assert.ok(p.appends.every((a) => a.stage === "persistence"));
  assert.ok(p.appends.every((a) => a.duplicate === false));
  assert.ok(p.appends.every((a) => !a.eventId.includes("fixture")));
  assert.equal(f.fixtureAppends.length, 22);
  assert.ok(f.fixtureAppends.every((a) => a.accountId === f.fixtureAccountId));
  assert.ok(f.fixtureAppends.every((a) => a.stage === "fixture-templates"));
  assert.equal(f.fixtureAccountAppend.accountId, f.fixtureAccountId);
  assert.equal(f.fixtureAccountAppend.stage, "fixture-templates");
  assert.equal(f.fixtureReplay.accountId, f.fixtureAccountId);
  assert.equal(f.fixtureReplay.stage, "fixture-templates");
  assert.equal(f.fixtureReplay.duplicate, true);
});

test("checker P3: fixture progress preserves actual log order", () => {
  const f = stage("fixture-templates");
  const progress = f.fixtureState.progress;
  assert.equal(progress.length, 22);
  assert.deepEqual(progress.slice(0, 3).map((x) => x.label),
    ["fixture-flagship-session", "fixture-flagship-session",
     "fixture-flagship-session"]);
  // Same-day partial was logged before the final full session and
  // stays before it (no eventId lexical re-sort).
  assert.match(progress.at(-2).value, /:partial$/);
  assert.match(progress.at(-1).value, /:full$/);
  assert.equal(progress.at(-2).value.split(":")[0],
    progress.at(-1).value.split(":")[0]);
  assert.deepEqual(f.fixtureAppends.map((a) => a.eventId).slice(-2),
    ["j-persist-j-fixture-starter-log-partial",
     "j-persist-j-fixture-starter-log-18"]);
});

test("checker P3: account screen claims no device saving or sync", () => {
  const a = accountView(result);
  const rendered = JSON.stringify(a);
  for (const claim of ["Saved on this device", "saved on this device",
    "Saved offline", "will sync", "Synced", "Waiting to sync",
    "Account and saving"]) {
    assert.ok(!rendered.includes(claim), claim);
  }
  assert.match(rendered, /In-memory only/);
  const sync = Object.fromEntries(a.sections[2].rows.map((r) => [r.label, r.value]));
  assert.equal(a.sections[2].title, "Storage (in-memory preview only)");
  assert.equal(sync["Storage"], "In-memory only — no device storage, no sync");
  assert.equal(sync["Held in offline queue (preview)"], "2");
  const html = readFileSync(new URL("./preview/index.html", import.meta.url), "utf8");
  for (const claim of ["Saved on this device", "Saved offline",
    "will sync", "Waiting to sync", "Account and saving"]) {
    assert.ok(!html.includes(claim), claim);
  }
  assert.ok(html.includes("Storage (in-memory preview only)"));
});
