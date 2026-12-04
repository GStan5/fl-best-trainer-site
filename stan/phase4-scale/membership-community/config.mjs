// Membership production + community — profile config.
//
// Preview-only pure logic. No database, network, payment, email, or site
// imports; nothing in the live site imports this. Every tunable lives
// here (profile data) — the logic modules hardcode no cadence, price,
// role, or capacity value.
//
// Decided shape encoded (profile values; re-decide only by changing
// config):
// - Per-cycle delivery (DECIDED 2026-11-30): the program always current,
//   the weekly letter, the numbers with retest every 3 cycles, the
//   community, and one focus per cycle tested at the start and retested
//   at the end.
// - Tiers: free (community + one taste session per cycle), core, top,
//   founding (top access at the founding price). One shared community
//   across tiers; a lapsed paid member lands on free.
// - Zero 1-to-1: no promised reply, call, or message from staff.
//   Community is member-to-member; support routes to links/logs.
// - Community posts stay inside the community; public reposting needs
//   the author's explicit consent.
// - Roles, not a person: writer, moderator, checker, publisher are
//   role ids. Checker is never the author of the item checked.
//
// OPEN / OWED, therefore null seams rather than invented values:
// all content ids (program version, letter copy, form library, focus
// content/tests, community rules/prompts), writer and moderator labor
// minutes and rates, community platform cost, member count, community
// launch scope, moderation SLA, and the focus repeat policy once the
// named rotation is exhausted. Development phase: content later is a
// seam, never a blocker for building the system, and never invented.

import {
  isPlainObject,
  isNonEmptyString,
  isPosInt,
  snapshotPlain,
  deepFreeze,
  unknownKeys,
  uniqueStringList,
} from "./validation.mjs";

export const MEMBERSHIP_COMMUNITY_CONFIG = {
  profileId: "profile-1",
  cycle: {
    weeksPerCycle: 4,
    lettersPerWeek: 1,
    retestEveryCycles: 3,
    // Named focuses in rotation order. Content and test ids are later
    // seams (null): the system schedules the slot, it invents nothing.
    focusRotation: [
      { id: "balance", contentId: null, testId: null },
      { id: "grip", contentId: null, testId: null },
      { id: "walking", contentId: null, testId: null },
      { id: "shoulders", contentId: null, testId: null },
    ],
    // OPEN: repeat the rotation, author new focuses, or something else
    // once the named list is exhausted. null = undecided; the planner
    // reports the seam instead of guessing.
    focusRepeatPolicy: null,
  },
  delivery: {
    pieces: ["program", "letter", "numbers", "community", "focus", "form_library"],
    // Content seams. null = not made yet (development phase).
    contentSeams: {
      programVersionId: null,
      letterCopyId: null,
      formLibraryId: null,
      numbersReportId: null,
    },
  },
  tiers: {
    // Entitlement truth table. Founding carries top access.
    free: {
      communityRead: true, communityPost: true, tasteSession: true,
      program: false, letter: false, formLibrary: false,
      numbers: false, retest: false, analytics: false, tenure: false,
    },
    core: {
      communityRead: true, communityPost: true, tasteSession: false,
      program: true, letter: true, formLibrary: true,
      numbers: true, retest: true, analytics: false, tenure: false,
    },
    top: {
      communityRead: true, communityPost: true, tasteSession: false,
      program: true, letter: true, formLibrary: true,
      numbers: true, retest: true, analytics: true, tenure: true,
    },
    founding: {
      communityRead: true, communityPost: true, tasteSession: false,
      program: true, letter: true, formLibrary: true,
      numbers: true, retest: true, analytics: true, tenure: true,
    },
  },
  production: {
    roles: ["writer", "moderator", "checker", "publisher"],
    // Labor seams. All null = unknown, reported as null — never an
    // invented minutes or money figure. The cost gate cannot pass
    // until these are named.
    labor: {
      writerMinutesPerLetter: null,
      writerCostPerHourCents: null,
      moderatorMinutesPerCycle: null,
      moderatorCostPerHourCents: null,
      platformCostPerCycleCents: null,
      memberCount: null,
    },
    // Effective revenue the delivery must fit inside, per cycle, in
    // cents. The binding case is the founding earner.
    effectiveRevenueCents: {
      core: 9700,
      topEarner: 14700,
      foundingEarner: 6900,
    },
  },
  community: {
    // OPEN: launch scope is proposed, not decided. null = undecided;
    // "light_async" = light async community claim on;
    // "demoted_no_claim" = scope decided against the claim, claim off.
    launchScope: null,
    // Moderation is a role, not any member: only this role id (which
    // must be a configured production role) may moderate.
    moderatorRoleId: "moderator",
    rulesCopyId: null,
    promptContentIds: null,
    // OPEN: no moderation SLA is decided. null = no promise made.
    moderationSlaDays: null,
    publicRepostConsentRequired: true,
    oneToOnePromise: false,
    reportReasons: ["spam", "harassment", "medical_advice", "privacy", "other"],
    moderationActions: ["keep", "hide", "remove"],
  },
};

const TOP_KEYS = ["profileId", "cycle", "delivery", "tiers", "production", "community"];
const ENTITLEMENT_KEYS = [
  "communityRead", "communityPost", "tasteSession", "program", "letter",
  "formLibrary", "numbers", "retest", "analytics", "tenure",
];
const LABOR_KEYS = [
  "writerMinutesPerLetter", "writerCostPerHourCents",
  "moderatorMinutesPerCycle", "moderatorCostPerHourCents",
  "platformCostPerCycleCents", "memberCount",
];

function nullOrPositive(v) {
  return v === null || (typeof v === "number" && Number.isFinite(v) && v > 0);
}
function nullOrPositiveInt(v) {
  // Zero is not unknown and not honest: named-but-zero labor would
  // fake-pass the cost gate, so rates must be null or positive.
  return v === null || isPosInt(v);
}
function nullOrId(v) {
  return v === null || isNonEmptyString(v);
}

export function validateMembershipCommunityConfig(config) {
  const errors = [];
  if (!isPlainObject(config)) return ["config must be an object"];
  errors.push(...unknownKeys(config, TOP_KEYS, "config"));
  if (!isNonEmptyString(config.profileId)) {
    errors.push("profileId must be a non-empty string");
  }

  const cycle = config.cycle;
  if (!isPlainObject(cycle)) {
    errors.push("cycle must be an object");
  } else {
    errors.push(...unknownKeys(cycle,
      ["weeksPerCycle", "lettersPerWeek", "retestEveryCycles", "focusRotation", "focusRepeatPolicy"],
      "cycle"));
    for (const f of ["weeksPerCycle", "lettersPerWeek", "retestEveryCycles"]) {
      if (!isPosInt(cycle[f])) errors.push(`cycle.${f} must be a positive safe integer`);
    }
    if (!Array.isArray(cycle.focusRotation) || cycle.focusRotation.length === 0) {
      errors.push("cycle.focusRotation must be a non-empty list");
    } else {
      const ids = [];
      for (const [i, focus] of cycle.focusRotation.entries()) {
        if (!isPlainObject(focus)) {
          errors.push(`cycle.focusRotation[${i}] must be an object`);
          continue;
        }
        errors.push(...unknownKeys(focus, ["id", "contentId", "testId"], `cycle.focusRotation[${i}]`));
        if (!isNonEmptyString(focus.id)) errors.push(`cycle.focusRotation[${i}].id must be a non-empty string`);
        else ids.push(focus.id);
        if (!nullOrId(focus.contentId)) errors.push(`cycle.focusRotation[${i}].contentId must be null (seam) or an id`);
        if (!nullOrId(focus.testId)) errors.push(`cycle.focusRotation[${i}].testId must be null (seam) or an id`);
      }
      if (new Set(ids).size !== ids.length) errors.push("cycle.focusRotation ids must be unique");
    }
    if (cycle.focusRepeatPolicy !== null && cycle.focusRepeatPolicy !== "repeat_rotation") {
      errors.push("cycle.focusRepeatPolicy must be null (open) or repeat_rotation");
    }
  }

  const delivery = config.delivery;
  if (!isPlainObject(delivery)) {
    errors.push("delivery must be an object");
  } else {
    errors.push(...unknownKeys(delivery, ["pieces", "contentSeams"], "delivery"));
    if (!uniqueStringList(delivery.pieces)) {
      errors.push("delivery.pieces must be a non-empty list of unique strings");
    }
    if (!isPlainObject(delivery.contentSeams)) {
      errors.push("delivery.contentSeams must be an object");
    } else {
      errors.push(...unknownKeys(delivery.contentSeams,
        ["programVersionId", "letterCopyId", "formLibraryId", "numbersReportId"],
        "delivery.contentSeams"));
      for (const [k, v] of Object.entries(delivery.contentSeams)) {
        if (!nullOrId(v)) errors.push(`delivery.contentSeams.${k} must be null (seam) or an id`);
      }
    }
  }

  const tiers = config.tiers;
  if (!isPlainObject(tiers)) {
    errors.push("tiers must be an object");
  } else {
    errors.push(...unknownKeys(tiers, ["free", "core", "top", "founding"], "tiers"));
    for (const tier of ["free", "core", "top", "founding"]) {
      const t = tiers[tier];
      if (!isPlainObject(t)) {
        errors.push(`tiers.${tier} must be an object`);
        continue;
      }
      errors.push(...unknownKeys(t, ENTITLEMENT_KEYS, `tiers.${tier}`));
      for (const k of ENTITLEMENT_KEYS) {
        if (typeof t[k] !== "boolean") errors.push(`tiers.${tier}.${k} must be a boolean`);
      }
    }
    // Founding is top access at a different price; a config that quietly
    // splits them is a pricing decision smuggled into data.
    if (isPlainObject(tiers.top) && isPlainObject(tiers.founding)) {
      for (const k of ENTITLEMENT_KEYS) {
        if (tiers.top[k] !== tiers.founding[k]) {
          errors.push(`tiers.founding.${k} must match tiers.top.${k} (founding is top access)`);
        }
      }
    }
  }

  const production = config.production;
  if (!isPlainObject(production)) {
    errors.push("production must be an object");
  } else {
    errors.push(...unknownKeys(production, ["roles", "labor", "effectiveRevenueCents"], "production"));
    if (!uniqueStringList(production.roles)) {
      errors.push("production.roles must be a non-empty list of unique strings");
    }
    if (!isPlainObject(production.labor)) {
      errors.push("production.labor must be an object");
    } else {
      errors.push(...unknownKeys(production.labor, LABOR_KEYS, "production.labor"));
      for (const f of ["writerMinutesPerLetter", "moderatorMinutesPerCycle"]) {
        if (!nullOrPositive(production.labor[f])) {
          errors.push(`production.labor.${f} must be null (unknown) or a positive number`);
        }
      }
      for (const f of ["writerCostPerHourCents", "moderatorCostPerHourCents",
        "platformCostPerCycleCents", "memberCount"]) {
        if (!nullOrPositiveInt(production.labor[f])) {
          errors.push(`production.labor.${f} must be null (unknown) or a positive safe integer`);
        }
      }
    }
    if (!isPlainObject(production.effectiveRevenueCents)) {
      errors.push("production.effectiveRevenueCents must be an object");
    } else {
      errors.push(...unknownKeys(production.effectiveRevenueCents,
        ["core", "topEarner", "foundingEarner"], "production.effectiveRevenueCents"));
      for (const f of ["core", "topEarner", "foundingEarner"]) {
        if (!isPosInt(production.effectiveRevenueCents[f])) {
          errors.push(`production.effectiveRevenueCents.${f} must be a positive safe integer`);
        }
      }
    }
  }

  const community = config.community;
  if (!isPlainObject(community)) {
    errors.push("community must be an object");
  } else {
    errors.push(...unknownKeys(community,
      ["launchScope", "moderatorRoleId", "rulesCopyId", "promptContentIds", "moderationSlaDays",
        "publicRepostConsentRequired", "oneToOnePromise", "reportReasons", "moderationActions"],
      "community"));
    if (community.launchScope !== null
      && community.launchScope !== "light_async"
      && community.launchScope !== "demoted_no_claim") {
      errors.push("community.launchScope must be null (open), light_async, or demoted_no_claim");
    }
    if (!isNonEmptyString(community.moderatorRoleId)) {
      errors.push("community.moderatorRoleId must be a non-empty string");
    } else if (isPlainObject(config.production)
      && Array.isArray(config.production.roles)
      && !config.production.roles.includes(community.moderatorRoleId)) {
      errors.push("community.moderatorRoleId must be a configured production role");
    }
    if (!nullOrId(community.rulesCopyId)) {
      errors.push("community.rulesCopyId must be null (seam) or an id");
    }
    if (community.promptContentIds !== null && !uniqueStringList(community.promptContentIds)) {
      errors.push("community.promptContentIds must be null (seam) or a non-empty list of unique ids");
    }
    if (community.moderationSlaDays !== null && !isPosInt(community.moderationSlaDays)) {
      errors.push("community.moderationSlaDays must be null (open) or a positive safe integer");
    }
    if (community.publicRepostConsentRequired !== true) {
      errors.push("community.publicRepostConsentRequired must be true (decided consent rule)");
    }
    if (community.oneToOnePromise !== false) {
      errors.push("community.oneToOnePromise must be false (zero 1-to-1 is decided)");
    }
    if (!uniqueStringList(community.reportReasons)) {
      errors.push("community.reportReasons must be a non-empty list of unique strings");
    }
    if (!uniqueStringList(community.moderationActions)
      || community.moderationActions.some((a) => !["keep", "hide", "remove"].includes(a))) {
      errors.push("community.moderationActions must be a unique subset of keep/hide/remove");
    }
  }
  return errors;
}

/** Validate, snapshot, and freeze config so callers cannot mutate it. */
export function assertValidMembershipCommunityConfig(config) {
  const snapped = snapshotPlain(config);
  if (snapped === null) {
    throw new TypeError("invalid membership/community config: config must be plain data");
  }
  const errors = validateMembershipCommunityConfig(snapped);
  if (errors.length > 0) {
    throw new TypeError(`invalid membership/community config: ${errors.join("; ")}`);
  }
  return deepFreeze(snapped);
}
