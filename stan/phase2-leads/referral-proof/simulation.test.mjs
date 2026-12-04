import assert from "node:assert/strict";
import test from "node:test";

import { createReferralProofSimulation } from "./simulation.mjs";

function journey() {
  return [
    { type: "touch", eventId: "e1", leadId: "lead-1", referrerId: "member-1", referrerKind: "member", touchedOn: "2026-01-05", codeId: "code-1" },
    { type: "conversion", eventId: "e2", leadId: "lead-1", conversionKind: "guide_signup", convertedOn: "2026-01-07" },
    {
      type: "add_proof", eventId: "e3", proofId: "proof-1", subjectId: "member-1",
      capturedOn: "2026-01-10", textRef: "proof-text-1",
      claimTags: ["chair-stands"], avatarTags: ["over-65-beginner"],
      specific: { metricId: "chair-stands", before: 5, after: 9, timeframeDays: 84 },
      permission: { status: "granted", surfaces: ["share_card"], grantedOn: "2026-01-10" },
    },
    { type: "proof_moment", eventId: "e4", memberId: "member-1", trigger: "retest_improvement", periodKey: "cycle-1", occurredOn: "2026-03-01", facts: { improved: true } },
  ];
}

test("end-to-end: member referral attributed, reward gated, proof selectable, moment asks via link", () => {
  const sim = createReferralProofSimulation();
  const receipts = sim.runJourney(journey());
  assert.deepEqual(receipts.map((r) => r.status), [
    "attributed_first_touch",
    "conversion_recorded",
    "proof_added",
    "ask",
  ]);
  assert.equal(sim.rewardEligibility("lead-1").status, "gated_open_decision");
  assert.equal(
    sim.selectProof({ surface: "share_card", claimTag: "chair-stands", avatarTag: "over-65-beginner", asOfIso: "2026-02-01" }).status,
    "proof_available",
  );
  assert.equal(sim.inventoryReport("2026-02-01").proofMomentAsks, 1);
});

test("whole-journey replay is a no-op, including mutated replay", () => {
  const sim = createReferralProofSimulation();
  sim.runJourney(journey());
  const replay = sim.runJourney(journey());
  assert.ok(replay.every((r) => r.status === "duplicate_event"));
  const mutated = journey();
  mutated[0] = { ...mutated[0], referrerId: "partner-9", referrerKind: "partner" };
  assert.equal(sim.runJourney(mutated)[0].status, "duplicate_event");
  assert.equal(sim.attributionFor("lead-1", "2026-01-20").referrerId, "member-1");
  assert.equal(sim.referralReport().firstConversions, 1);
});

test("unknown event type throws and profile mismatch is rejected", () => {
  const sim = createReferralProofSimulation();
  assert.throws(() => sim.runJourney([{ type: "send_email", eventId: "x" }]), TypeError);
  assert.throws(
    () => sim.runJourney([{ type: "touch", eventId: "x", profileId: "other", leadId: "l", referrerId: "r", referrerKind: "member", touchedOn: "2026-01-05" }]),
    /profileId mismatch/,
  );
});
