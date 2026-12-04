// Membership production pipeline — pure-logic simulation.
//
// Plans one 4-week cycle of decided delivery (program, weekly letter,
// numbers/retest, community, one focus, form library) and moves each
// production item draft -> submitted -> checked -> scheduled ->
// published-in-preview. Nothing here sends, publishes live, or touches
// a database: a publish receipt is a preview record with sent:false and
// live:false, and content ids are seams until real content exists.
//
// Honesty rules enforced:
// - An item whose content seam is null cannot be submitted or
//   published; the blocker is named, never papered over.
// - Checker is never the author (checker != builder), approval must be
//   strict boolean true, and dates never backdate: publish date is the
//   event date, lateness is reported, not rewritten.
// - Labor cost is null (unknown) until every labor seam is named; the
//   cost gate reports pass:null, never a fake zero or a fake pass.
// - Every mutating call is idempotent by eventId; a mutated replay is
//   a no-op conflict. A thrown call consumes nothing.

import { assertValidMembershipCommunityConfig } from "./config.mjs";
import {
  isPlainObject, isNonEmptyString, isPosInt, snapshotPlain,
  fingerprint, isValidDateString, addDays, daysBetween, unknownKeys,
} from "./validation.mjs";

const ITEM_KINDS = ["program", "letter", "numbers", "community", "focus", "form_library"];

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

export function createMembershipProduction(rawConfig) {
  const config = assertValidMembershipCommunityConfig(rawConfig);
  const cycles = new Map(); // cycleId -> cycle record
  const items = new Map(); // itemId -> item record
  const seenEvents = new Map(); // eventId -> {fingerprint, receipt}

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

  function focusForCycle(cycleIndex) {
    const rotation = config.cycle.focusRotation;
    if (cycleIndex <= rotation.length) {
      return { focus: rotation[cycleIndex - 1], seam: null };
    }
    if (config.cycle.focusRepeatPolicy === "repeat_rotation") {
      return { focus: rotation[(cycleIndex - 1) % rotation.length], seam: null };
    }
    return { focus: null, seam: "focus-repeat-policy-open" };
  }

  function planCycle(input) {
    const event = requireEvent(input,
      ["eventId", "profileId", "cycleId", "cycleIndex", "startDate", "date"]);
    const dup = replay(event);
    if (dup) return dup;
    const cross = profileGate(event);
    if (cross) return record(event, cross);
    if (!isNonEmptyString(event.cycleId)) throw new TypeError("cycleId must be a non-empty string");
    if (!isPosInt(event.cycleIndex)) throw new TypeError("cycleIndex must be a positive safe integer");
    if (!isValidDateString(event.startDate)) throw new TypeError("startDate must be a real YYYY-MM-DD date");
    if (cycles.has(event.cycleId)) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "cycle-already-planned", cycleId: event.cycleId,
      });
    }
    if ([...cycles.values()].some((c) => c.cycleIndex === event.cycleIndex)) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "cycle-index-already-planned", cycleId: event.cycleId,
      });
    }

    const weeks = config.cycle.weeksPerCycle;
    const endDate = addDays(event.startDate, weeks * 7 - 1);
    const { focus, seam: focusSeam } = focusForCycle(event.cycleIndex);
    const retestDue = event.cycleIndex % config.cycle.retestEveryCycles === 0;
    const seams = config.delivery.contentSeams;

    const planned = [];
    const add = (kind, suffix, dueDate, contentId, extra = {}) => {
      const item = {
        itemId: `${event.cycleId}:${kind}${suffix}`,
        cycleId: event.cycleId,
        kind,
        dueDate,
        contentId: contentId ?? null,
        status: contentId ? "planned" : "blocked-content-seam",
        authorRole: null, checkerRole: null,
        submittedDate: null, checkedDate: null,
        scheduledDate: null, publishedDate: null,
        ...extra,
      };
      items.set(item.itemId, item);
      planned.push(structuredClone(item));
      return item;
    };

    add("program", "", event.startDate, seams.programVersionId);
    const letterCount = weeks * config.cycle.lettersPerWeek;
    for (let i = 0; i < letterCount; i += 1) {
      const offset = Math.floor((i * 7) / config.cycle.lettersPerWeek);
      add("letter", `:${i + 1}`, addDays(event.startDate, offset), seams.letterCopyId,
        { letterIndex: i + 1 });
    }
    add("numbers", "", endDate, seams.numbersReportId, { retestDue });
    add("community", "", event.startDate,
      config.community.promptContentIds ? config.community.promptContentIds[0] : null);
    add("focus", "", event.startDate, focus ? focus.contentId : null, {
      focusId: focus ? focus.id : null,
      focusTestId: focus ? focus.testId : null,
      focusSeam,
      testWindow: { opens: event.startDate, closes: addDays(event.startDate, 6) },
      retestWindow: { opens: addDays(endDate, -6), closes: endDate },
    });
    add("form_library", "", event.startDate, seams.formLibraryId);

    const cycle = {
      cycleId: event.cycleId,
      cycleIndex: event.cycleIndex,
      profileId: config.profileId,
      startDate: event.startDate,
      plannedDate: event.date,
      endDate,
      focusId: focus ? focus.id : null,
      focusSeam,
      retestDue,
      itemIds: planned.map((i) => i.itemId),
    };
    cycles.set(event.cycleId, cycle);
    return record(event, {
      eventId: event.eventId, status: "planned", duplicate: false,
      cycle: structuredClone(cycle),
      items: planned,
      blockedItems: planned.filter((i) => i.status === "blocked-content-seam")
        .map((i) => i.itemId),
    });
  }

  function itemGate(event, allowedKeys) {
    const dup = replay(event);
    if (dup) return { receipt: dup };
    const cross = profileGate(event);
    if (cross) return { receipt: record(event, cross) };
    if (!isNonEmptyString(event.itemId)) throw new TypeError("itemId must be a non-empty string");
    const item = items.get(event.itemId);
    if (!item) {
      return {
        receipt: record(event, {
          eventId: event.eventId, status: "rejected", duplicate: false,
          reason: "unknown-item", itemId: event.itemId,
        }),
      };
    }
    return { item };
  }

  function submitItem(input) {
    const event = requireEvent(input,
      ["eventId", "profileId", "itemId", "authorRole", "contentId", "date"]);
    const { item, receipt } = itemGate(event);
    if (receipt) return receipt;
    if (!config.production.roles.includes(event.authorRole)) {
      throw new TypeError("authorRole must be a configured production role");
    }
    // Content arrives as an id from the content system later. A null or
    // missing id can never substitute for real content.
    const contentId = isNonEmptyString(event.contentId) ? event.contentId : item.contentId;
    if (!contentId) {
      return record(event, {
        eventId: event.eventId, status: "blocked", duplicate: false,
        reason: "content-seam-null", itemId: item.itemId,
      });
    }
    if (!["planned", "blocked-content-seam", "changes_requested"].includes(item.status)) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: `cannot-submit-from-${item.status}`, itemId: item.itemId,
      });
    }
    if (item.status === "changes_requested" && item.checkedDate
      && event.date < item.checkedDate) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "resubmit-before-check", itemId: item.itemId,
      });
    }
    const cycle = cycles.get(item.cycleId);
    if (cycle && event.date < cycle.plannedDate) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "submit-before-cycle-planned", itemId: item.itemId,
      });
    }
    // Late submission is allowed but reported late; never backdated.
    item.contentId = contentId;
    item.authorRole = event.authorRole;
    item.checkerRole = null;
    item.checkedDate = null;
    item.submittedDate = event.date;
    item.status = "submitted";
    return record(event, {
      eventId: event.eventId, status: "submitted", duplicate: false,
      itemId: item.itemId, contentId, authorRole: event.authorRole,
      late: event.date > item.dueDate,
    });
  }

  function checkItem(input) {
    const event = requireEvent(input,
      ["eventId", "profileId", "itemId", "checkerRole", "approved", "date"]);
    const { item, receipt } = itemGate(event);
    if (receipt) return receipt;
    if (!config.production.roles.includes(event.checkerRole)) {
      throw new TypeError("checkerRole must be a configured production role");
    }
    if (item.status !== "submitted") {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: `cannot-check-from-${item.status}`, itemId: item.itemId,
      });
    }
    if (event.checkerRole === item.authorRole) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "checker-must-not-be-author", itemId: item.itemId,
      });
    }
    if (event.date < item.submittedDate) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "check-before-submit", itemId: item.itemId,
      });
    }
    // Strict boolean: "yes" / 1 / {} approve nothing.
    if (event.approved === true) {
      item.status = "checked";
      item.checkerRole = event.checkerRole;
      item.checkedDate = event.date;
      return record(event, {
        eventId: event.eventId, status: "checked", duplicate: false,
        itemId: item.itemId, checkerRole: event.checkerRole,
      });
    }
    if (event.approved === false) {
      item.status = "changes_requested";
      item.checkerRole = event.checkerRole;
      item.checkedDate = event.date;
      return record(event, {
        eventId: event.eventId, status: "changes_requested", duplicate: false,
        itemId: item.itemId, checkerRole: event.checkerRole,
      });
    }
    return record(event, {
      eventId: event.eventId, status: "rejected", duplicate: false,
      reason: "approved-must-be-boolean", itemId: item.itemId,
    });
  }

  function scheduleItem(input) {
    const event = requireEvent(input,
      ["eventId", "profileId", "itemId", "scheduledDate", "date"]);
    const { item, receipt } = itemGate(event);
    if (receipt) return receipt;
    if (!isValidDateString(event.scheduledDate)) {
      throw new TypeError("scheduledDate must be a real YYYY-MM-DD date");
    }
    if (item.status !== "checked") {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: `cannot-schedule-from-${item.status}`, itemId: item.itemId,
      });
    }
    if (event.date < item.checkedDate) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "schedule-event-before-check", itemId: item.itemId,
      });
    }
    if (event.scheduledDate < event.date) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "schedule-in-the-past", itemId: item.itemId,
      });
    }
    if (event.scheduledDate < item.checkedDate) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "schedule-before-check", itemId: item.itemId,
      });
    }
    item.status = "scheduled";
    item.scheduledDate = event.scheduledDate;
    return record(event, {
      eventId: event.eventId, status: "scheduled", duplicate: false,
      itemId: item.itemId, scheduledDate: event.scheduledDate,
      late: event.scheduledDate > item.dueDate,
    });
  }

  function publishItem(input) {
    const event = requireEvent(input, ["eventId", "profileId", "itemId", "date"]);
    const { item, receipt } = itemGate(event);
    if (receipt) return receipt;
    if (item.status !== "scheduled") {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: `cannot-publish-from-${item.status}`, itemId: item.itemId,
      });
    }
    if (!item.contentId) {
      return record(event, {
        eventId: event.eventId, status: "blocked", duplicate: false,
        reason: "content-seam-null", itemId: item.itemId,
      });
    }
    if (event.date < item.scheduledDate) {
      return record(event, {
        eventId: event.eventId, status: "rejected", duplicate: false,
        reason: "publish-before-scheduled-date", itemId: item.itemId,
      });
    }
    item.status = "published_preview";
    item.publishedDate = event.date;
    return record(event, {
      eventId: event.eventId, status: "published_preview", duplicate: false,
      itemId: item.itemId, publishedDate: event.date,
      lateDays: Math.max(0, daysBetween(item.dueDate, event.date)),
      // Preview record only. Delivery/sending is a downstream adapter
      // seam (email arbitration decides; this never sends).
      sent: false, live: false,
    });
  }

  function costReport() {
    const labor = config.production.labor;
    const missing = Object.entries(labor)
      .filter(([, v]) => v === null)
      .map(([k]) => k);
    const lettersPerCycle = config.cycle.weeksPerCycle * config.cycle.lettersPerWeek;
    if (missing.length > 0 || labor.memberCount === 0) {
      return {
        lettersPerCycle,
        totalCostPerCycleCents: null,
        perMemberPerCycleCents: null,
        missingSeams: labor.memberCount === 0 ? [...missing, "memberCountZero"] : missing,
        effectiveRevenueCents: { ...config.production.effectiveRevenueCents },
        // Unknown, not passed and not failed: the gate cannot be judged
        // until labor is named.
        fitsFoundingEarner: null,
      };
    }
    const writerCents = lettersPerCycle
      * (labor.writerMinutesPerLetter / 60) * labor.writerCostPerHourCents;
    const moderatorCents = (labor.moderatorMinutesPerCycle / 60)
      * labor.moderatorCostPerHourCents;
    const total = writerCents + moderatorCents + labor.platformCostPerCycleCents;
    const perMember = total / labor.memberCount;
    return {
      lettersPerCycle,
      totalCostPerCycleCents: Math.round(total),
      perMemberPerCycleCents: Math.round(perMember),
      missingSeams: [],
      effectiveRevenueCents: { ...config.production.effectiveRevenueCents },
      fitsFoundingEarner: perMember <= config.production.effectiveRevenueCents.foundingEarner,
    };
  }

  function readiness(cycleId, asOfDate) {
    if (!isValidDateString(asOfDate)) throw new TypeError("asOfDate must be a real YYYY-MM-DD date");
    const cycle = cycles.get(cycleId);
    if (!cycle) return { cycleId, status: "unknown-cycle", claimAllowed: false };
    const cycleItems = cycle.itemIds.map((id) => items.get(id));
    const blockers = [];
    const seamByKind = {
      program: config.delivery.contentSeams.programVersionId,
      letter: config.delivery.contentSeams.letterCopyId,
      numbers: config.delivery.contentSeams.numbersReportId,
      community: config.community.promptContentIds,
      form_library: config.delivery.contentSeams.formLibraryId,
    };
    for (const item of cycleItems) {
      // A caller-supplied content id proves pipeline mechanics; it does
      // not name the config seam. The claim stays off until the seam
      // itself is named in config.
      if (item.kind in seamByKind && !seamByKind[item.kind]) {
        blockers.push(`${item.itemId}:config-content-seam-null`);
      }
      if (item.kind === "focus") {
        const focusCfg = config.cycle.focusRotation.find((f) => f.id === item.focusId);
        if (!focusCfg || !focusCfg.contentId) {
          blockers.push(`${item.itemId}:config-content-seam-null`);
        }
      }
      if (item.status === "blocked-content-seam") blockers.push(`${item.itemId}:content-seam-null`);
      if (item.focusSeam) blockers.push(`${item.itemId}:${item.focusSeam}`);
      if (item.kind === "focus" && !item.focusTestId) {
        blockers.push(`${item.itemId}:focus-test-seam-null`);
      }
    }
    if (config.community.launchScope === null) blockers.push("community:launch-scope-open");
    if (config.community.launchScope === "demoted_no_claim") {
      blockers.push("community:launch-scope-demoted");
    }
    if (config.community.rulesCopyId === null) blockers.push("community:rules-seam-null");
    const cost = costReport();
    if (cost.fitsFoundingEarner === null) blockers.push("cost:labor-seams-unknown");
    if (cost.fitsFoundingEarner === false) blockers.push("cost:exceeds-founding-earner-revenue");
    const overdue = cycleItems
      .filter((i) => i.status !== "published_preview" && i.dueDate < asOfDate)
      .map((i) => i.itemId);
    return {
      cycleId,
      status: blockers.length === 0 ? "ready" : "blocked",
      // The delivery may not be sold as a priced promise while any
      // blocker stands (no-promise rule).
      claimAllowed: blockers.length === 0,
      blockers: [...new Set(blockers)],
      overdue,
      pieces: cycleItems.map((i) => ({
        itemId: i.itemId, kind: i.kind, status: i.status,
        dueDate: i.dueDate, contentId: i.contentId,
      })),
      cost,
    };
  }

  return {
    config,
    planCycle, submitItem, checkItem, scheduleItem, publishItem,
    costReport, readiness,
    getItem: (itemId) => {
      const item = items.get(itemId);
      return item ? structuredClone(item) : null;
    },
    getCycle: (cycleId) => {
      const cycle = cycles.get(cycleId);
      return cycle ? structuredClone(cycle) : null;
    },
  };
}

export { ITEM_KINDS };
