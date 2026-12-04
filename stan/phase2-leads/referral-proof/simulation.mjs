// In-memory adapter wiring referral attribution + proof inventory into
// typed journeys. Whole-journey replay is a no-op (every event carries an
// eventId; mutated/cross-method replays are no-ops too). Receipts are
// copies — callers cannot mutate held state through them.

import { REFERRAL_PROOF_CONFIG } from "./config.mjs";
import { createProofInventory } from "./proof.mjs";
import { createReferralLedger } from "./referral.mjs";
import { requireId, requireObject } from "./validation.mjs";

export function createReferralProofSimulation(config = REFERRAL_PROOF_CONFIG) {
  const ledger = createReferralLedger(config);
  const proof = createProofInventory(config);

  const handlers = {
    touch: (e) => ledger.recordTouch(e),
    conversion: (e) => ledger.recordConversion(e),
    add_proof: (e) => proof.addProof(e),
    update_permission: (e) => proof.updatePermission(e),
    add_aggregate: (e) => proof.addAggregate(e),
    proof_moment: (e) => proof.recordProofMoment(e),
  };

  function runJourney(events) {
    if (!Array.isArray(events)) throw new TypeError("events must be a list");
    const receipts = [];
    for (const event of events) {
      requireObject(event, "event");
      const type = requireId(event.type, "event.type");
      const handler = handlers[type];
      if (!handler) throw new TypeError(`unknown event type: ${type}`);
      receipts.push(handler(event));
    }
    return receipts;
  }

  return {
    runJourney,
    attributionFor: ledger.attributionFor,
    rewardEligibility: ledger.rewardEligibility,
    referralReport: ledger.report,
    snapshotLead: ledger.snapshotLead,
    evaluateProof: proof.evaluateProof,
    selectProof: proof.selectProof,
    evaluateAggregate: proof.evaluateAggregate,
    inventoryReport: proof.inventoryReport,
  };
}
