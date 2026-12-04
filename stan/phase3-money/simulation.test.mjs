// End-to-end product-flow tests for the in-memory simulation adapter.
// Config values below are test inputs, not product prices: the simulation
// hardcodes no amounts, cycle lengths, or week counts.

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { createProductFlowSimulation } from "./simulation.mjs";

const CONFIG = {
  cyclePriceMinor: 9700,
  cycleWeeks: 4,
  tenure: { qualifyingWeeks: 12, freeWeeks: 4 },
  guarantee: { completeWeeksRequired: 12, creditMinor: 9700 },
  nextChargeDateIso: "2027-01-01",
};

function sim(overrides = {}) {
  return createProductFlowSimulation({ ...structuredClone(CONFIG), ...overrides });
}

describe("simulation: purchase flow", () => {
  test("purchase charges, grants ownership, and invoices once", () => {
    const s = sim();
    const { duplicate, receipt } = s.purchaseItem({
      eventId: "buy-1",
      itemId: "plan-a",
      priceMinor: 50000,
    });
    assert.equal(duplicate, false);
    assert.equal(receipt.grossMinor, 50000);
    assert.equal(receipt.creditAppliedMinor, 0);
    assert.equal(receipt.netDueMinor, 50000);
    assert.equal(s.ownsItem("plan-a"), true);
    assert.equal(s.canAccessOwnedItem("plan-a"), true);
    assert.equal(s.hasMembershipAccess(), false);
    const snap = s.snapshot();
    assert.equal(snap.invoices.length, 1);
    assert.deepEqual(snap.ledgerViolations, []);
  });

  test("purchase auto-applies credit and rolls the remainder forward", () => {
    const s = sim();
    s.issueCredit({
      eventId: "cred-1",
      creditId: "c1",
      kind: "goodwill",
      amountMinor: 60000,
    });
    const { receipt } = s.purchaseItem({
      eventId: "buy-1",
      itemId: "plan-a",
      priceMinor: 50000,
    });
    assert.equal(receipt.creditAppliedMinor, 50000);
    assert.equal(receipt.netDueMinor, 0);
    assert.equal(receipt.creditBalanceAfterMinor, 10000);
    assert.equal(s.snapshot().creditBalanceMinor, 10000);
  });

  test("buying an already-owned item is rejected, not double-charged", () => {
    const s = sim();
    s.purchaseItem({ eventId: "buy-1", itemId: "plan-a", priceMinor: 50000 });
    const before = s.snapshot();
    assert.throws(
      () =>
        s.purchaseItem({
          eventId: "buy-2",
          itemId: "plan-a",
          priceMinor: 50000,
        }),
      /already owned/,
    );
    assert.deepEqual(s.snapshot(), before);
    // The rejected eventId was not consumed.
    const retry = s.purchaseItem({
      eventId: "buy-2",
      itemId: "plan-b",
      priceMinor: 1000,
    });
    assert.equal(retry.duplicate, false);
    assert.equal(s.ownsItem("plan-b"), true);
  });

  test("invalid purchase throws, changes nothing, eventId stays reusable", () => {
    const s = sim();
    const before = s.snapshot();
    assert.throws(
      () => s.purchaseItem({ eventId: "buy-1", itemId: "plan-a", priceMinor: 0 }),
      RangeError,
    );
    assert.throws(
      () =>
        s.purchaseItem({ eventId: "buy-1", itemId: "plan-a", priceMinor: 10.5 }),
      RangeError,
    );
    assert.deepEqual(s.snapshot(), before);
    const ok = s.purchaseItem({
      eventId: "buy-1",
      itemId: "plan-a",
      priceMinor: 50000,
    });
    assert.equal(ok.duplicate, false);
  });
});

describe("simulation: credit issue / apply / roll-forward", () => {
  test("credit applies across cycles until exhausted, net never negative", () => {
    const s = sim();
    s.issueCredit({
      eventId: "cred-1",
      creditId: "c1",
      kind: "goodwill",
      amountMinor: 15000,
    });
    const start = s.startMembership({ eventId: "start-1" }).receipt;
    assert.equal(start.creditAppliedMinor, 9700);
    assert.equal(start.netDueMinor, 0);
    assert.equal(start.creditBalanceAfterMinor, 5300);

    const bill = s.billNextCycle({ eventId: "bill-1" }).receipt;
    assert.equal(bill.creditAppliedMinor, 5300);
    assert.equal(bill.netDueMinor, 4400);
    assert.equal(bill.creditBalanceAfterMinor, 0);

    const bill2 = s.billNextCycle({ eventId: "bill-2" }).receipt;
    assert.equal(bill2.creditAppliedMinor, 0);
    assert.equal(bill2.netDueMinor, 9700);
    assert.deepEqual(s.snapshot().ledgerViolations, []);
  });

  test("credit never expires across a long simulated gap", () => {
    const s = sim();
    s.issueCredit({
      eventId: "cred-1",
      creditId: "c1",
      kind: "goodwill",
      amountMinor: 12345,
    });
    // Many cycles of complete weeks pass; the balance is untouched.
    s.recordCompleteWeeks({ eventId: "weeks-1", completeWeeks: 52 });
    assert.equal(s.snapshot().creditBalanceMinor, 12345);
    assert.equal(s.snapshot().ledger.entries[0].expiresAt, null);
  });

  test("same creditId under a new event does not double-issue", () => {
    const s = sim();
    s.issueCredit({
      eventId: "cred-1",
      creditId: "c1",
      kind: "goodwill",
      amountMinor: 5000,
    });
    const second = s.issueCredit({
      eventId: "cred-2",
      creditId: "c1",
      kind: "goodwill",
      amountMinor: 5000,
    }).receipt;
    assert.equal(second.issued, false);
    assert.equal(s.snapshot().creditBalanceMinor, 5000);
  });

  test("refund is credit only, zero cash", () => {
    const s = sim();
    s.purchaseItem({ eventId: "buy-1", itemId: "plan-a", priceMinor: 50000 });
    const { receipt } = s.issueRefundAsCredit({
      eventId: "refund-1",
      creditId: "r1",
      amountMinor: 50000,
    });
    assert.equal(receipt.payoutMethod, "credit");
    assert.equal(receipt.cashPaidMinor, 0);
    assert.equal(s.snapshot().creditBalanceMinor, 50000);
  });
});

describe("simulation: tenure billing-date shift exactly once", () => {
  test("12 complete weeks shift the charge date 28 days, replay does not", () => {
    const s = sim();
    s.startMembership({ eventId: "start-1" }); // bills 2027-01-01, next 2027-01-29
    assert.equal(s.snapshot().tenure.nextChargeDateIso, "2027-01-29");

    const earn = s.recordCompleteWeeks({
      eventId: "weeks-1",
      completeWeeks: 12,
    }).receipt;
    assert.equal(earn.newEarnCount, 1);
    assert.equal(earn.freeWeeksGranted, 4);
    assert.equal(earn.nextChargeDateBeforeIso, "2027-01-29");
    assert.equal(earn.nextChargeDateIso, "2027-02-26");

    const replay = s.recordCompleteWeeks({
      eventId: "weeks-1",
      completeWeeks: 12,
    });
    assert.equal(replay.duplicate, true);
    assert.equal(s.snapshot().tenure.nextChargeDateIso, "2027-02-26");
    assert.equal(s.snapshot().tenure.bankedFreeWeeks, 4);
  });

  test("a second qualifying block earns and shifts again", () => {
    const s = sim();
    s.recordCompleteWeeks({ eventId: "weeks-1", completeWeeks: 12 });
    const second = s.recordCompleteWeeks({
      eventId: "weeks-2",
      completeWeeks: 12,
    }).receipt;
    assert.equal(second.bankedFreeWeeks, 8);
    assert.equal(second.nextChargeDateIso, "2027-02-26"); // 2027-01-01 + 56d
  });

  test("leftover weeks bank toward the next earn", () => {
    const s = sim();
    const first = s.recordCompleteWeeks({
      eventId: "weeks-1",
      completeWeeks: 10,
    }).receipt;
    assert.equal(first.newEarnCount, 0);
    assert.equal(first.weeksTowardNextEarn, 10);
    const second = s.recordCompleteWeeks({
      eventId: "weeks-2",
      completeWeeks: 2,
    }).receipt;
    assert.equal(second.newEarnCount, 1);
    assert.equal(second.weeksTowardNextEarn, 0);
  });

  test("billing advance and tenure shift compose on one schedule", () => {
    const s = sim();
    s.startMembership({ eventId: "start-1" }); // next 2027-01-29
    s.recordCompleteWeeks({ eventId: "weeks-1", completeWeeks: 12 }); // +28d
    const bill = s.billNextCycle({ eventId: "bill-1" }).receipt;
    assert.equal(bill.chargedForDateIso, "2027-02-26");
    assert.equal(bill.nextChargeDateIso, "2027-03-26"); // +28d cycle
  });
});

describe("simulation: lapse keeps ownership, revokes membership", () => {
  test("lapse then cancel: owned item and credit survive, access does not", () => {
    const s = sim();
    s.purchaseItem({ eventId: "buy-1", itemId: "plan-a", priceMinor: 50000 });
    s.startMembership({ eventId: "start-1" });
    s.issueCredit({
      eventId: "cred-1",
      creditId: "c1",
      kind: "goodwill",
      amountMinor: 3000,
    });
    assert.equal(s.hasMembershipAccess(), true);

    s.lapseMembership({ eventId: "lapse-1" });
    assert.equal(s.hasMembershipAccess(), false);
    assert.equal(s.ownsItem("plan-a"), true);
    assert.equal(s.canAccessOwnedItem("plan-a"), true);
    assert.equal(s.snapshot().creditBalanceMinor, 3000);

    // Billing a lapsed membership is rejected and consumes nothing.
    assert.throws(() => s.billNextCycle({ eventId: "bill-1" }), /cannot bill/);

    s.cancelMembership({ eventId: "cancel-1" });
    assert.equal(s.snapshot().access.membershipStatus, "cancelled");
    assert.equal(s.hasMembershipAccess(), false);
    assert.equal(s.ownsItem("plan-a"), true);
    assert.equal(s.snapshot().creditBalanceMinor, 3000);
  });

  test("renewal after lapse charges a cycle and restores access only", () => {
    const s = sim();
    s.purchaseItem({ eventId: "buy-1", itemId: "plan-a", priceMinor: 50000 });
    s.startMembership({ eventId: "start-1" });
    s.lapseMembership({ eventId: "lapse-1" });
    const renew = s.renewMembership({ eventId: "renew-1" }).receipt;
    assert.equal(renew.netDueMinor, 9700);
    assert.equal(renew.membershipStatus, "active");
    assert.equal(s.hasMembershipAccess(), true);
    assert.equal(s.ownsItem("plan-a"), true);
  });

  test("invalid transitions are rejected without consuming the eventId", () => {
    const s = sim();
    assert.throws(() => s.lapseMembership({ eventId: "x-1" }), /cannot lapse/);
    assert.throws(() => s.renewMembership({ eventId: "x-2" }), /cannot renew/);
    assert.throws(() => s.cancelMembership({ eventId: "x-3" }), /cannot cancel/);
    assert.throws(() => s.billNextCycle({ eventId: "x-4" }), /cannot bill/);
    s.startMembership({ eventId: "x-1" }); // reused id after rejection works
    assert.throws(() => s.startMembership({ eventId: "x-5" }), /already active/);
    assert.equal(s.snapshot().invoices.length, 1);
  });
});

describe("simulation: guarantee + tenure overlap both pay", () => {
  test("same 12-week window: free weeks shift the date AND guarantee credit covers the cycle", () => {
    const s = sim();
    s.startMembership({ eventId: "start-1" }); // next charge 2027-01-29

    const tenure = s.recordCompleteWeeks({
      eventId: "weeks-1",
      completeWeeks: 12,
    }).receipt;
    assert.equal(tenure.freeWeeksGranted, 4);
    assert.equal(tenure.nextChargeDateIso, "2027-02-26");

    const guarantee = s.claimGuarantee({
      eventId: "claim-1",
      creditId: "g1",
      claimWindowId: "window-1",
      completeWeeks: 12,
      improved: false,
    }).receipt;
    assert.equal(guarantee.eligible, true);
    assert.equal(guarantee.issued, true);
    assert.equal(guarantee.creditMinor, 9700);
    assert.equal(guarantee.cashPaidMinor, 0);
    // Tenure payout is untouched by the guarantee payout.
    assert.equal(s.snapshot().tenure.nextChargeDateIso, "2027-02-26");
    assert.equal(s.snapshot().tenure.bankedFreeWeeks, 4);

    const bill = s.billNextCycle({ eventId: "bill-1" }).receipt;
    assert.equal(bill.chargedForDateIso, "2027-02-26"); // tenure shift held
    assert.equal(bill.creditAppliedMinor, 9700); // guarantee credit paid
    assert.equal(bill.netDueMinor, 0);
    assert.deepEqual(s.snapshot().ledgerViolations, []);
  });

  test("guarantee pays nothing when something improved", () => {
    const s = sim();
    const claim = s.claimGuarantee({
      eventId: "claim-1",
      creditId: "g1",
      claimWindowId: "window-1",
      completeWeeks: 12,
      improved: true,
    }).receipt;
    assert.equal(claim.eligible, false);
    assert.equal(claim.issued, false);
    assert.equal(claim.creditMinor, 0);
    assert.equal(s.snapshot().creditBalanceMinor, 0);
  });

  test("guarantee pays nothing before the window completes", () => {
    const s = sim();
    const claim = s.claimGuarantee({
      eventId: "claim-1",
      creditId: "g1",
      claimWindowId: "window-1",
      completeWeeks: 11,
      improved: false,
    }).receipt;
    assert.equal(claim.eligible, false);
    assert.equal(s.snapshot().creditBalanceMinor, 0);
  });

  test("a denied claim cannot be flipped by a mutated replay", () => {
    const s = sim();
    s.claimGuarantee({
      eventId: "claim-1",
      creditId: "g1",
      claimWindowId: "window-1",
      completeWeeks: 12,
      improved: true,
    });
    const replay = s.claimGuarantee({
      eventId: "claim-1",
      creditId: "g1",
      claimWindowId: "window-1",
      completeWeeks: 12,
      improved: false,
    });
    assert.equal(replay.duplicate, true);
    assert.equal(replay.receipt.eligible, false);
    assert.equal(s.snapshot().creditBalanceMinor, 0);
  });

  test("eligible claim with an already-used creditId does not double-pay", () => {
    const s = sim();
    s.claimGuarantee({
      eventId: "claim-1",
      creditId: "g1",
      claimWindowId: "window-1",
      completeWeeks: 12,
      improved: false,
    });
    const second = s.claimGuarantee({
      eventId: "claim-2",
      creditId: "g1",
      claimWindowId: "window-2",
      completeWeeks: 12,
      improved: false,
    }).receipt;
    assert.equal(second.eligible, true);
    assert.equal(second.issued, false);
    assert.equal(second.decision, "credit_id_collision");
    assert.equal(second.creditMinor, 0);
    assert.equal(s.snapshot().creditBalanceMinor, 9700);
    // The collision left window-2 open: a fresh creditId can still pay it.
    const retry = s.claimGuarantee({
      eventId: "claim-3",
      creditId: "g2",
      claimWindowId: "window-2",
      completeWeeks: 12,
      improved: false,
    }).receipt;
    assert.equal(retry.decision, "paid");
    assert.equal(s.snapshot().creditBalanceMinor, 19400);
  });

  // Audit regression: fresh event/credit ids must not double-pay a window.
  test("second claim for a paid window under fresh ids pays nothing", () => {
    const s = sim();
    s.claimGuarantee({
      eventId: "claim-1",
      creditId: "g1",
      claimWindowId: "window-1",
      completeWeeks: 12,
      improved: false,
    });
    const second = s.claimGuarantee({
      eventId: "claim-2",
      creditId: "g2",
      claimWindowId: "window-1",
      completeWeeks: 12,
      improved: false,
    }).receipt;
    assert.equal(second.decision, "already_paid");
    assert.equal(second.issued, false);
    assert.equal(s.snapshot().creditBalanceMinor, 9700);
  });

  // Audit regression: an improved denial is final for the window.
  test("improved denial cannot be flipped under fresh ids", () => {
    const s = sim();
    s.claimGuarantee({
      eventId: "claim-1",
      creditId: "g1",
      claimWindowId: "window-1",
      completeWeeks: 12,
      improved: true,
    });
    const second = s.claimGuarantee({
      eventId: "claim-2",
      creditId: "g2",
      claimWindowId: "window-1",
      completeWeeks: 12,
      improved: false,
    }).receipt;
    assert.equal(second.decision, "denied_improved");
    assert.equal(second.issued, false);
    assert.equal(s.snapshot().creditBalanceMinor, 0);
  });

  test("incomplete-window claim is not final; completed re-claim pays", () => {
    const s = sim();
    const early = s.claimGuarantee({
      eventId: "claim-1",
      creditId: "g1",
      claimWindowId: "window-1",
      completeWeeks: 11,
      improved: false,
    }).receipt;
    assert.equal(early.decision, "incomplete_window");
    const later = s.claimGuarantee({
      eventId: "claim-2",
      creditId: "g1",
      claimWindowId: "window-1",
      completeWeeks: 12,
      improved: false,
    }).receipt;
    assert.equal(later.decision, "paid");
    assert.equal(s.snapshot().creditBalanceMinor, 9700);
  });

  // Audit regression: amounts beyond the safe-integer range are rejected.
  test("unsafe-integer amounts are rejected and consume nothing", () => {
    const s = sim();
    const before = s.snapshot();
    assert.throws(
      () =>
        s.issueCredit({
          eventId: "cred-1",
          creditId: "c1",
          kind: "goodwill",
          amountMinor: Number.MAX_SAFE_INTEGER + 2,
        }),
      RangeError,
    );
    assert.deepEqual(s.snapshot(), before);
  });
});

describe("simulation: replay idempotency end to end", () => {
  function runFlow(s) {
    return [
      s.purchaseItem({ eventId: "buy-1", itemId: "plan-a", priceMinor: 50000 }),
      s.startMembership({ eventId: "start-1" }),
      s.issueCredit({
        eventId: "cred-1",
        creditId: "c1",
        kind: "goodwill",
        amountMinor: 15000,
      }),
      s.recordCompleteWeeks({ eventId: "weeks-1", completeWeeks: 12 }),
      s.claimGuarantee({
        eventId: "claim-1",
        creditId: "g1",
        claimWindowId: "window-1",
        completeWeeks: 12,
        improved: false,
      }),
      s.billNextCycle({ eventId: "bill-1" }),
      s.lapseMembership({ eventId: "lapse-1" }),
    ];
  }

  test("replaying the whole flow changes nothing", () => {
    const s = sim();
    runFlow(s);
    const before = s.snapshot();
    const replays = runFlow(s);
    assert.ok(replays.every((r) => r.duplicate === true));
    assert.deepEqual(s.snapshot(), before);
  });

  test("mutated-payload replays return the original receipt", () => {
    const s = sim();
    const original = s.purchaseItem({
      eventId: "buy-1",
      itemId: "plan-a",
      priceMinor: 50000,
    }).receipt;
    const replay = s.purchaseItem({
      eventId: "buy-1",
      itemId: "plan-b",
      priceMinor: 1,
    });
    assert.equal(replay.duplicate, true);
    assert.deepEqual(replay.receipt, original);
    assert.equal(s.ownsItem("plan-b"), false);
    assert.equal(s.snapshot().invoices.length, 1);
  });

  test("an eventId reused across methods is a duplicate, not a new action", () => {
    const s = sim();
    s.purchaseItem({ eventId: "evt-1", itemId: "plan-a", priceMinor: 50000 });
    const cross = s.issueCredit({
      eventId: "evt-1",
      creditId: "c1",
      kind: "goodwill",
      amountMinor: 999999,
    });
    assert.equal(cross.duplicate, true);
    assert.equal(cross.receipt.type, "item_purchased");
    assert.equal(s.snapshot().creditBalanceMinor, 0);
  });

  test("derived sub-event ids cannot be reused as top-level ids", () => {
    const s = sim();
    s.purchaseItem({ eventId: "buy-1", itemId: "plan-a", priceMinor: 50000 });
    const before = s.snapshot();
    assert.throws(
      () =>
        s.issueCredit({
          eventId: "buy-1#credit-apply",
          creditId: "c1",
          kind: "goodwill",
          amountMinor: 5000,
        }),
      /event id collision/,
    );
    assert.deepEqual(s.snapshot(), before);
  });

  test("snapshot and receipts are copies, not live state", () => {
    const s = sim();
    const { receipt } = s.purchaseItem({
      eventId: "buy-1",
      itemId: "plan-a",
      priceMinor: 50000,
    });
    receipt.netDueMinor = 0;
    const snap = s.snapshot();
    snap.access.ownedItemIds.length = 0;
    snap.invoices.length = 0;
    assert.equal(s.ownsItem("plan-a"), true);
    assert.equal(s.snapshot().invoices.length, 1);
    const replay = s.purchaseItem({
      eventId: "buy-1",
      itemId: "plan-a",
      priceMinor: 50000,
    });
    assert.equal(replay.receipt.netDueMinor, 50000);
  });

  test("config is copied at creation and validated", () => {
    const config = structuredClone(CONFIG);
    const s = createProductFlowSimulation(config);
    config.cyclePriceMinor = 1;
    const start = s.startMembership({ eventId: "start-1" }).receipt;
    assert.equal(start.grossMinor, 9700);

    assert.throws(() => sim({ cyclePriceMinor: 0 }), RangeError);
    assert.throws(() => sim({ cycleWeeks: 1.5 }), RangeError);
    assert.throws(
      () => sim({ tenure: { qualifyingWeeks: 0, freeWeeks: 4 } }),
      RangeError,
    );
    assert.throws(
      () => sim({ guarantee: { completeWeeksRequired: 12, creditMinor: -1 } }),
      RangeError,
    );
    assert.throws(() => sim({ nextChargeDateIso: "2027-02-30" }), TypeError);
  });
});
