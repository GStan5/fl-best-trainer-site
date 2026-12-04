// Community system seams — pure-logic simulation.
//
// One shared community across tiers (free included; a lapsed paid
// member lands on free). Member-to-member only: no staff 1-to-1 reply
// is promised or routed. Posts stay inside the community; public
// reposting requires the author's explicit, revocable consent.
// Moderation is a role queue (moderator != author); medical-advice
// reports route to a safety seam and generate no advice.
//
// Launch honesty: while launch scope, rules copy, prompt content, or
// moderator labor are null seams, readiness reports the community
// claim as not allowed — an empty or unmoderated community must not be
// sold as a promise. Nothing here posts anywhere real.

import { assertValidMembershipCommunityConfig } from "./config.mjs";
import {
  isPlainObject, isNonEmptyString, snapshotPlain,
  fingerprint, isValidDateString, unknownKeys,
} from "./validation.mjs";

function requireEvent(input, allowedKeys) {
  const snapped = snapshotPlain(input);
  if (snapped === null || !isPlainObject(snapped)) {
    throw new TypeError("event must be a plain object");
  }
  const unknown = unknownKeys(snapped, allowedKeys, "event");
  if (unknown.length > 0) throw new TypeError(unknown.join("; "));
  if (!isNonEmptyString(snapped.eventId)) throw new TypeError("eventId must be a non-empty string");
  if (!isValidDateString(snapped.date)) throw new TypeError("date must be a real YYYY-MM-DD date");
  return snapped;
}

const NO_ENTITLEMENT = {
  communityRead: false, communityPost: false, tasteSession: false,
  program: false, letter: false, formLibrary: false,
  numbers: false, retest: false, analytics: false, tenure: false,
};

export function createCommunity(rawConfig) {
  const config = assertValidMembershipCommunityConfig(rawConfig);
  const members = new Map(); // memberId -> {memberId, tier, joinedDate}
  const posts = new Map(); // postId -> post record
  const consents = new Map(); // JSON [postId, memberId] tuple -> boolean
  const seenEvents = new Map();

  function replay(event) {
    const prior = seenEvents.get(event.eventId);
    if (!prior) return null;
    if (prior.fingerprint === fingerprint(event)) {
      return { ...structuredClone(prior.receipt), duplicate: true };
    }
    return {
      eventId: event.eventId, status: "conflict", duplicate: false,
      reason: "event-id-reused-with-different-payload",
    };
  }
  function record(event, receipt) {
    seenEvents.set(event.eventId, {
      fingerprint: fingerprint(event),
      receipt: structuredClone(receipt),
    });
    return structuredClone(receipt);
  }
  function profileGate(event) {
    if (event.profileId !== undefined && event.profileId !== config.profileId) {
      return {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "cross-profile",
      };
    }
    return null;
  }

  /**
   * Entitlement from a tier receipt. Strict booleans only: a
   * non-boolean membershipActive grants no paid access. A lapsed paid
   * member lands on the free tier (community + taste), never on
   * nothing and never on paid access.
   */
  function entitlement(input) {
    const snapped = snapshotPlain(input);
    if (snapped === null || !isPlainObject(snapped)) {
      throw new TypeError("entitlement input must be a plain object");
    }
    const unknown = unknownKeys(snapped,
      ["tier", "membershipActive", "lapsed"], "entitlement");
    if (unknown.length > 0) throw new TypeError(unknown.join("; "));
    const tier = snapped.tier;
    if (typeof tier !== "string" || !Object.hasOwn(config.tiers, tier)) {
      return {
        tier: null, effectiveTier: null, status: "unknown-tier",
        entitlements: { ...NO_ENTITLEMENT },
      };
    }
    if (tier === "free") {
      return {
        tier, effectiveTier: "free", status: "free",
        entitlements: { ...config.tiers.free },
      };
    }
    // A malformed lapse flag fails safe like every other boolean here:
    // present-but-non-boolean grants no paid access.
    if (snapped.lapsed !== undefined && typeof snapped.lapsed !== "boolean") {
      return {
        tier, effectiveTier: "free", status: "lapsed-flag-malformed",
        entitlements: { ...config.tiers.free },
      };
    }
    if (snapped.lapsed === true || snapped.membershipActive !== true) {
      return {
        tier, effectiveTier: "free",
        status: snapped.lapsed === true ? "lapsed-to-free" : "membership-not-confirmed",
        entitlements: { ...config.tiers.free },
      };
    }
    return {
      tier, effectiveTier: tier, status: "active",
      entitlements: { ...config.tiers[tier] },
    };
  }

  function join(input) {
    const event = requireEvent(input,
      ["eventId", "profileId", "memberId", "tier", "membershipActive", "lapsed", "date"]);
    const dup = replay(event);
    if (dup) return dup;
    const cross = profileGate(event);
    if (cross) return record(event, cross);
    if (!isNonEmptyString(event.memberId)) throw new TypeError("memberId must be a non-empty string");
    const ent = entitlement({
      tier: event.tier,
      membershipActive: event.membershipActive,
      lapsed: event.lapsed,
    });
    if (ent.effectiveTier === null || ent.entitlements.communityRead !== true) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "no-community-entitlement", memberId: event.memberId,
      });
    }
    const existing = members.get(event.memberId);
    if (existing) {
      existing.effectiveTier = ent.effectiveTier;
      return record(event, {
        eventId: event.eventId, status: "already-joined", duplicate: false,
        memberId: event.memberId, effectiveTier: ent.effectiveTier,
      });
    }
    members.set(event.memberId, {
      memberId: event.memberId,
      effectiveTier: ent.effectiveTier,
      joinedDate: event.date,
    });
    return record(event, {
      eventId: event.eventId, status: "joined", duplicate: false,
      memberId: event.memberId, effectiveTier: ent.effectiveTier,
      entitlements: ent.entitlements,
    });
  }

  function post(input) {
    const event = requireEvent(input,
      ["eventId", "profileId", "postId", "memberId", "body", "date"]);
    const dup = replay(event);
    if (dup) return dup;
    const cross = profileGate(event);
    if (cross) return record(event, cross);
    if (!isNonEmptyString(event.postId)) throw new TypeError("postId must be a non-empty string");
    if (!isNonEmptyString(event.memberId)) throw new TypeError("memberId must be a non-empty string");
    if (!isNonEmptyString(event.body)) throw new TypeError("body must be a non-empty string");
    const member = members.get(event.memberId);
    if (!member) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "not-a-member", postId: event.postId,
      });
    }
    if (config.tiers[member.effectiveTier].communityPost !== true) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "no-post-entitlement", postId: event.postId,
      });
    }
    if (event.date < member.joinedDate) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "post-before-join", postId: event.postId,
      });
    }
    if (posts.has(event.postId)) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "post-id-already-exists", postId: event.postId,
      });
    }
    posts.set(event.postId, {
      postId: event.postId,
      authorId: event.memberId,
      body: event.body,
      date: event.date,
      status: "visible",
      reports: [],
      moderation: null,
    });
    return record(event, {
      eventId: event.eventId, status: "posted", duplicate: false,
      postId: event.postId, visibility: "community-only",
      publicRepostAllowed: false,
    });
  }

  function report(input) {
    const event = requireEvent(input,
      ["eventId", "profileId", "postId", "memberId", "reason", "date"]);
    const dup = replay(event);
    if (dup) return dup;
    const cross = profileGate(event);
    if (cross) return record(event, cross);
    if (!config.community.reportReasons.includes(event.reason)) {
      throw new TypeError("reason must be a configured report reason");
    }
    const target = posts.get(event.postId);
    if (!target) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "unknown-post", postId: event.postId,
      });
    }
    const reporter = members.get(event.memberId);
    if (!reporter) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "not-a-member", postId: event.postId,
      });
    }
    if (event.date < target.date) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "report-before-post", postId: event.postId,
      });
    }
    if (event.date < reporter.joinedDate) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "report-before-join", postId: event.postId,
      });
    }
    target.reports.push({ memberId: event.memberId, reason: event.reason, date: event.date });
    if (target.status === "visible") target.status = "reported";
    return record(event, {
      eventId: event.eventId, status: "reported", duplicate: false,
      postId: event.postId, reason: event.reason,
      reportCount: target.reports.length,
      // A medical-advice report routes to the safety seam; the system
      // generates no medical advice and promises no staff reply.
      safetySeam: event.reason === "medical_advice" ? "medical-safety-review" : null,
      promisedReply: false,
    });
  }

  function moderate(input) {
    const event = requireEvent(input,
      ["eventId", "profileId", "postId", "moderatorId", "action", "date"]);
    const dup = replay(event);
    if (dup) return dup;
    const cross = profileGate(event);
    if (cross) return record(event, cross);
    if (!config.community.moderationActions.includes(event.action)) {
      throw new TypeError("action must be a configured moderation action");
    }
    if (!isNonEmptyString(event.moderatorId)) {
      throw new TypeError("moderatorId must be a non-empty string");
    }
    const target = posts.get(event.postId);
    if (!target) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "unknown-post", postId: event.postId,
      });
    }
    if (event.moderatorId !== config.community.moderatorRoleId) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "not-the-moderator-role", postId: event.postId,
      });
    }
    if (event.moderatorId === target.authorId) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "moderator-must-not-be-author", postId: event.postId,
      });
    }
    if (event.date < target.date) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "moderate-before-post", postId: event.postId,
      });
    }
    if (target.status === "removed") {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "post-already-removed", postId: event.postId,
      });
    }
    const statusByAction = { keep: "visible", hide: "hidden", remove: "removed" };
    target.status = statusByAction[event.action];
    target.moderation = {
      moderatorId: event.moderatorId, action: event.action, date: event.date,
    };
    return record(event, {
      eventId: event.eventId, status: "moderated", duplicate: false,
      postId: event.postId, action: event.action, postStatus: target.status,
      moderationSlaDays: config.community.moderationSlaDays,
    });
  }

  function setRepostConsent(input) {
    const event = requireEvent(input,
      ["eventId", "profileId", "postId", "memberId", "consent", "date"]);
    const dup = replay(event);
    if (dup) return dup;
    const cross = profileGate(event);
    if (cross) return record(event, cross);
    const target = posts.get(event.postId);
    if (!target) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "unknown-post", postId: event.postId,
      });
    }
    if (event.memberId !== target.authorId) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "only-author-can-consent", postId: event.postId,
      });
    }
    if (event.date < target.date) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "consent-before-post", postId: event.postId,
      });
    }
    // Strict boolean: anything else changes nothing.
    if (event.consent !== true && event.consent !== false) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "consent-must-be-boolean", postId: event.postId,
      });
    }
    consents.set(JSON.stringify([event.postId, event.memberId]), event.consent);
    return record(event, {
      eventId: event.eventId,
      status: event.consent ? "consent-granted" : "consent-revoked",
      duplicate: false, postId: event.postId,
    });
  }

  function publicRepostCheck(postId) {
    const target = posts.get(postId);
    if (!target) return { postId, allowed: false, reason: "unknown-post" };
    if (target.status !== "visible") {
      return { postId, allowed: false, reason: `post-${target.status}` };
    }
    const consent = consents.get(JSON.stringify([postId, target.authorId]));
    if (consent !== true) {
      return { postId, allowed: false, reason: "author-consent-required" };
    }
    return { postId, allowed: true, reason: "author-consent-on-record" };
  }

  /** Zero 1-to-1: a request for a staff reply routes to links/logs. */
  function requestStaffReply(input) {
    const event = requireEvent(input, ["eventId", "profileId", "memberId", "date"]);
    const dup = replay(event);
    if (dup) return dup;
    const cross = profileGate(event);
    if (cross) return record(event, cross);
    return record(event, {
      eventId: event.eventId, status: "routed", duplicate: false,
      route: "self-serve-links-and-community",
      promisedReply: false, promisedCall: false,
    });
  }

  function readiness() {
    const blockers = [];
    if (config.community.launchScope === null) blockers.push("launch-scope-open");
    if (config.community.launchScope === "demoted_no_claim") {
      blockers.push("launch-scope-demoted");
    }
    if (config.community.rulesCopyId === null) blockers.push("rules-seam-null");
    if (config.community.promptContentIds === null) blockers.push("prompt-content-seam-null");
    if (config.production.labor.moderatorMinutesPerCycle === null
      || config.production.labor.moderatorCostPerHourCents === null) {
      blockers.push("moderator-labor-unknown");
    }
    if (config.production.labor.platformCostPerCycleCents === null) {
      blockers.push("platform-cost-unknown");
    }
    const visiblePosts = [...posts.values()].filter((p) => p.status === "visible").length;
    const openReports = [...posts.values()]
      .filter((p) => p.status === "reported").length;
    return {
      status: blockers.length === 0 ? "ready" : "blocked",
      // Empty/unmoderated community is worse than no promise: the claim
      // stays off until scope, rules, prompts, and labor are real.
      claimAllowed: blockers.length === 0,
      blockers,
      memberCount: members.size,
      visiblePosts,
      openReports,
      moderationSlaDays: config.community.moderationSlaDays,
      oneToOnePromise: false,
    };
  }

  return {
    config,
    entitlement, join, post, report, moderate,
    setRepostConsent, publicRepostCheck, requestStaffReply, readiness,
    getPost: (postId) => {
      const target = posts.get(postId);
      return target ? structuredClone(target) : null;
    },
  };
}
