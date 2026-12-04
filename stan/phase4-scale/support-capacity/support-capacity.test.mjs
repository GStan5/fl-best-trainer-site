import assert from "node:assert/strict";
import test from "node:test";

import { SUPPORT_CAPACITY_CONFIG, validateSupportCapacityConfig } from "./config.mjs";
import { createCapacityQueue } from "./queue.mjs";
import { createSupportDesk } from "./support.mjs";
import { addMonthsIso, isoWeekKey } from "./validation.mjs";

// 2026-01-05 is a Monday (ISO week 2026-W02).
const MON = "2026-01-05";

function issue(queue, creditId, over = {}) {
  return queue.issueCredit({
    eventId: `issue-${creditId}`,
    creditId,
    memberId: `member-${creditId}`,
    kind: "written_fix",
    source: "paid",
    issuedOn: "2026-01-01",
    ...over,
  });
}
function submit(queue, creditId, over = {}) {
  return queue.submitCredit({
    eventId: `submit-${creditId}`,
    creditId,
    submittedOn: MON,
    ...over,
  });
}

test("config: shipped profile valid, decided caps/expiry encoded, cost seam null", () => {
  assert.deepEqual(validateSupportCapacityConfig(SUPPORT_CAPACITY_CONFIG), []);
  assert.equal(SUPPORT_CAPACITY_CONFIG.queue.freeRedemptionPerWeek, 2);
  assert.equal(SUPPORT_CAPACITY_CONFIG.queue.fulfillmentPerWeek, 5);
  assert.equal(SUPPORT_CAPACITY_CONFIG.queue.premiumPerWeek, 2);
  assert.equal(SUPPORT_CAPACITY_CONFIG.queue.creditExpiryMonths, 6);
  assert.equal(SUPPORT_CAPACITY_CONFIG.queue.humanCapacity.costPerHourCents, null);
  const bad = structuredClone(SUPPORT_CAPACITY_CONFIG);
  bad.queue.premiumPerWeek = 9;
  assert.ok(validateSupportCapacityConfig(bad).length > 0);
});

test("date math: 6-month expiry clamps month end; ISO weeks are Monday buckets", () => {
  assert.equal(addMonthsIso("2026-08-31", 6), "2027-02-28");
  assert.equal(addMonthsIso("2026-01-15", 6), "2026-07-15");
  assert.equal(isoWeekKey("2026-01-05"), "2026-W02");
  assert.equal(isoWeekKey("2026-01-11"), "2026-W02"); // Sunday, same week
  assert.equal(isoWeekKey("2026-01-12"), "2026-W03");
});

test("fulfillment cap 5/week: sixth submission waitlists, promotes next week FIFO", () => {
  const queue = createCapacityQueue();
  for (let i = 1; i <= 6; i += 1) {
    issue(queue, `c${i}`);
    const r = submit(queue, `c${i}`);
    assert.equal(r.status, i <= 5 ? "queued" : "waitlisted_capacity");
    if (i === 6) assert.equal(r.reason, "fulfillment_cap_full");
  }
  const report = queue.capacityReport({ onDate: MON });
  assert.equal(report.used.total, 5);
  assert.equal(report.remaining.total, 0);
  assert.equal(report.waitlisted, 1);
  const promoted = queue.promoteWaitlist({ eventId: "promote-1", onDate: "2026-01-12" });
  assert.deepEqual(promoted.promoted, ["c6"]);
  assert.equal(queue.snapshotCredit("c6").weekKey, "2026-W03");
});

test("free redemption cap 2/week: third free Written Fix waitlists while paid still queues", () => {
  const queue = createCapacityQueue();
  for (let i = 1; i <= 3; i += 1) {
    issue(queue, `f${i}`, { source: "free" });
    const r = submit(queue, `f${i}`);
    assert.equal(r.status, i <= 2 ? "queued" : "waitlisted_capacity");
    if (i === 3) assert.equal(r.reason, "free_redemption_cap_full");
  }
  issue(queue, "p1", { source: "paid" });
  assert.equal(submit(queue, "p1").status, "queued"); // free never crowds out paid slots
  assert.equal(queue.capacityReport({ onDate: MON }).used.freeCap, 2);
});

test("premium cap 2/week inside the 5: third premium waitlists, non-premium still queues", () => {
  const queue = createCapacityQueue();
  for (let i = 1; i <= 3; i += 1) {
    issue(queue, `v${i}`, { kind: "video_review", premium: true });
    const r = submit(queue, `v${i}`);
    assert.equal(r.status, i <= 2 ? "queued" : "waitlisted_capacity");
    if (i === 3) assert.equal(r.reason, "premium_cap_full");
  }
  issue(queue, "w1");
  assert.equal(submit(queue, "w1").status, "queued");
});

test("waitlist promotion skips sub-cap-blocked head instead of wasting the slot", () => {
  const queue = createCapacityQueue();
  // Fill premium (2) + total to 5, then waitlist a premium then a plain item.
  issue(queue, "v1", { kind: "video_review", premium: true }); submit(queue, "v1");
  issue(queue, "v2", { kind: "video_review", premium: true }); submit(queue, "v2");
  issue(queue, "a1"); submit(queue, "a1");
  issue(queue, "a2"); submit(queue, "a2");
  issue(queue, "a3"); submit(queue, "a3");
  issue(queue, "v3", { kind: "video_review", premium: true });
  assert.equal(submit(queue, "v3").status, "waitlisted_capacity");
  issue(queue, "a4");
  assert.equal(submit(queue, "a4").status, "waitlisted_capacity");
  // Next week: premium slots are open again, so both promote in FIFO order.
  const promoted = queue.promoteWaitlist({ eventId: "promote-1", onDate: "2026-01-12" });
  assert.deepEqual(promoted.promoted, ["v3", "a4"]);
});

test("expiry: submit on expiry date is in time, day after is expired; sweep only unsubmitted", () => {
  const queue = createCapacityQueue();
  issue(queue, "c1", { issuedOn: "2026-01-01" }); // expires 2026-07-01
  assert.equal(queue.snapshotCredit("c1").expiresOn, "2026-07-01");
  assert.equal(submit(queue, "c1", { submittedOn: "2026-07-01" }).status, "queued");
  issue(queue, "c2", { issuedOn: "2026-01-01" });
  assert.equal(submit(queue, "c2", { submittedOn: "2026-07-02" }).status, "expired_before_submission");
  issue(queue, "c3", { issuedOn: "2026-01-01" });
  const sweep = queue.expireCredits({ eventId: "sweep-1", asOfIso: "2026-08-01" });
  assert.deepEqual(sweep.expired, ["c3"]); // c1 submitted in time: never expires in queue
  assert.equal(queue.snapshotCredit("c1").status, "queued");
});

test("checker != builder at assignment and completion; only assigned checker signs off", () => {
  const queue = createCapacityQueue();
  issue(queue, "c1"); submit(queue, "c1");
  assert.throws(
    () => queue.assignWork({ eventId: "as1", creditId: "c1", builderId: "sam", checkerId: "sam" }),
    /checker must differ/,
  );
  // Thrown call consumed nothing: same eventId can be reused correctly.
  assert.equal(
    queue.assignWork({ eventId: "as1", creditId: "c1", builderId: "sam", checkerId: "lee" }).status,
    "assigned",
  );
  assert.throws(
    () => queue.completeWork({ eventId: "co1", creditId: "c1", checkedBy: "sam", completedOn: "2026-01-07" }),
    /own work/,
  );
  assert.throws(
    () => queue.completeWork({ eventId: "co1", creditId: "c1", checkedBy: "pat", completedOn: "2026-01-07" }),
    /assigned checker/,
  );
  assert.equal(
    queue.completeWork({ eventId: "co1", creditId: "c1", checkedBy: "lee", completedOn: "2026-01-07" }).status,
    "completed",
  );
  // Completed work still consumed that week's fulfillment slot.
  assert.equal(queue.capacityReport({ onDate: MON }).used.total, 1);
});

test("idempotency: mutated/cross-method replay no-op; duplicate credit id cannot refresh expiry", () => {
  const queue = createCapacityQueue();
  issue(queue, "c1", { source: "free" });
  const dup = issue(queue, "c1", { eventId: "issue-again", source: "paid", issuedOn: "2026-06-01" });
  assert.equal(dup.status, "duplicate_credit_id_ignored");
  assert.equal(queue.snapshotCredit("c1").expiresOn, "2026-07-01");
  assert.equal(queue.snapshotCredit("c1").source, "free");
  submit(queue, "c1");
  assert.equal(submit(queue, "c1", { submittedOn: "2026-01-12" }).status, "duplicate_event");
  assert.equal(queue.snapshotCredit("c1").weekKey, "2026-W02");
  const cross = queue.expireCredits({ eventId: "submit-c1", asOfIso: "2027-01-01" });
  assert.equal(cross.status, "duplicate_event");
  assert.equal(queue.snapshotCredit("c1").status, "queued");
});

test("withdraw frees the slot and never extends expiry; assigned work cannot withdraw", () => {
  const queue = createCapacityQueue();
  for (let i = 1; i <= 5; i += 1) { issue(queue, `c${i}`); submit(queue, `c${i}`); }
  issue(queue, "c6");
  assert.equal(submit(queue, "c6").status, "waitlisted_capacity");
  assert.equal(queue.withdrawSubmission({ eventId: "wd1", creditId: "c1" }).status, "submission_withdrawn");
  assert.equal(queue.snapshotCredit("c1").expiresOn, "2026-07-01");
  const promoted = queue.promoteWaitlist({ eventId: "promote-1", onDate: MON });
  assert.deepEqual(promoted.promoted, ["c6"]);
  queue.assignWork({ eventId: "as1", creditId: "c2", builderId: "sam", checkerId: "lee" });
  assert.equal(queue.withdrawSubmission({ eventId: "wd2", creditId: "c2" }).status, "not_withdrawable");
});

test("human capacity seam: null until supplied, then minutes/cost computed from config", () => {
  const queue = createCapacityQueue();
  issue(queue, "c1"); submit(queue, "c1");
  const unknown = queue.capacityReport({ onDate: MON }).humanCapacity;
  assert.equal(unknown.openMinutes, null);
  assert.equal(unknown.openCostCents, null);
  assert.deepEqual(unknown.missingMinutesForKinds, ["written_fix"]);

  const config = structuredClone(SUPPORT_CAPACITY_CONFIG);
  config.queue.humanCapacity.minutesPerKind.written_fix = 30;
  config.queue.humanCapacity.costPerHourCents = 6000;
  const queue2 = createCapacityQueue(config);
  issue(queue2, "c1"); submit(queue2, "c1");
  issue(queue2, "c2"); submit(queue2, "c2");
  const known = queue2.capacityReport({ onDate: MON }).humanCapacity;
  assert.equal(known.openMinutes, 60);
  assert.equal(known.openCostCents, 6000);
});

test("per-member cap seam: null by default, enforced when supplied; profile isolation", () => {
  const queue = createCapacityQueue();
  issue(queue, "c1", { memberId: "member-x" }); submit(queue, "c1");
  issue(queue, "c2", { memberId: "member-x" });
  assert.equal(submit(queue, "c2").status, "queued");

  const config = structuredClone(SUPPORT_CAPACITY_CONFIG);
  config.queue.perMemberPerWeek = 1;
  const capped = createCapacityQueue(config);
  issue(capped, "c1", { memberId: "member-x" }); submit(capped, "c1");
  issue(capped, "c2", { memberId: "member-x" });
  const blocked = submit(capped, "c2");
  assert.equal(blocked.status, "waitlisted_capacity");
  assert.equal(blocked.reason, "per_member_cap_full");

  assert.throws(
    () => queue.issueCredit({ eventId: "z", profileId: "other", creditId: "z", memberId: "m", kind: "written_fix", source: "paid", issuedOn: "2026-01-01" }),
    /profileId mismatch/,
  );
  assert.throws(() => submit(queue, "nope", { eventId: "s-nope" }), /unknown creditId/);
  assert.throws(
    () => queue.issueCredit({ eventId: "z2", creditId: "z2", memberId: "m", kind: "phone_call", source: "paid", issuedOn: "2026-01-01" }),
    TypeError,
  );
});

// ---- Support ----

test("support routes: access/billing to links, complaint logged, refund to credit review", () => {
  const desk = createSupportDesk();
  const open = (caseId, category, over = {}) =>
    desk.openCase({ eventId: `open-${caseId}`, caseId, memberId: "member-1", category, openedOn: MON, ...over });
  assert.equal(open("k1", "access").case.route, "self_serve_access_link");
  assert.equal(open("k2", "billing").case.route, "billing_portal_link");
  const complaint = open("k3", "complaint");
  assert.equal(complaint.case.route, "complaint_log");
  assert.equal(complaint.complaintLogged, true);
  const refund = open("k4", "refund_request", { amountCents: 9700 });
  assert.equal(refund.case.route, "refund_as_credit_review");
  assert.equal(refund.refund.cashRefundAllowed, false);
  assert.equal(refund.refund.decision, null);
  assert.equal(refund.refund.amountCents, 9700); // echoed input, never computed
  for (const r of [complaint, refund]) {
    assert.equal(r.ctaKind, "link_only");
    assert.equal(r.contactAllowed, false);
    assert.equal(r.slaDays, null);
  }
  const report = desk.supportReport("2026-01-12");
  assert.equal(report.complaintLog, 1);
  assert.equal(report.byCategory.refund_request.open, 1);
  assert.equal(report.oldestOpenAgeDays, 7);
});

test("support lifecycle: resolve once, resolved cannot reopen or be rewritten, as-of report", () => {
  const desk = createSupportDesk();
  desk.openCase({ eventId: "o1", caseId: "k1", memberId: "member-1", category: "access", openedOn: MON });
  const dup = desk.openCase({ eventId: "o2", caseId: "k1", memberId: "member-2", category: "complaint", openedOn: MON });
  assert.equal(dup.status, "duplicate_case_id_ignored");
  assert.equal(desk.snapshotCase("k1").category, "access");
  assert.equal(
    desk.resolveCase({ eventId: "r1", caseId: "k1", resolvedOn: "2026-01-08" }).status,
    "case_resolved",
  );
  assert.equal(
    desk.resolveCase({ eventId: "r2", caseId: "k1", resolvedOn: "2026-01-09" }).status,
    "already_resolved",
  );
  assert.equal(desk.snapshotCase("k1").resolvedOn, "2026-01-08");
  // As-of before resolution: still open then. As-of before opening: absent.
  assert.equal(desk.supportReport("2026-01-07").byCategory.access.open, 1);
  assert.equal(desk.supportReport("2026-01-04").byCategory.access.total, 0);
  assert.throws(
    () => desk.openCase({ eventId: "o3", caseId: "k2", memberId: "m", category: "phone", openedOn: MON }),
    TypeError,
  );
  assert.throws(
    () => desk.resolveCase({ eventId: "r3", caseId: "k1", resolvedOn: "2026-01-01" }),
    TypeError,
  );
});

test("waitlist promotion cannot backdate into a week before submission", () => {
  const queue = createCapacityQueue();
  for (let i = 1; i <= 5; i += 1) { issue(queue, `c${i}`); submit(queue, `c${i}`); }
  issue(queue, "c6");
  assert.equal(submit(queue, "c6").status, "waitlisted_capacity");
  const early = queue.promoteWaitlist({ eventId: "promote-early", onDate: "2025-12-29" });
  assert.deepEqual(early.promoted, []);
  assert.equal(early.skipped[0].reason, "promotion_before_submission");
  assert.equal(queue.snapshotCredit("c6").status, "waitlisted");
});
