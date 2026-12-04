// Support failure paths — routed to links and logs, never to a promised
// conversation (zero-contact). Every case is logged; complaints always
// land in the complaint log; refund requests route to credit review with
// cash explicitly not an outcome this module can produce. Amounts and
// decisions belong to the money spine downstream: decision stays null and
// no amount is invented here (a caller-supplied amount is echoed verbatim
// as an input fact, never computed).
//
// Case lifecycle: open -> routed (at open, by category) -> resolved.
// A resolved case cannot reopen; a new problem is a new case. Duplicate
// caseIds cannot rewrite category/member. No SLA is promised while
// config.support.slaDays is null.

import { assertValidSupportCapacityConfig, SUPPORT_CAPACITY_CONFIG } from "./config.mjs";
import {
  copy,
  createEventRegistry,
  daysBetween,
  parseIsoDate,
  requireEnum,
  requireId,
} from "./validation.mjs";

// Category -> route. Link/log routes only; contactAllowed is false on all.
const ROUTES = {
  access: { route: "self_serve_access_link", copyKey: "support_access" },
  billing: { route: "billing_portal_link", copyKey: "support_billing" },
  complaint: { route: "complaint_log", copyKey: "support_complaint_logged" },
  refund_request: { route: "refund_as_credit_review", copyKey: "support_refund_credit" },
  other: { route: "support_log", copyKey: "support_logged" },
};

export function createSupportDesk(config = SUPPORT_CAPACITY_CONFIG) {
  assertValidSupportCapacityConfig(config);
  const events = createEventRegistry(config.profileId);
  const cases = new Map(); // caseId -> case

  function openCase(input) {
    const replay = events.check(input);
    if (replay) return { ...replay, status: "duplicate_event" };
    const caseId = requireId(input.caseId, "caseId");
    const memberId = requireId(input.memberId, "memberId");
    const category = requireEnum(input.category, config.support.categories, "category");
    parseIsoDate(input.openedOn, "openedOn");
    const detailRef = input.detailRef === undefined ? null : requireId(input.detailRef, "detailRef");
    let amountCents = null;
    if (input.amountCents !== undefined && input.amountCents !== null) {
      if (!Number.isSafeInteger(input.amountCents) || input.amountCents < 0) {
        throw new TypeError("amountCents must be a non-negative safe integer or null");
      }
      amountCents = input.amountCents;
    }
    if (cases.has(caseId)) {
      return events.record(input.eventId, {
        status: "duplicate_case_id_ignored",
        eventId: input.eventId,
        caseId,
      });
    }
    const routing = ROUTES[category] ?? ROUTES.other;
    const supportCase = {
      caseId,
      memberId,
      category,
      openedOn: input.openedOn,
      detailRef,
      status: "routed",
      route: routing.route,
      resolvedOn: null,
      resolutionRef: null,
    };
    cases.set(caseId, supportCase);
    const receipt = {
      status: "case_routed",
      eventId: input.eventId,
      case: copy(supportCase),
      ctaKind: "link_only",
      contactAllowed: false,
      copyKey: routing.copyKey,
      copyStatus: "owed",
      slaDays: config.support.slaDays ?? null,
    };
    if (category === "complaint") {
      receipt.complaintLogged = true;
    }
    if (category === "refund_request") {
      // Credit, never cash; decision + amount are downstream facts.
      receipt.refund = {
        route: "refund_as_credit_review",
        cashRefundAllowed: false,
        decision: null,
        amountCents,
      };
    }
    return events.record(input.eventId, receipt);
  }

  function resolveCase(input) {
    const replay = events.check(input);
    if (replay) return { ...replay, status: "duplicate_event" };
    const caseId = requireId(input.caseId, "caseId");
    parseIsoDate(input.resolvedOn, "resolvedOn");
    const resolutionRef =
      input.resolutionRef === undefined ? null : requireId(input.resolutionRef, "resolutionRef");
    const supportCase = cases.get(caseId);
    if (!supportCase) throw new TypeError(`unknown caseId: ${caseId}`);
    if (daysBetween(supportCase.openedOn, input.resolvedOn) < 0) {
      throw new TypeError("resolvedOn cannot be before openedOn");
    }
    if (supportCase.status === "resolved") {
      return events.record(input.eventId, {
        status: "already_resolved",
        eventId: input.eventId,
        caseId,
        resolvedOn: supportCase.resolvedOn,
      });
    }
    supportCase.status = "resolved";
    supportCase.resolvedOn = input.resolvedOn;
    supportCase.resolutionRef = resolutionRef;
    return events.record(input.eventId, {
      status: "case_resolved",
      eventId: input.eventId,
      case: copy(supportCase),
    });
  }

  // Counts and aging from the log itself. Cases opened after asOf do not
  // exist in the report. No rate is computed from a handful of cases.
  function supportReport(asOfIso) {
    parseIsoDate(asOfIso, "asOfIso");
    const byCategory = {};
    for (const category of config.support.categories) {
      byCategory[category] = { total: 0, open: 0, resolved: 0 };
    }
    let complaintLog = 0;
    let oldestOpenAgeDays = null;
    for (const c of cases.values()) {
      if (daysBetween(c.openedOn, asOfIso) < 0) continue;
      const bucket = byCategory[c.category] ?? (byCategory[c.category] = { total: 0, open: 0, resolved: 0 });
      bucket.total += 1;
      if (c.category === "complaint") complaintLog += 1;
      // A case resolved after asOf was still open at asOf.
      const resolvedByAsOf =
        c.status === "resolved" && daysBetween(c.resolvedOn, asOfIso) >= 0;
      if (resolvedByAsOf) {
        bucket.resolved += 1;
      } else {
        bucket.open += 1;
        const age = daysBetween(c.openedOn, asOfIso);
        if (oldestOpenAgeDays === null || age > oldestOpenAgeDays) oldestOpenAgeDays = age;
      }
    }
    return {
      profileId: config.profileId,
      asOfIso,
      byCategory,
      complaintLog,
      oldestOpenAgeDays,
      slaDays: config.support.slaDays ?? null,
    };
  }

  function snapshotCase(caseId) {
    requireId(caseId, "caseId");
    const c = cases.get(caseId);
    return c ? copy(c) : null;
  }

  return { openCase, resolveCase, supportReport, snapshotCase };
}
