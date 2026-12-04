// Preview product-flow simulation: an in-memory adapter over the pure
// money/ownership spine (spine.mjs). No database, network, payment-provider,
// or site imports; nothing in the live site imports this. It exists to prove
// the pure invariants compose into end-to-end product flows before any real
// checkout/persistence wiring is gated in.
//
// Product-flow rules exercised here (all amounts/counts arrive via config or
// inputs — no price, cycle length, or offer value is hardcoded):
// - a purchase charges the item price, auto-applies available credit, and
//   grants ownership; buying an already-owned item is rejected, not
//   double-charged
// - membership start / renewal / cycle billing charge the cycle price with
//   credit auto-applied; partial credit rolls forward, never expires, and
//   the net due never goes negative
// - complete weeks earn free weeks per the tenure config and shift the next
//   charge date exactly once per earn; ordinary billing advances the same
//   date by the cycle length, so the two compose on one schedule
// - a guarantee claim pays one configured credit when the caller-asserted
//   window is complete and nothing improved; otherwise it pays nothing.
//   Paid and improved-denied decisions are final per claimWindowId, so a
//   second claim for the same window under fresh event/credit ids cannot
//   double-pay or flip a denial; an incomplete-window claim is not final
//   and may be re-claimed once the window completes. Guarantee and tenure
//   overlap: both pay in the same window, neither cancels the other
// - lapse/cancellation revoke membership access; ownership and credit
//   balance survive both
// - refunds are credit only; there is no cash path
//
// Idempotency: every mutating method takes a caller eventId that is globally
// unique across the simulation. Replaying an eventId (same or mutated
// payload, same or different method) returns the original receipt with
// duplicate: true and changes nothing. A call that throws (validation or an
// invalid transition) consumes nothing: state is unchanged and the eventId
// may be reused with a corrected payload. Composite flows (purchase, start,
// renew, bill) build the next spine state purely and commit only on success,
// so a failure mid-flow cannot half-charge or half-grant.
//
// Simulation boundary: inputs such as complete weeks, improvement, claim
// windows, and prices are caller-asserted, and there is no clock (the
// caller decides when a cycle is due). A refund issues credit and does not
// revoke ownership. This adapter proves money/access arithmetic and
// idempotency, not that a real retest or payment happened; a real adapter
// must source weeks/retest results itself and decide refund-vs-ownership.

import { creditBalance, validateLedger } from "./credits.mjs";
import { canAccess, hasMembershipAccess, ownsItem } from "./ownership.mjs";
import { initialMoneySpineState, processMoneyEvent } from "./spine.mjs";

function requireId(value, field) {
  if (typeof value !== "string" || value.length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
}

function requirePositiveInteger(value, field) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(
      `${field} must be a positive safe integer, got ${value}`,
    );
  }
}

function requireNonNegativeInteger(value, field) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(
      `${field} must be a non-negative safe integer, got ${value}`,
    );
  }
}

function requireConfig(config) {
  if (config === null || typeof config !== "object") {
    throw new TypeError("config must be an object");
  }
  requirePositiveInteger(config.cyclePriceMinor, "config.cyclePriceMinor");
  requirePositiveInteger(config.cycleWeeks, "config.cycleWeeks");
  if (config.tenure === null || typeof config.tenure !== "object") {
    throw new TypeError("config.tenure must be an object");
  }
  requirePositiveInteger(
    config.tenure.qualifyingWeeks,
    "config.tenure.qualifyingWeeks",
  );
  requirePositiveInteger(config.tenure.freeWeeks, "config.tenure.freeWeeks");
  if (
    config.tenure.maxBankedFreeWeeks !== undefined &&
    (!Number.isSafeInteger(config.tenure.maxBankedFreeWeeks) ||
      config.tenure.maxBankedFreeWeeks < 0)
  ) {
    throw new RangeError(
      "config.tenure.maxBankedFreeWeeks must be a non-negative integer",
    );
  }
  if (config.guarantee === null || typeof config.guarantee !== "object") {
    throw new TypeError("config.guarantee must be an object");
  }
  requirePositiveInteger(
    config.guarantee.completeWeeksRequired,
    "config.guarantee.completeWeeksRequired",
  );
  requirePositiveInteger(
    config.guarantee.creditMinor,
    "config.guarantee.creditMinor",
  );
}

/**
 * Create an in-memory product-flow simulation for one customer.
 * @param {object} config
 * @param {number} config.cyclePriceMinor membership price per cycle
 * @param {number} config.cycleWeeks weeks per billing cycle
 * @param {{qualifyingWeeks: number, freeWeeks: number,
 *   maxBankedFreeWeeks?: number}} config.tenure
 * @param {{completeWeeksRequired: number, creditMinor: number}} config.guarantee
 * @param {string} config.nextChargeDateIso first/next scheduled charge date
 */
export function createProductFlowSimulation(config) {
  requireConfig(config);
  // Copy config so later caller mutation cannot change the simulation.
  const cfg = structuredClone(config);
  let spine = initialMoneySpineState(cfg.nextChargeDateIso);
  const receiptsByEventId = new Map();
  const invoices = [];
  // Final guarantee decisions by claim window: "paid" | "denied_improved".
  // Incomplete-window claims are not recorded here, so they can be
  // re-claimed once the window completes.
  const guaranteeWindowDecisions = new Map();

  // Apply one spine event to a candidate state. A duplicate here means the
  // id collides with a derived sub-event id from an earlier composite flow
  // (legitimate top-level replays are caught by the receipt map first), so
  // it is an error, and the candidate state is discarded uncommitted.
  function applyEvent(state, event) {
    const result = processMoneyEvent(state, cfg, event);
    if (result.duplicate) {
      throw new Error(
        `event id collision: ${event.eventId} was already used inside an earlier flow`,
      );
    }
    return result.state;
  }

  // Charge an amount due against available credit. Returns the candidate
  // state plus the charge breakdown; the caller commits on success.
  function chargeWithCredit(state, eventId, amountDueMinor) {
    const balanceBefore = creditBalance(state.ledger);
    const next = applyEvent(state, {
      eventId: `${eventId}#credit-apply`,
      type: "credit_applied",
      amountDueMinor,
    });
    const application = next.ledger.applications.at(-1);
    return {
      state: next,
      grossMinor: amountDueMinor,
      creditAppliedMinor: application.appliedMinor,
      netDueMinor: amountDueMinor - application.appliedMinor,
      creditBalanceBeforeMinor: balanceBefore,
      creditBalanceAfterMinor: creditBalance(next.ledger),
    };
  }

  function commit(eventId, nextSpine, receipt, invoice) {
    spine = nextSpine;
    const stored = structuredClone(receipt);
    receiptsByEventId.set(eventId, stored);
    if (invoice) invoices.push(structuredClone(invoice));
    return { duplicate: false, receipt: structuredClone(stored) };
  }

  // Returns the replay result for an already-seen eventId, else null.
  // Validation of the replayed payload is deliberately skipped: a replay
  // with a mutated (even invalid) payload is still a duplicate no-op.
  function replayIfSeen(eventId) {
    requireId(eventId, "eventId");
    const original = receiptsByEventId.get(eventId);
    if (!original) return null;
    return { duplicate: true, receipt: structuredClone(original) };
  }

  function baseReceipt(eventId, type) {
    return {
      eventId,
      type,
      creditBalanceMinor: creditBalance(spine.ledger),
      nextChargeDateIso: spine.tenure.nextChargeDateIso,
      membershipStatus: spine.access.membershipStatus,
    };
  }

  // Charge one membership cycle and advance the schedule by the cycle
  // length. chargedForDateIso is the schedule date being billed.
  function chargeCycle(state, eventId) {
    const chargedForDateIso = state.tenure.nextChargeDateIso;
    const charge = chargeWithCredit(state, eventId, cfg.cyclePriceMinor);
    const advanced = applyEvent(charge.state, {
      eventId: `${eventId}#charge-advance`,
      type: "charge_date_advanced",
      weeks: cfg.cycleWeeks,
    });
    return { state: advanced, chargedForDateIso, ...chargeFields(charge) };
  }

  function chargeFields(charge) {
    return {
      grossMinor: charge.grossMinor,
      creditAppliedMinor: charge.creditAppliedMinor,
      netDueMinor: charge.netDueMinor,
      creditBalanceBeforeMinor: charge.creditBalanceBeforeMinor,
      creditBalanceAfterMinor: charge.creditBalanceAfterMinor,
    };
  }

  function invoiceFor(eventId, kind, charge, extra = {}) {
    return {
      eventId,
      kind,
      grossMinor: charge.grossMinor,
      creditAppliedMinor: charge.creditAppliedMinor,
      netDueMinor: charge.netDueMinor,
      ...extra,
    };
  }

  return {
    /** Buy an owned item: charge price (credit auto-applied), grant ownership. */
    purchaseItem({ eventId, itemId, priceMinor }) {
      const replay = replayIfSeen(eventId);
      if (replay) return replay;
      requireId(itemId, "itemId");
      requirePositiveInteger(priceMinor, "priceMinor");
      if (ownsItem(spine.access, itemId)) {
        throw new Error(`item already owned: ${itemId}`);
      }
      const charge = chargeWithCredit(spine, eventId, priceMinor);
      const next = applyEvent(charge.state, {
        eventId: `${eventId}#item-grant`,
        type: "item_purchased",
        itemId,
      });
      const receipt = {
        ...baseReceipt(eventId, "item_purchased"),
        itemId,
        ...chargeFields(charge),
        creditBalanceMinor: creditBalance(next.ledger),
        nextChargeDateIso: next.tenure.nextChargeDateIso,
        membershipStatus: next.access.membershipStatus,
      };
      return commit(
        eventId,
        next,
        receipt,
        invoiceFor(eventId, "item_purchase", charge, { itemId }),
      );
    },

    /** Start membership: charge the first cycle, activate access. */
    startMembership({ eventId }) {
      const replay = replayIfSeen(eventId);
      if (replay) return replay;
      if (spine.access.membershipStatus === "active") {
        throw new Error("membership is already active");
      }
      const cycle = chargeCycle(spine, eventId);
      const next = applyEvent(cycle.state, {
        eventId: `${eventId}#membership-start`,
        type: "membership_started",
      });
      const receipt = {
        ...baseReceipt(eventId, "membership_started"),
        chargedForDateIso: cycle.chargedForDateIso,
        ...chargeFields(cycle),
        creditBalanceMinor: creditBalance(next.ledger),
        nextChargeDateIso: next.tenure.nextChargeDateIso,
        membershipStatus: next.access.membershipStatus,
      };
      return commit(
        eventId,
        next,
        receipt,
        invoiceFor(eventId, "membership_cycle", cycle, {
          chargedForDateIso: cycle.chargedForDateIso,
        }),
      );
    },

    /** Bill the next cycle of an active membership. */
    billNextCycle({ eventId }) {
      const replay = replayIfSeen(eventId);
      if (replay) return replay;
      if (spine.access.membershipStatus !== "active") {
        throw new Error(
          `cannot bill a membership that is ${spine.access.membershipStatus}`,
        );
      }
      const cycle = chargeCycle(spine, eventId);
      const receipt = {
        ...baseReceipt(eventId, "membership_cycle_billed"),
        chargedForDateIso: cycle.chargedForDateIso,
        ...chargeFields(cycle),
        creditBalanceMinor: creditBalance(cycle.state.ledger),
        nextChargeDateIso: cycle.state.tenure.nextChargeDateIso,
        membershipStatus: cycle.state.access.membershipStatus,
      };
      return commit(
        eventId,
        cycle.state,
        receipt,
        invoiceFor(eventId, "membership_cycle", cycle, {
          chargedForDateIso: cycle.chargedForDateIso,
        }),
      );
    },

    /** Renew a lapsed/cancelled membership: charge a cycle, reactivate. */
    renewMembership({ eventId }) {
      const replay = replayIfSeen(eventId);
      if (replay) return replay;
      const status = spine.access.membershipStatus;
      if (status !== "lapsed" && status !== "cancelled") {
        throw new Error(`cannot renew a membership that is ${status}`);
      }
      const cycle = chargeCycle(spine, eventId);
      const next = applyEvent(cycle.state, {
        eventId: `${eventId}#membership-renew`,
        type: "membership_renewed",
      });
      const receipt = {
        ...baseReceipt(eventId, "membership_renewed"),
        chargedForDateIso: cycle.chargedForDateIso,
        ...chargeFields(cycle),
        creditBalanceMinor: creditBalance(next.ledger),
        nextChargeDateIso: next.tenure.nextChargeDateIso,
        membershipStatus: next.access.membershipStatus,
      };
      return commit(
        eventId,
        next,
        receipt,
        invoiceFor(eventId, "membership_cycle", cycle, {
          chargedForDateIso: cycle.chargedForDateIso,
        }),
      );
    },

    /** Lapse an active membership: access ends, ownership/credit survive. */
    lapseMembership({ eventId }) {
      const replay = replayIfSeen(eventId);
      if (replay) return replay;
      if (spine.access.membershipStatus !== "active") {
        throw new Error(
          `cannot lapse a membership that is ${spine.access.membershipStatus}`,
        );
      }
      const next = applyEvent(spine, { eventId, type: "membership_lapsed" });
      const receipt = {
        ...baseReceipt(eventId, "membership_lapsed"),
        creditBalanceMinor: creditBalance(next.ledger),
        nextChargeDateIso: next.tenure.nextChargeDateIso,
        membershipStatus: next.access.membershipStatus,
      };
      return commit(eventId, next, receipt, null);
    },

    /** Cancel membership: access revoked, ownership/credit survive. */
    cancelMembership({ eventId }) {
      const replay = replayIfSeen(eventId);
      if (replay) return replay;
      const status = spine.access.membershipStatus;
      if (status !== "active" && status !== "lapsed") {
        throw new Error(`cannot cancel a membership that is ${status}`);
      }
      const next = applyEvent(spine, {
        eventId,
        type: "membership_cancelled",
      });
      const receipt = {
        ...baseReceipt(eventId, "membership_cancelled"),
        creditBalanceMinor: creditBalance(next.ledger),
        nextChargeDateIso: next.tenure.nextChargeDateIso,
        membershipStatus: next.access.membershipStatus,
      };
      return commit(eventId, next, receipt, null);
    },

    /** Issue a credit (kind is caller-named, e.g. "guarantee", "goodwill"). */
    issueCredit({ eventId, creditId, kind, amountMinor }) {
      const replay = replayIfSeen(eventId);
      if (replay) return replay;
      requireId(creditId, "creditId");
      requireId(kind, "kind");
      requirePositiveInteger(amountMinor, "amountMinor");
      const entriesBefore = spine.ledger.entries.length;
      const next = applyEvent(spine, {
        eventId,
        type: "credit_issued",
        creditId,
        kind,
        amountMinor,
      });
      const issued = next.ledger.entries.length > entriesBefore;
      const receipt = {
        ...baseReceipt(eventId, "credit_issued"),
        creditId,
        kind,
        amountMinor,
        issued,
        creditBalanceMinor: creditBalance(next.ledger),
        nextChargeDateIso: next.tenure.nextChargeDateIso,
        membershipStatus: next.access.membershipStatus,
      };
      return commit(eventId, next, receipt, null);
    },

    /** Refund as credit only. There is no cash path. */
    issueRefundAsCredit({ eventId, creditId, amountMinor }) {
      const replay = replayIfSeen(eventId);
      if (replay) return replay;
      requireId(creditId, "creditId");
      requirePositiveInteger(amountMinor, "amountMinor");
      const entriesBefore = spine.ledger.entries.length;
      const next = applyEvent(spine, {
        eventId,
        type: "refund_issued",
        creditId,
        amountMinor,
      });
      const issued = next.ledger.entries.length > entriesBefore;
      const receipt = {
        ...baseReceipt(eventId, "refund_issued"),
        creditId,
        amountMinor,
        issued,
        payoutMethod: "credit",
        cashPaidMinor: 0,
        creditBalanceMinor: creditBalance(next.ledger),
        nextChargeDateIso: next.tenure.nextChargeDateIso,
        membershipStatus: next.access.membershipStatus,
      };
      return commit(eventId, next, receipt, null);
    },

    /**
     * Decide a guarantee claim for one claim window. Pays the configured
     * credit only when the caller-asserted complete weeks meet the required
     * window and nothing improved. Paid and improved-denied decisions are
     * final per claimWindowId: a later claim for the same window under
     * fresh event/credit ids cannot double-pay or flip a denial. An
     * incomplete-window claim is not final and may be re-claimed once the
     * window completes. Tenure earns in the same window are untouched:
     * both pay.
     */
    claimGuarantee({
      eventId,
      creditId,
      claimWindowId,
      completeWeeks,
      improved,
    }) {
      const replay = replayIfSeen(eventId);
      if (replay) return replay;
      requireId(creditId, "creditId");
      requireId(claimWindowId, "claimWindowId");
      requireNonNegativeInteger(completeWeeks, "completeWeeks");
      if (typeof improved !== "boolean") {
        throw new TypeError("improved must be a boolean");
      }
      const priorDecision = guaranteeWindowDecisions.get(claimWindowId);
      const windowComplete =
        completeWeeks >= cfg.guarantee.completeWeeksRequired;
      const eligible = windowComplete && !improved && !priorDecision;

      let decision;
      let next = spine;
      let issued = false;
      if (priorDecision === "paid") {
        decision = "already_paid";
      } else if (priorDecision === "denied_improved") {
        decision = "denied_improved";
      } else if (!windowComplete) {
        decision = "incomplete_window";
      } else if (improved) {
        decision = "denied_improved";
      } else {
        const entriesBefore = spine.ledger.entries.length;
        next = applyEvent(spine, {
          eventId,
          type: "credit_issued",
          creditId,
          kind: "guarantee",
          amountMinor: cfg.guarantee.creditMinor,
        });
        issued = next.ledger.entries.length > entriesBefore;
        // A creditId collision pays nothing and leaves the window open, so
        // the claim can be retried with a fresh creditId.
        decision = issued ? "paid" : "credit_id_collision";
      }

      const receipt = {
        ...baseReceipt(eventId, "guarantee_claim_decided"),
        creditId,
        claimWindowId,
        decision,
        eligible,
        issued,
        creditMinor: issued ? cfg.guarantee.creditMinor : 0,
        payoutMethod: "credit",
        cashPaidMinor: 0,
        creditBalanceMinor: creditBalance(next.ledger),
        nextChargeDateIso: next.tenure.nextChargeDateIso,
        membershipStatus: next.access.membershipStatus,
      };
      // Record finality only after the spine event succeeded, alongside
      // the commit, so a thrown claim leaves the window undecided.
      if (decision === "paid" || decision === "denied_improved") {
        guaranteeWindowDecisions.set(claimWindowId, decision);
      }
      return commit(eventId, next, receipt, null);
    },

    /**
     * Record caller-asserted complete weeks. Each qualifying block earns
     * free weeks and shifts the next charge date exactly once per earn.
     */
    recordCompleteWeeks({ eventId, completeWeeks }) {
      const replay = replayIfSeen(eventId);
      if (replay) return replay;
      requireNonNegativeInteger(completeWeeks, "completeWeeks");
      const earnsBefore = spine.tenure.earns.length;
      const dateBefore = spine.tenure.nextChargeDateIso;
      const next = applyEvent(spine, {
        eventId,
        type: "complete_weeks_recorded",
        completeWeeks,
      });
      const newEarns = next.tenure.earns.slice(earnsBefore);
      const receipt = {
        ...baseReceipt(eventId, "complete_weeks_recorded"),
        completeWeeks,
        totalCompleteWeeks: next.tenure.totalCompleteWeeks,
        weeksTowardNextEarn: next.tenure.weeksTowardNextEarn,
        bankedFreeWeeks: next.tenure.bankedFreeWeeks,
        newEarnCount: newEarns.length,
        freeWeeksGranted: newEarns.reduce(
          (sum, earn) => sum + earn.freeWeeksGranted,
          0,
        ),
        nextChargeDateBeforeIso: dateBefore,
        creditBalanceMinor: creditBalance(next.ledger),
        nextChargeDateIso: next.tenure.nextChargeDateIso,
        membershipStatus: next.access.membershipStatus,
      };
      return commit(eventId, next, receipt, null);
    },

    ownsItem(itemId) {
      return ownsItem(spine.access, itemId);
    },

    hasMembershipAccess() {
      return hasMembershipAccess(spine.access);
    },

    canAccessOwnedItem(itemId) {
      return canAccess(spine.access, { kind: "owned_item", itemId });
    },

    /** Deep-cloned view of the whole simulation; mutating it changes nothing. */
    snapshot() {
      return structuredClone({
        creditBalanceMinor: creditBalance(spine.ledger),
        ledgerViolations: validateLedger(spine.ledger),
        ledger: spine.ledger,
        tenure: spine.tenure,
        access: spine.access,
        invoices,
        guaranteeWindowDecisions: Object.fromEntries(
          guaranteeWindowDecisions,
        ),
        receipts: [...receiptsByEventId.values()],
      });
    },
  };
}
