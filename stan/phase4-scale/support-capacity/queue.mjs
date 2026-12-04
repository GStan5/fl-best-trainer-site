// Written Fix / video queue — capacity-capped, expiry-bound, checked work.
//
// Rules (caps/expiry from config; see config.mjs for decided values):
// - Every credit (free, bonus, paid) expires creditExpiryMonths after
//   issue. Submitting on the expiry date is in time; after it, the credit
//   is expired and never queues. A credit submitted in time never expires
//   while queued/waitlisted — the member did their part.
// - Per ISO week (derived from the submission date, never caller-named):
//   fulfillment cap, premium sub-cap, and the free-redemption cap. Over
//   any cap means waitlisted, not rejected and not silently dropped;
//   waitlist promotion is FIFO, skipping only items blocked by a sub-cap
//   so a slot is never wasted.
// - Checker != builder, enforced at assignment and again at completion:
//   only the assigned checker can sign off, and never their own work.
// - Human capacity cost is a seam: minutes/cost report as null (unknown)
//   until config supplies them. No invented trainer-time or money figure.
// - Every mutating call is idempotent by eventId; a thrown call consumes
//   nothing; receipts/snapshots are copies.

import { assertValidSupportCapacityConfig, SUPPORT_CAPACITY_CONFIG } from "./config.mjs";
import {
  addMonthsIso,
  copy,
  createEventRegistry,
  daysBetween,
  isoWeekKey,
  parseIsoDate,
  requireBool,
  requireEnum,
  requireId,
} from "./validation.mjs";

const ACTIVE_WEEK_STATUSES = new Set(["queued", "assigned", "completed"]);

export function createCapacityQueue(config = SUPPORT_CAPACITY_CONFIG) {
  assertValidSupportCapacityConfig(config);
  const q = config.queue;
  const events = createEventRegistry(config.profileId);
  const credits = new Map(); // creditId -> credit
  let sequence = 0;

  function countsForWeek(weekKey) {
    const counts = { total: 0, premium: 0, freeCap: 0, byKind: {}, bySource: {}, byMember: {} };
    for (const kind of q.kinds) counts.byKind[kind] = 0;
    for (const source of q.sources) counts.bySource[source] = 0;
    for (const c of credits.values()) {
      if (c.weekKey !== weekKey || !ACTIVE_WEEK_STATUSES.has(c.status)) continue;
      counts.total += 1;
      if (c.premium) counts.premium += 1;
      if (countsAgainstFreeCap(c)) counts.freeCap += 1;
      counts.byKind[c.kind] += 1;
      counts.bySource[c.source] += 1;
      counts.byMember[c.memberId] = (counts.byMember[c.memberId] ?? 0) + 1;
    }
    return counts;
  }

  function countsAgainstFreeCap(c) {
    return q.freeCapSources.includes(c.source) && q.freeCapKinds.includes(c.kind);
  }

  // Why a credit cannot take a slot in weekKey, or null if it fits.
  function blockReason(c, weekKey) {
    const counts = countsForWeek(weekKey);
    if (counts.total >= q.fulfillmentPerWeek) return "fulfillment_cap_full";
    if (c.premium && counts.premium >= q.premiumPerWeek) return "premium_cap_full";
    if (countsAgainstFreeCap(c) && counts.freeCap >= q.freeRedemptionPerWeek) {
      return "free_redemption_cap_full";
    }
    if (
      q.perMemberPerWeek !== null &&
      q.perMemberPerWeek !== undefined &&
      (counts.byMember[c.memberId] ?? 0) >= q.perMemberPerWeek
    ) {
      return "per_member_cap_full";
    }
    return null;
  }

  function issueCredit(input) {
    const replay = events.check(input);
    if (replay) return { ...replay, status: "duplicate_event" };
    const creditId = requireId(input.creditId, "creditId");
    const memberId = requireId(input.memberId, "memberId");
    const kind = requireEnum(input.kind, q.kinds, "kind");
    const source = requireEnum(input.source, q.sources, "source");
    parseIsoDate(input.issuedOn, "issuedOn");
    const premium = input.premium === undefined ? false : requireBool(input.premium, "premium");
    if (credits.has(creditId)) {
      // Re-issuing cannot refresh expiry, change source, or flip premium.
      return events.record(input.eventId, {
        status: "duplicate_credit_id_ignored",
        eventId: input.eventId,
        creditId,
      });
    }
    const credit = {
      creditId,
      memberId,
      kind,
      source,
      premium,
      issuedOn: input.issuedOn,
      expiresOn: addMonthsIso(input.issuedOn, q.creditExpiryMonths),
      status: "issued",
      submittedOn: null,
      weekKey: null,
      waitlistReason: null,
      builderId: null,
      checkerId: null,
      completedOn: null,
      sequence: null,
    };
    credits.set(creditId, credit);
    return events.record(input.eventId, {
      status: "credit_issued",
      eventId: input.eventId,
      credit: copy(credit),
    });
  }

  function submitCredit(input) {
    const replay = events.check(input);
    if (replay) return { ...replay, status: "duplicate_event" };
    const creditId = requireId(input.creditId, "creditId");
    parseIsoDate(input.submittedOn, "submittedOn");
    const credit = credits.get(creditId);
    if (!credit) throw new TypeError(`unknown creditId: ${creditId}`);
    if (daysBetween(credit.issuedOn, input.submittedOn) < 0) {
      throw new TypeError("submittedOn cannot be before issuedOn");
    }
    if (credit.status !== "issued") {
      return events.record(input.eventId, {
        status: "not_submittable",
        eventId: input.eventId,
        creditId,
        creditStatus: credit.status,
      });
    }
    if (daysBetween(credit.expiresOn, input.submittedOn) > 0) {
      credit.status = "expired";
      return events.record(input.eventId, {
        status: "expired_before_submission",
        eventId: input.eventId,
        creditId,
        expiresOn: credit.expiresOn,
      });
    }
    credit.submittedOn = input.submittedOn;
    sequence += 1;
    credit.sequence = sequence;
    const weekKey = isoWeekKey(input.submittedOn);
    const blocked = blockReason(credit, weekKey);
    if (blocked) {
      credit.status = "waitlisted";
      credit.weekKey = null;
      credit.waitlistReason = blocked;
      return events.record(input.eventId, {
        status: "waitlisted_capacity",
        eventId: input.eventId,
        creditId,
        weekKey,
        reason: blocked,
      });
    }
    credit.status = "queued";
    credit.weekKey = weekKey;
    credit.waitlistReason = null;
    return events.record(input.eventId, {
      status: "queued",
      eventId: input.eventId,
      creditId,
      weekKey,
    });
  }

  // Promote waitlisted credits into the week containing onDate, FIFO.
  // An item blocked only by a sub-cap is skipped (slot not wasted) and
  // keeps its place for the next promotion.
  function promoteWaitlist(input) {
    const replay = events.check(input);
    if (replay) return { ...replay, status: "duplicate_event" };
    parseIsoDate(input.onDate, "onDate");
    const weekKey = isoWeekKey(input.onDate);
    const waiting = [...credits.values()]
      .filter((c) => c.status === "waitlisted")
      .sort((a, b) => a.sequence - b.sequence);
    const promoted = [];
    const skipped = [];
    for (const credit of waiting) {
      // Promotion cannot backdate a credit into a week before it was
      // submitted; capacity is never rewritten retroactively.
      const blocked =
        daysBetween(credit.submittedOn, input.onDate) < 0
          ? "promotion_before_submission"
          : blockReason(credit, weekKey);
      if (blocked) {
        credit.waitlistReason = blocked;
        skipped.push({ creditId: credit.creditId, reason: blocked });
      } else {
        credit.status = "queued";
        credit.weekKey = weekKey;
        credit.waitlistReason = null;
        promoted.push(credit.creditId);
      }
    }
    return events.record(input.eventId, {
      status: "waitlist_promotion_run",
      eventId: input.eventId,
      weekKey,
      promoted,
      skipped,
    });
  }

  function withdrawSubmission(input) {
    const replay = events.check(input);
    if (replay) return { ...replay, status: "duplicate_event" };
    const creditId = requireId(input.creditId, "creditId");
    const credit = credits.get(creditId);
    if (!credit) throw new TypeError(`unknown creditId: ${creditId}`);
    if (credit.status !== "queued" && credit.status !== "waitlisted") {
      return events.record(input.eventId, {
        status: "not_withdrawable",
        eventId: input.eventId,
        creditId,
        creditStatus: credit.status,
      });
    }
    // Back to issued with the ORIGINAL expiry — withdrawing never extends
    // a credit's life, and the freed slot is real immediately.
    credit.status = "issued";
    credit.submittedOn = null;
    credit.weekKey = null;
    credit.waitlistReason = null;
    credit.sequence = null;
    return events.record(input.eventId, {
      status: "submission_withdrawn",
      eventId: input.eventId,
      creditId,
      expiresOn: credit.expiresOn,
    });
  }

  function assignWork(input) {
    const replay = events.check(input);
    if (replay) return { ...replay, status: "duplicate_event" };
    const creditId = requireId(input.creditId, "creditId");
    const builderId = requireId(input.builderId, "builderId");
    const checkerId = requireId(input.checkerId, "checkerId");
    if (builderId === checkerId) {
      throw new TypeError("checker must differ from builder");
    }
    const credit = credits.get(creditId);
    if (!credit) throw new TypeError(`unknown creditId: ${creditId}`);
    if (credit.status !== "queued" && credit.status !== "assigned") {
      return events.record(input.eventId, {
        status: "not_assignable",
        eventId: input.eventId,
        creditId,
        creditStatus: credit.status,
      });
    }
    credit.builderId = builderId;
    credit.checkerId = checkerId;
    credit.status = "assigned";
    return events.record(input.eventId, {
      status: "assigned",
      eventId: input.eventId,
      creditId,
      builderId,
      checkerId,
    });
  }

  function completeWork(input) {
    const replay = events.check(input);
    if (replay) return { ...replay, status: "duplicate_event" };
    const creditId = requireId(input.creditId, "creditId");
    const checkedBy = requireId(input.checkedBy, "checkedBy");
    parseIsoDate(input.completedOn, "completedOn");
    const credit = credits.get(creditId);
    if (!credit) throw new TypeError(`unknown creditId: ${creditId}`);
    if (credit.status !== "assigned") {
      return events.record(input.eventId, {
        status: "not_completable",
        eventId: input.eventId,
        creditId,
        creditStatus: credit.status,
      });
    }
    if (checkedBy === credit.builderId) {
      throw new TypeError("builder cannot check their own work");
    }
    if (checkedBy !== credit.checkerId) {
      throw new TypeError("only the assigned checker can sign off");
    }
    if (daysBetween(credit.submittedOn, input.completedOn) < 0) {
      throw new TypeError("completedOn cannot be before submittedOn");
    }
    credit.status = "completed";
    credit.completedOn = input.completedOn;
    return events.record(input.eventId, {
      status: "completed",
      eventId: input.eventId,
      creditId,
      builderId: credit.builderId,
      checkerId: credit.checkerId,
      weekKey: credit.weekKey,
    });
  }

  // Expire unsubmitted credits past expiry. Submitted-in-time credits are
  // untouched however long fulfillment takes.
  function expireCredits(input) {
    const replay = events.check(input);
    if (replay) return { ...replay, status: "duplicate_event" };
    parseIsoDate(input.asOfIso, "asOfIso");
    const expired = [];
    for (const credit of credits.values()) {
      if (credit.status === "issued" && daysBetween(credit.expiresOn, input.asOfIso) > 0) {
        credit.status = "expired";
        expired.push(credit.creditId);
      }
    }
    return events.record(input.eventId, {
      status: "expiry_sweep_run",
      eventId: input.eventId,
      asOfIso: input.asOfIso,
      expired,
    });
  }

  function capacityReport(query) {
    if (query === null || typeof query !== "object" || Array.isArray(query)) {
      throw new TypeError("query must be an object");
    }
    parseIsoDate(query.onDate, "onDate");
    const weekKey = isoWeekKey(query.onDate);
    const counts = countsForWeek(weekKey);
    const waitlisted = [...credits.values()].filter((c) => c.status === "waitlisted").length;
    const openWork = [...credits.values()].filter(
      (c) => c.status === "queued" || c.status === "assigned",
    );
    const minutesPerKind = q.humanCapacity.minutesPerKind;
    const missingKinds = [...new Set(openWork.map((c) => c.kind))].filter(
      (kind) => minutesPerKind[kind] === null || minutesPerKind[kind] === undefined,
    );
    const openMinutes =
      missingKinds.length === 0
        ? openWork.reduce((sum, c) => sum + minutesPerKind[c.kind], 0)
        : null;
    const rate = q.humanCapacity.costPerHourCents;
    return {
      profileId: config.profileId,
      weekKey,
      caps: {
        fulfillmentPerWeek: q.fulfillmentPerWeek,
        premiumPerWeek: q.premiumPerWeek,
        freeRedemptionPerWeek: q.freeRedemptionPerWeek,
      },
      used: {
        total: counts.total,
        premium: counts.premium,
        freeCap: counts.freeCap,
        byKind: counts.byKind,
        bySource: counts.bySource,
      },
      remaining: {
        total: q.fulfillmentPerWeek - counts.total,
        premium: q.premiumPerWeek - counts.premium,
        freeCap: q.freeRedemptionPerWeek - counts.freeCap,
      },
      waitlisted,
      openWork: openWork.length,
      humanCapacity: {
        // null = unknown seam, never an invented figure.
        openMinutes,
        missingMinutesForKinds: missingKinds,
        openCostCents:
          openMinutes !== null && rate !== null && rate !== undefined
            ? Math.round((openMinutes / 60) * rate)
            : null,
        staffCount: q.humanCapacity.staffCount ?? null,
      },
    };
  }

  function snapshotCredit(creditId) {
    requireId(creditId, "creditId");
    const credit = credits.get(creditId);
    return credit ? copy(credit) : null;
  }

  return {
    issueCredit,
    submitCredit,
    promoteWaitlist,
    withdrawSubmission,
    assignWork,
    completeWork,
    expireCredits,
    capacityReport,
    snapshotCredit,
  };
}
