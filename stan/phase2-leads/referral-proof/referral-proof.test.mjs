import assert from "node:assert/strict";
import test from "node:test";

import { REFERRAL_PROOF_CONFIG, validateReferralProofConfig } from "./config.mjs";
import { createProofInventory } from "./proof.mjs";
import { createReferralLedger } from "./referral.mjs";

const touch = (over = {}) => ({
  eventId: "t1",
  leadId: "lead-1",
  referrerId: "partner-1",
  referrerKind: "partner",
  touchedOn: "2026-01-05",
  ...over,
});

test("config: shipped profile is valid and rewards are gated null", () => {
  assert.deepEqual(validateReferralProofConfig(REFERRAL_PROOF_CONFIG), []);
  assert.equal(REFERRAL_PROOF_CONFIG.rewards.partner, null);
  assert.equal(REFERRAL_PROOF_CONFIG.rewards.member, null);
  assert.ok(validateReferralProofConfig({ ...REFERRAL_PROOF_CONFIG, attributionWindowDays: 0 }).length > 0);
  assert.ok(
    validateReferralProofConfig({
      ...REFERRAL_PROOF_CONFIG,
      rewards: { partner: { rewardId: "x", triggerConversionKind: "nope" }, member: null },
    }).length > 0,
  );
});

test("first touch wins; later and backdated touches cannot steal attribution", () => {
  const ledger = createReferralLedger();
  assert.equal(ledger.recordTouch(touch()).status, "attributed_first_touch");
  const later = ledger.recordTouch(
    touch({ eventId: "t2", referrerId: "member-9", referrerKind: "member", touchedOn: "2026-01-01" }),
  );
  assert.equal(later.status, "ignored_later_touch");
  const attr = ledger.attributionFor("lead-1", "2026-01-20");
  assert.equal(attr.status, "attributed");
  assert.equal(attr.referrerId, "partner-1");
  assert.equal(attr.referrerKind, "partner");
  assert.equal(ledger.snapshotLead("lead-1").laterTouches.length, 1);
});

test("partner and member referrals stay distinct in report and eligibility", () => {
  const ledger = createReferralLedger();
  ledger.recordTouch(touch());
  ledger.recordTouch(touch({ eventId: "t2", leadId: "lead-2", referrerId: "member-1", referrerKind: "member" }));
  ledger.recordConversion({ eventId: "c1", leadId: "lead-1", conversionKind: "guide_signup", convertedOn: "2026-01-10" });
  ledger.recordConversion({ eventId: "c2", leadId: "lead-2", conversionKind: "guide_signup", convertedOn: "2026-01-10" });
  const report = ledger.report();
  assert.equal(report.byKind.partner.attributedConversions, 1);
  assert.equal(report.byKind.member.attributedConversions, 1);
  assert.equal(ledger.rewardEligibility("lead-1").reasons[0], "no_partner_reward_decided");
  assert.equal(ledger.rewardEligibility("lead-2").reasons[0], "no_member_reward_decided");
});

test("self-referral is ignored and does not block a later real first touch", () => {
  const ledger = createReferralLedger();
  assert.equal(
    ledger.recordTouch(touch({ referrerId: "lead-1", referrerKind: "member" })).status,
    "ignored_self_referral",
  );
  assert.equal(ledger.recordTouch(touch({ eventId: "t2" })).status, "attributed_first_touch");
});

test("window boundary: day 90 attributed, day 91 not; touch after conversion never claims", () => {
  const ledger = createReferralLedger();
  ledger.recordTouch(touch());
  // 2026-01-05 + 90 days = 2026-04-05
  assert.equal(ledger.attributionFor("lead-1", "2026-04-05").status, "attributed");
  const expired = ledger.attributionFor("lead-1", "2026-04-06");
  assert.equal(expired.status, "unattributed");
  assert.equal(expired.reason, "outside_attribution_window");

  const ledger2 = createReferralLedger();
  ledger2.recordTouch(touch({ touchedOn: "2026-01-05" }));
  ledger2.recordConversion({ eventId: "c1", leadId: "lead-1", conversionKind: "purchase", convertedOn: "2026-01-01" });
  const elig = ledger2.rewardEligibility("lead-1");
  assert.equal(elig.status, "not_eligible");
  assert.equal(elig.reasons[0], "touch_after_conversion");
});

test("reward gated null: eligible is null (unknown), reward null, never granted", () => {
  const ledger = createReferralLedger();
  ledger.recordTouch(touch());
  ledger.recordConversion({ eventId: "c1", leadId: "lead-1", conversionKind: "purchase", convertedOn: "2026-01-10" });
  const elig = ledger.rewardEligibility("lead-1");
  assert.equal(elig.status, "gated_open_decision");
  assert.equal(elig.eligible, null);
  assert.equal(elig.reward, null);
  assert.equal(elig.granted, false);
});

test("supplied reward config: trigger kind must match; one kind never enables the other", () => {
  const config = structuredClone(REFERRAL_PROOF_CONFIG);
  config.rewards.partner = { rewardId: "partner-thanks", triggerConversionKind: "purchase" };
  const ledger = createReferralLedger(config);
  ledger.recordTouch(touch());
  ledger.recordTouch(touch({ eventId: "t2", leadId: "lead-2", referrerId: "member-1", referrerKind: "member" }));
  ledger.recordConversion({ eventId: "c1", leadId: "lead-1", conversionKind: "guide_signup", convertedOn: "2026-01-10" });
  ledger.recordConversion({ eventId: "c2", leadId: "lead-2", conversionKind: "purchase", convertedOn: "2026-01-10" });
  assert.equal(ledger.rewardEligibility("lead-1").status, "not_eligible"); // wrong trigger
  assert.equal(ledger.rewardEligibility("lead-2").status, "gated_open_decision"); // member still null

  const ledger2 = createReferralLedger(config);
  ledger2.recordTouch(touch());
  ledger2.recordConversion({ eventId: "c1", leadId: "lead-1", conversionKind: "purchase", convertedOn: "2026-01-10" });
  const elig = ledger2.rewardEligibility("lead-1");
  assert.equal(elig.status, "eligible_not_granted");
  assert.equal(elig.reward, "partner-thanks");
  assert.equal(elig.granted, false);
});

test("conversion snapshots lock; a later attributed conversion still counts, none re-attributes", () => {
  const ledger = createReferralLedger();
  ledger.recordConversion({ eventId: "c1", leadId: "lead-1", conversionKind: "guide_signup", convertedOn: "2026-01-01" });
  ledger.recordTouch(touch());
  ledger.recordConversion({ eventId: "c2", leadId: "lead-1", conversionKind: "purchase", convertedOn: "2026-01-10" });
  // First snapshot stays unattributed forever; second is attributed, so
  // eligibility reaches the (gated) reward question instead of failing.
  assert.equal(ledger.snapshotLead("lead-1").conversions[0].attribution.reason, "no_first_touch");
  assert.equal(ledger.rewardEligibility("lead-1").status, "gated_open_decision");
});

test("purchase-trigger reward is not burned by an earlier guide signup", () => {
  const config = structuredClone(REFERRAL_PROOF_CONFIG);
  config.rewards.partner = { rewardId: "partner-thanks", triggerConversionKind: "purchase" };
  const ledger = createReferralLedger(config);
  ledger.recordTouch(touch());
  ledger.recordConversion({ eventId: "c1", leadId: "lead-1", conversionKind: "guide_signup", convertedOn: "2026-01-07" });
  assert.equal(ledger.rewardEligibility("lead-1").status, "not_eligible");
  ledger.recordConversion({ eventId: "c2", leadId: "lead-1", conversionKind: "purchase", convertedOn: "2026-02-01" });
  assert.equal(ledger.rewardEligibility("lead-1").status, "eligible_not_granted");
});

test("idempotency: mutated and cross-method replay are no-ops; thrown call consumes nothing", () => {
  const ledger = createReferralLedger();
  ledger.recordTouch(touch());
  const mutated = ledger.recordTouch(touch({ referrerId: "member-9", referrerKind: "member" }));
  assert.equal(mutated.status, "duplicate_event");
  assert.equal(ledger.attributionFor("lead-1", "2026-01-20").referrerId, "partner-1");
  const cross = ledger.recordConversion({
    eventId: "t1",
    leadId: "lead-1",
    conversionKind: "purchase",
    convertedOn: "2026-01-10",
  });
  assert.equal(cross.status, "duplicate_event");
  assert.equal(ledger.snapshotLead("lead-1").conversions.length, 0);
  assert.throws(() => ledger.recordTouch(touch({ eventId: "bad", touchedOn: "2026-02-30" })), TypeError);
  assert.equal(ledger.recordTouch(touch({ eventId: "bad", leadId: "lead-2" })).status, "attributed_first_touch");
});

test("profile isolation and adversarial ids; receipts are copies", () => {
  const a = createReferralLedger();
  const b = createReferralLedger({ ...structuredClone(REFERRAL_PROOF_CONFIG), profileId: "profile-2" });
  assert.throws(() => a.recordTouch(touch({ profileId: "profile-2" })), /profileId mismatch/);
  const receipt = a.recordTouch(touch({ leadId: "__proto__", referrerId: "constructor" }));
  receipt.touch.referrerId = "hacked";
  assert.equal(a.attributionFor("__proto__", "2026-01-20").referrerId, "constructor");
  assert.equal(b.attributionFor("__proto__", "2026-01-20").reason, "unknown_lead");
  assert.throws(() => a.recordTouch(touch({ eventId: "x", referrerKind: "affiliate" })), TypeError);
  assert.throws(() => a.recordTouch(null), TypeError);
});

test("report rate obeys single-dot discipline", () => {
  const ledger = createReferralLedger();
  ledger.recordTouch(touch());
  ledger.recordConversion({ eventId: "c1", leadId: "lead-1", conversionKind: "purchase", convertedOn: "2026-01-10" });
  const report = ledger.report();
  assert.equal(report.attributedRate, null);
  assert.equal(report.attributedRateStatus, "single_dot_hypothesis");
  assert.equal(report.attributedFirstConversions, 1);
});

// ---- Proof ----

const proofItem = (over = {}) => ({
  eventId: "p1",
  proofId: "proof-1",
  subjectId: "member-1",
  capturedOn: "2026-01-10",
  textRef: "proof-text-1",
  claimTags: ["chair-stands"],
  avatarTags: ["over-65-beginner"],
  specific: { metricId: "chair-stands", before: 5, after: 9, timeframeDays: 84 },
  permission: { status: "granted", surfaces: ["sales_page"], grantedOn: "2026-01-10" },
  ...over,
});
const query = { surface: "sales_page", claimTag: "chair-stands", avatarTag: "over-65-beginner", asOfIso: "2026-02-01" };

test("permissioned, matched, fresh, specific proof is usable and selectable", () => {
  const inv = createProofInventory();
  assert.equal(inv.addProof(proofItem()).status, "proof_added");
  assert.equal(inv.evaluateProof("proof-1", query).usable, true);
  const selected = inv.selectProof(query);
  assert.equal(selected.status, "proof_available");
  assert.equal(selected.items[0].proofId, "proof-1");
});

test("unpermissioned / revoked / wrong-surface proof is never usable; revocation is immediate", () => {
  const inv = createProofInventory();
  inv.addProof(proofItem({ permission: { status: "unknown", surfaces: [] } }));
  assert.deepEqual(inv.evaluateProof("proof-1", query).reasons, ["permission_unknown"]);
  assert.equal(inv.selectProof(query).status, "no_proof_available");

  const inv2 = createProofInventory();
  inv2.addProof(proofItem());
  assert.equal(inv2.evaluateProof("proof-1", { ...query, surface: "email" }).usable, false);
  inv2.updatePermission({
    eventId: "u1",
    proofId: "proof-1",
    permission: { status: "revoked", surfaces: [], revokedOn: "2026-01-20" },
  });
  assert.deepEqual(inv2.evaluateProof("proof-1", query).reasons, ["permission_revoked"]);
  // Re-adding the item cannot undo revocation.
  inv2.addProof(proofItem({ eventId: "p2" }));
  assert.equal(inv2.evaluateProof("proof-1", query).usable, false);
});

test("avatar/claim mismatch, stale, future, and vague proof are not usable", () => {
  const inv = createProofInventory();
  inv.addProof(proofItem());
  assert.ok(inv.evaluateProof("proof-1", { ...query, avatarTag: "athlete" }).reasons.includes("avatar_mismatch"));
  assert.ok(inv.evaluateProof("proof-1", { ...query, claimTag: "weight-loss" }).reasons.includes("claim_mismatch"));
  assert.ok(inv.evaluateProof("proof-1", { ...query, asOfIso: "2027-02-01" }).reasons.includes("stale"));
  assert.ok(inv.evaluateProof("proof-1", { ...query, asOfIso: "2026-01-01" }).reasons.includes("captured_in_future"));

  const vague = createProofInventory();
  vague.addProof(proofItem({ specific: null }));
  assert.ok(vague.evaluateProof("proof-1", query).reasons.includes("not_specific"));
  const noText = createProofInventory();
  noText.addProof(proofItem({ textRef: undefined }));
  assert.ok(noText.evaluateProof("proof-1", query).reasons.includes("not_specific"));
});

test("empty selection is honest no_proof_available with no fabricated item", () => {
  const inv = createProofInventory();
  const selected = inv.selectProof(query);
  assert.equal(selected.status, "no_proof_available");
  assert.deepEqual(selected.items, []);
});

test("aggregate: below minimum sample is single-dot with blank rate; at minimum rate shows", () => {
  const inv = createProofInventory();
  inv.addAggregate({
    eventId: "a1", statId: "s1", numerator: 3, denominator: 4,
    computedOn: "2026-01-15", dataBasis: "permissioned_member_data",
    claimTags: ["chair-stands"], avatarTags: ["over-65-beginner"],
  });
  const small = inv.evaluateAggregate("s1", { asOfIso: "2026-02-01" });
  assert.equal(small.usable, false);
  assert.equal(small.rate, null);
  assert.equal(small.rateStatus, "single_dot_hypothesis");
  assert.equal(small.numerator, 3);

  inv.addAggregate({
    eventId: "a2", statId: "s2", numerator: 80, denominator: 100,
    computedOn: "2026-01-15", dataBasis: "permissioned_member_data",
  });
  const big = inv.evaluateAggregate("s2", { asOfIso: "2026-02-01", priorStatId: "s1" });
  assert.equal(big.usable, true);
  assert.equal(big.rate, 0.8);
  assert.equal(big.prior.rate, null);
  assert.equal(big.changeRatePoints, null); // prior window below minimum: no change claim

  inv.addAggregate({
    eventId: "a3", statId: "s3", numerator: 70, denominator: 100,
    computedOn: "2025-10-15", dataBasis: "permissioned_member_data",
  });
  const both = inv.evaluateAggregate("s2", { asOfIso: "2026-02-01", priorStatId: "s3" });
  assert.ok(Math.abs(both.changeRatePoints - 0.1) < 1e-9);
});

test("aggregate adversarial: numerator>denominator throws, no data basis unusable, duplicate id ignored", () => {
  const inv = createProofInventory();
  assert.throws(
    () => inv.addAggregate({ eventId: "a1", statId: "s1", numerator: 5, denominator: 4, computedOn: "2026-01-15" }),
    TypeError,
  );
  inv.addAggregate({ eventId: "a1", statId: "s1", numerator: 90, denominator: 100, computedOn: "2026-01-15" });
  const ev = inv.evaluateAggregate("s1", { asOfIso: "2026-02-01" });
  assert.equal(ev.usable, false);
  assert.ok(ev.reasons.includes("no_data_basis"));
  assert.equal(ev.rate, null);
  assert.equal(
    inv.addAggregate({ eventId: "a2", statId: "s1", numerator: 100, denominator: 100, computedOn: "2026-01-15", dataBasis: "x" }).status,
    "duplicate_stat_id_ignored",
  );
});

test("proof moments: only positive facts ask, once per period, link-only zero-contact", () => {
  const inv = createProofInventory();
  const flat = inv.recordProofMoment({
    eventId: "m1", memberId: "member-1", trigger: "retest_improvement",
    periodKey: "2026-cycle-1", occurredOn: "2026-03-01", facts: { improved: false },
  });
  assert.equal(flat.ask, false);
  const ask = inv.recordProofMoment({
    eventId: "m2", memberId: "member-1", trigger: "retest_improvement",
    periodKey: "2026-cycle-1", occurredOn: "2026-03-01", facts: { improved: true },
  });
  assert.equal(ask.ask, true);
  assert.equal(ask.ctaKind, "link_only");
  assert.equal(ask.contactAllowed, false);
  const again = inv.recordProofMoment({
    eventId: "m3", memberId: "member-1", trigger: "retest_improvement",
    periodKey: "2026-cycle-1", occurredOn: "2026-03-02", facts: { improved: true },
  });
  assert.equal(again.status, "already_asked_this_period");
  const nextPeriod = inv.recordProofMoment({
    eventId: "m4", memberId: "member-1", trigger: "retest_improvement",
    periodKey: "2026-cycle-2", occurredOn: "2026-06-01", facts: { improved: true },
  });
  assert.equal(nextPeriod.ask, true);
  assert.throws(
    () => inv.recordProofMoment({ eventId: "m5", memberId: "member-1", trigger: "birthday", periodKey: "x", occurredOn: "2026-06-01", facts: {} }),
    TypeError,
  );
});

test("proof cooldown seam: enforced only when config supplies it", () => {
  const config = structuredClone(REFERRAL_PROOF_CONFIG);
  config.proof.askCooldownDays = 28;
  const inv = createProofInventory(config);
  const moment = (eventId, periodKey, occurredOn) =>
    inv.recordProofMoment({
      eventId, memberId: "member-1", trigger: "plan_completion",
      periodKey, occurredOn, facts: { completed: true },
    });
  assert.equal(moment("m1", "p1", "2026-03-01").ask, true);
  assert.equal(moment("m2", "p2", "2026-03-10").status, "cooldown");
  assert.equal(moment("m3", "p3", "2026-04-01").ask, true);
});

test("aggregate stale-but-large is not_usable, not single-dot", () => {
  const inv = createProofInventory();
  inv.addAggregate({
    eventId: "a1", statId: "s1", numerator: 80, denominator: 100,
    computedOn: "2024-01-15", dataBasis: "permissioned_member_data",
  });
  const ev = inv.evaluateAggregate("s1", { asOfIso: "2026-02-01" });
  assert.equal(ev.usable, false);
  assert.equal(ev.rate, null);
  assert.equal(ev.rateStatus, "not_usable");
  assert.ok(ev.reasons.includes("stale"));
});
