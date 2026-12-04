// Phase 3 money/ownership invariant tests. Pure logic only: no database,
// network, or provider is touched. Run: node --test "stan/phase3-money/*.test.mjs"
import { describe, test } from "node:test";
import assert from "node:assert/strict";

import {
  applyCredit,
  creditBalance,
  creditBalanceAt,
  emptyLedger,
  issueCredit,
  refundAsCredit,
  validateLedger,
} from "./credits.mjs";
import {
  addDaysIso,
  applyEarnShift,
  initialTenureState,
  processTenureEvent,
  recordCompleteWeeks,
} from "./tenure.mjs";
import {
  canAccess,
  emptyAccessState,
  hasMembershipAccess,
  ownsItem,
  processAccessEvent,
} from "./ownership.mjs";
import {
  initialMoneySpineState,
  processMoneyEvent,
  processMoneyEvents,
} from "./spine.mjs";

// Config values are passed in, never hardcoded in the logic under test.
// 12 complete weeks earning 4 free weeks is the configured shape exercised
// here; amounts are arbitrary minor units chosen by the tests.
const TENURE = { qualifyingWeeks: 12, freeWeeks: 4 };
const CONFIG = { tenure: TENURE };

describe("credit ledger: issue once", () => {
  test("issues a credit and reports the balance", () => {
    const { state, issued, duplicate } = issueCredit(emptyLedger(), {
      eventId: "evt-1",
      creditId: "cred-1",
      kind: "guarantee",
      amountMinor: 5000,
    });
    assert.equal(issued, true);
    assert.equal(duplicate, false);
    assert.equal(creditBalance(state), 5000);
    assert.deepEqual(validateLedger(state), []);
  });

  test("replaying the same issue event does not double-issue", () => {
    const first = issueCredit(emptyLedger(), {
      eventId: "evt-1",
      creditId: "cred-1",
      kind: "guarantee",
      amountMinor: 5000,
    });
    const replay = issueCredit(first.state, {
      eventId: "evt-1",
      creditId: "cred-1",
      kind: "guarantee",
      amountMinor: 5000,
    });
    assert.equal(replay.duplicate, true);
    assert.equal(replay.issued, false);
    assert.equal(creditBalance(replay.state), 5000);
    assert.equal(replay.state.entries.length, 1);
  });

  test("reusing a credit id under a new event does not double-issue", () => {
    const first = issueCredit(emptyLedger(), {
      eventId: "evt-1",
      creditId: "cred-1",
      kind: "adjustment",
      amountMinor: 5000,
    });
    const second = issueCredit(first.state, {
      eventId: "evt-2",
      creditId: "cred-1",
      kind: "adjustment",
      amountMinor: 9999,
    });
    assert.equal(second.duplicate, true);
    assert.equal(creditBalance(second.state), 5000);
  });

  test("rejects non-positive and fractional amounts", () => {
    for (const amountMinor of [0, -100, 10.5, Number.NaN]) {
      assert.throws(
        () =>
          issueCredit(emptyLedger(), {
            eventId: "evt-x",
            creditId: "cred-x",
            kind: "adjustment",
            amountMinor,
          }),
        RangeError,
      );
    }
  });
});

describe("credit ledger: apply once, roll forward, never double-spend", () => {
  function ledgerWith(amountMinor) {
    return issueCredit(emptyLedger(), {
      eventId: "issue-1",
      creditId: "cred-1",
      kind: "guarantee",
      amountMinor,
    }).state;
  }

  test("partial application rolls the remainder forward", () => {
    const applied = applyCredit(ledgerWith(5000), {
      eventId: "apply-1",
      amountDueMinor: 3000,
    });
    assert.equal(applied.application.appliedMinor, 3000);
    assert.equal(applied.remainingBalanceMinor, 2000);
    // The rolled-forward remainder is still spendable later.
    const later = applyCredit(applied.state, {
      eventId: "apply-2",
      amountDueMinor: 2000,
    });
    assert.equal(later.application.appliedMinor, 2000);
    assert.equal(later.remainingBalanceMinor, 0);
    assert.deepEqual(validateLedger(later.state), []);
  });

  test("application is capped at the balance and at the amount due", () => {
    const overDue = applyCredit(ledgerWith(5000), {
      eventId: "apply-1",
      amountDueMinor: 8000,
    });
    assert.equal(overDue.application.appliedMinor, 5000);
    assert.equal(overDue.remainingBalanceMinor, 0);
    assert.deepEqual(validateLedger(overDue.state), []);
  });

  test("replaying an application event never applies twice", () => {
    const first = applyCredit(ledgerWith(5000), {
      eventId: "apply-1",
      amountDueMinor: 3000,
    });
    const replay = applyCredit(first.state, {
      eventId: "apply-1",
      amountDueMinor: 3000,
    });
    assert.equal(replay.duplicate, true);
    assert.equal(replay.application.appliedMinor, 3000);
    assert.equal(creditBalance(replay.state), 2000);
    assert.equal(replay.state.applications.length, 1);
  });

  test("replay with a different amount due still returns the original", () => {
    const first = applyCredit(ledgerWith(5000), {
      eventId: "apply-1",
      amountDueMinor: 3000,
    });
    const replay = applyCredit(first.state, {
      eventId: "apply-1",
      amountDueMinor: 5000,
    });
    assert.equal(replay.duplicate, true);
    assert.equal(replay.application.amountDueMinor, 3000);
    assert.equal(creditBalance(replay.state), 2000);
  });

  test("spends oldest entry first across multiple credits", () => {
    let state = ledgerWith(2000);
    state = issueCredit(state, {
      eventId: "issue-2",
      creditId: "cred-2",
      kind: "adjustment",
      amountMinor: 2000,
    }).state;
    const applied = applyCredit(state, { eventId: "apply-1", amountDueMinor: 3000 });
    assert.deepEqual(applied.application.allocations, [
      { creditId: "cred-1", amountMinor: 2000 },
      { creditId: "cred-2", amountMinor: 1000 },
    ]);
    assert.equal(applied.remainingBalanceMinor, 1000);
    assert.deepEqual(validateLedger(applied.state), []);
  });

  test("an exhausted ledger applies zero, never negative", () => {
    const drained = applyCredit(ledgerWith(1000), {
      eventId: "apply-1",
      amountDueMinor: 1000,
    }).state;
    const again = applyCredit(drained, { eventId: "apply-2", amountDueMinor: 1000 });
    assert.equal(again.application.appliedMinor, 0);
    assert.equal(creditBalance(again.state), 0);
    assert.deepEqual(validateLedger(again.state), []);
  });
});

describe("credit ledger: never expires, refund is credit never cash", () => {
  test("balance is identical far in the future; expiry is null", () => {
    const { state } = issueCredit(emptyLedger(), {
      eventId: "evt-1",
      creditId: "cred-1",
      kind: "guarantee",
      amountMinor: 5000,
    });
    assert.equal(state.entries[0].expiresAt, null);
    assert.equal(creditBalanceAt(state, "2026-12-03"), 5000);
    assert.equal(creditBalanceAt(state, "2036-12-03"), 5000);
    assert.equal(creditBalanceAt(state, "2126-12-03"), 5000);
  });

  test("refund issues credit only, with zero cash paid", () => {
    const result = refundAsCredit(emptyLedger(), {
      eventId: "refund-1",
      creditId: "cred-refund-1",
      amountMinor: 4200,
    });
    assert.equal(result.payoutMethod, "credit");
    assert.equal(result.cashPaidMinor, 0);
    assert.equal(result.state.entries[0].kind, "refund");
    assert.equal(creditBalance(result.state), 4200);
    const replay = refundAsCredit(result.state, {
      eventId: "refund-1",
      creditId: "cred-refund-1",
      amountMinor: 4200,
    });
    assert.equal(replay.duplicate, true);
    assert.equal(creditBalance(replay.state), 4200);
  });
});

describe("tenure: 12 complete weeks earns 4 free weeks, repeating", () => {
  test("no earn before the qualifying block completes", () => {
    const result = processTenureEvent(initialTenureState("2027-01-01"), TENURE, {
      eventId: "weeks-1",
      completeWeeks: 11,
    });
    assert.equal(result.newEarns.length, 0);
    assert.equal(result.state.nextChargeDateIso, "2027-01-01");
    assert.equal(result.state.weeksTowardNextEarn, 11);
  });

  test("the 12th complete week earns 4 free weeks and shifts the charge date 28 days", () => {
    let state = initialTenureState("2027-01-01");
    state = processTenureEvent(state, TENURE, {
      eventId: "weeks-1",
      completeWeeks: 11,
    }).state;
    const result = processTenureEvent(state, TENURE, {
      eventId: "weeks-2",
      completeWeeks: 1,
    });
    assert.equal(result.newEarns.length, 1);
    assert.equal(result.newEarns[0].freeWeeksGranted, 4);
    assert.equal(result.state.nextChargeDateIso, "2027-01-29");
    assert.equal(result.state.weeksTowardNextEarn, 0);
    assert.equal(result.state.bankedFreeWeeks, 4);
  });

  test("repeats: 24 complete weeks earn twice, 8 free weeks, 56 days of shift", () => {
    const result = processTenureEvent(initialTenureState("2027-01-01"), TENURE, {
      eventId: "weeks-1",
      completeWeeks: 24,
    });
    assert.equal(result.newEarns.length, 2);
    assert.equal(result.state.bankedFreeWeeks, 8);
    assert.equal(result.state.nextChargeDateIso, addDaysIso("2027-01-01", 56));
    assert.equal(result.state.nextChargeDateIso, "2027-02-26");
  });

  test("leftover weeks bank toward the next earn", () => {
    let state = initialTenureState("2027-01-01");
    state = processTenureEvent(state, TENURE, {
      eventId: "weeks-1",
      completeWeeks: 14,
    }).state;
    assert.equal(state.weeksTowardNextEarn, 2);
    const result = processTenureEvent(state, TENURE, {
      eventId: "weeks-2",
      completeWeeks: 10,
    });
    assert.equal(result.newEarns.length, 1);
    assert.equal(result.state.totalCompleteWeeks, 24);
    assert.equal(result.state.nextChargeDateIso, "2027-02-26");
  });

  test("only complete weeks count: fractional weeks are rejected", () => {
    assert.throws(
      () =>
        processTenureEvent(initialTenureState("2027-01-01"), TENURE, {
          eventId: "weeks-1",
          completeWeeks: 11.5,
        }),
      RangeError,
    );
  });

  test("config drives the numbers, not hardcoded values", () => {
    const result = processTenureEvent(
      initialTenureState("2027-01-01"),
      { qualifyingWeeks: 6, freeWeeks: 2 },
      { eventId: "weeks-1", completeWeeks: 6 },
    );
    assert.equal(result.newEarns[0].freeWeeksGranted, 2);
    assert.equal(result.state.nextChargeDateIso, "2027-01-15");
  });
});

describe("tenure: billing date shifts exactly once per earn", () => {
  test("replaying the whole tenure event does not shift again", () => {
    const first = processTenureEvent(initialTenureState("2027-01-01"), TENURE, {
      eventId: "weeks-1",
      completeWeeks: 12,
    });
    const replay = processTenureEvent(first.state, TENURE, {
      eventId: "weeks-1",
      completeWeeks: 12,
    });
    assert.equal(replay.duplicate, true);
    assert.equal(replay.state.nextChargeDateIso, "2027-01-29");
    assert.equal(replay.state.earns.length, 1);
    assert.equal(replay.state.totalCompleteWeeks, 12);
  });

  test("applying the same earn's shift repeatedly shifts once", () => {
    const recorded = recordCompleteWeeks(initialTenureState("2027-01-01"), TENURE, {
      eventId: "weeks-1",
      completeWeeks: 12,
    });
    const earnId = recorded.newEarns[0].earnId;
    const once = applyEarnShift(recorded.state, earnId);
    assert.equal(once.applied, true);
    assert.equal(once.state.nextChargeDateIso, "2027-01-29");
    const twice = applyEarnShift(once.state, earnId);
    assert.equal(twice.applied, false);
    assert.equal(twice.duplicate, true);
    assert.equal(twice.state.nextChargeDateIso, "2027-01-29");
  });

  test("shift crosses month and year boundaries correctly", () => {
    assert.equal(addDaysIso("2026-12-15", 28), "2027-01-12");
    assert.equal(addDaysIso("2028-02-01", 28), "2028-02-29"); // leap year
    assert.throws(() => addDaysIso("2027-02-30", 1), TypeError);
  });

  test("configured banked cap bounds the grant arithmetic", () => {
    const capped = { qualifyingWeeks: 12, freeWeeks: 4, maxBankedFreeWeeks: 6 };
    const result = processTenureEvent(initialTenureState("2027-01-01"), capped, {
      eventId: "weeks-1",
      completeWeeks: 36,
    });
    assert.deepEqual(
      result.newEarns.map((earn) => earn.freeWeeksGranted),
      [4, 2, 0],
    );
    assert.equal(result.state.bankedFreeWeeks, 6);
    assert.equal(result.state.nextChargeDateIso, addDaysIso("2027-01-01", 42));
  });
});

describe("ownership vs membership access", () => {
  function ownedAndMember() {
    let state = emptyAccessState();
    state = processAccessEvent(state, {
      eventId: "buy-1",
      type: "item_purchased",
      itemId: "item-a",
    }).state;
    state = processAccessEvent(state, {
      eventId: "sub-1",
      type: "membership_started",
    }).state;
    return state;
  }

  test("owned item and membership access are both available while active", () => {
    const state = ownedAndMember();
    assert.equal(canAccess(state, { kind: "owned_item", itemId: "item-a" }), true);
    assert.equal(canAccess(state, { kind: "membership" }), true);
    assert.equal(canAccess(state, { kind: "owned_item", itemId: "item-b" }), false);
  });

  test("ownership survives membership lapse; membership access does not", () => {
    const state = processAccessEvent(ownedAndMember(), {
      eventId: "lapse-1",
      type: "membership_lapsed",
    }).state;
    assert.equal(ownsItem(state, "item-a"), true);
    assert.equal(canAccess(state, { kind: "owned_item", itemId: "item-a" }), true);
    assert.equal(hasMembershipAccess(state), false);
    assert.equal(canAccess(state, { kind: "membership" }), false);
  });

  test("cancellation revokes membership access; ownership remains distinct", () => {
    const state = processAccessEvent(ownedAndMember(), {
      eventId: "cancel-1",
      type: "membership_cancelled",
    }).state;
    assert.equal(state.membershipStatus, "cancelled");
    assert.equal(hasMembershipAccess(state), false);
    assert.equal(ownsItem(state, "item-a"), true);
    assert.equal(canAccess(state, { kind: "owned_item", itemId: "item-a" }), true);
  });

  test("renewal after lapse restores membership access only", () => {
    let state = processAccessEvent(ownedAndMember(), {
      eventId: "lapse-1",
      type: "membership_lapsed",
    }).state;
    state = processAccessEvent(state, {
      eventId: "renew-1",
      type: "membership_renewed",
    }).state;
    assert.equal(hasMembershipAccess(state), true);
    assert.equal(ownsItem(state, "item-a"), true);
  });

  test("duplicate purchase and duplicate cancel events are no-ops", () => {
    const state = ownedAndMember();
    const dupBuy = processAccessEvent(state, {
      eventId: "buy-1",
      type: "item_purchased",
      itemId: "item-a",
    });
    assert.equal(dupBuy.duplicate, true);
    assert.deepEqual(dupBuy.state.ownedItemIds, ["item-a"]);
    // Same item under a new event still yields a single ownership record.
    const rebuy = processAccessEvent(state, {
      eventId: "buy-2",
      type: "item_purchased",
      itemId: "item-a",
    });
    assert.deepEqual(rebuy.state.ownedItemIds, ["item-a"]);
  });
});

describe("spine: webhook replay / duplicate submission idempotency", () => {
  const events = [
    { eventId: "e1", type: "membership_started" },
    { eventId: "e2", type: "item_purchased", itemId: "item-a" },
    { eventId: "e3", type: "refund_issued", creditId: "cred-1", amountMinor: 5000 },
    { eventId: "e4", type: "credit_applied", amountDueMinor: 3000 },
    { eventId: "e5", type: "complete_weeks_recorded", completeWeeks: 12 },
  ];

  test("full flow: credit rolls forward, charge date shifts once, access distinct", () => {
    const state = processMoneyEvents(initialMoneySpineState("2027-01-01"), CONFIG, events);
    assert.equal(creditBalance(state.ledger), 2000);
    assert.deepEqual(validateLedger(state.ledger), []);
    assert.equal(state.tenure.nextChargeDateIso, "2027-01-29");
    assert.equal(canAccess(state.access, { kind: "owned_item", itemId: "item-a" }), true);
    assert.equal(canAccess(state.access, { kind: "membership" }), true);
  });

  test("replaying the entire batch changes nothing", () => {
    const once = processMoneyEvents(initialMoneySpineState("2027-01-01"), CONFIG, events);
    const twice = processMoneyEvents(once, CONFIG, events);
    assert.deepEqual(twice, once);
  });

  test("duplicates interleaved inside one batch are no-ops", () => {
    const withDupes = [...events, ...events.slice().reverse()];
    const state = processMoneyEvents(
      initialMoneySpineState("2027-01-01"),
      CONFIG,
      withDupes,
    );
    const clean = processMoneyEvents(initialMoneySpineState("2027-01-01"), CONFIG, events);
    assert.deepEqual(state, clean);
  });

  test("same event id with a mutated payload is still a duplicate", () => {
    const first = processMoneyEvent(initialMoneySpineState("2027-01-01"), CONFIG, {
      eventId: "e3",
      type: "refund_issued",
      creditId: "cred-1",
      amountMinor: 5000,
    });
    const mutated = processMoneyEvent(first.state, CONFIG, {
      eventId: "e3",
      type: "refund_issued",
      creditId: "cred-1",
      amountMinor: 999999,
    });
    assert.equal(mutated.duplicate, true);
    assert.equal(creditBalance(mutated.state.ledger), 5000);
  });

  test("lapse then cancel through the spine keeps ownership, revokes membership", () => {
    let state = processMoneyEvents(initialMoneySpineState("2027-01-01"), CONFIG, events);
    state = processMoneyEvent(state, CONFIG, {
      eventId: "e6",
      type: "membership_lapsed",
    }).state;
    assert.equal(ownsItem(state.access, "item-a"), true);
    assert.equal(hasMembershipAccess(state.access), false);
    state = processMoneyEvent(state, CONFIG, {
      eventId: "e7",
      type: "membership_cancelled",
    }).state;
    assert.equal(state.access.membershipStatus, "cancelled");
    assert.equal(ownsItem(state.access, "item-a"), true);
    assert.equal(creditBalance(state.ledger), 2000); // credit survives too
  });

  test("unknown event types and missing ids are rejected", () => {
    assert.throws(
      () =>
        processMoneyEvent(initialMoneySpineState("2027-01-01"), CONFIG, {
          eventId: "bad-1",
          type: "cash_refund_issued",
          amountMinor: 100,
        }),
      TypeError,
    );
    assert.throws(
      () =>
        processMoneyEvent(initialMoneySpineState("2027-01-01"), CONFIG, {
          type: "membership_started",
        }),
      TypeError,
    );
  });
});
