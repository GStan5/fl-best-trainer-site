// Angle registry — pure logic.
//
// What x When x Who angles, Core Four source tagging, headline
// variants. Seeded from the live registry only; launch-offer copy
// is gated (null) and cannot be registered or selected until the
// gate clears. Approved words are tagged, never rewritten here.
//
// Judging discipline: buyers, not views. A rate needs a named
// denominator at or above the minimum sample; below it the result
// is a single-dot hypothesis — counts may show, a rate may not,
// and no winner may be declared. Different denominator kinds are
// never mixed into one ranking.
//
// Unknown source = blank cell, never guessed. A gated/proposed
// source may be tagged as a fact but is never reported as live.

import {
  WINBACK_ANGLE_CONFIG,
  angleTagOf,
  assertValidWinbackAngleConfig,
  validateAngleRecord,
} from "./config.mjs";
import {
  copy,
  createEventRegistry,
  requireEnum,
  requireId,
  requireObject,
} from "./validation.mjs";

function requireCount(v, name) {
  if (!Number.isSafeInteger(v) || v < 0) {
    throw new TypeError(`${name} must be a non-negative safe integer`);
  }
  return v;
}

export function createAngleRegistry(config = WINBACK_ANGLE_CONFIG) {
  assertValidWinbackAngleConfig(config);
  config = structuredClone(config); // caller mutation cannot bypass validation
  const a = config.angle;
  const events = createEventRegistry(config.profileId);
  const angles = new Map(a.angles.map((x) => [x.angleId, copy(x)]));
  const sources = new Map(a.sources.map((x) => [x.sourceId, copy(x)]));
  const variants = new Map(
    a.headlineVariants.map((x) => [x.variantId, copy(x)]),
  );

  function angleView(angle) {
    return { ...copy(angle), angleTag: angleTagOf(angle) };
  }

  function isSelectable(angle) {
    return (
      angle.status === "active" &&
      ["live", "approved"].includes(angle.approvalStatus) &&
      (angle.liveOrLaunch === "live" ||
        (angle.liveOrLaunch === "launch" && a.launchCopy !== null && a.launchCopy !== undefined))
    );
  }

  function registerAngle(input) {
    const replay = events.check(input);
    if (replay) return replay;
    requireObject(input.angle, "angle");
    const errors = validateAngleRecord(input.angle, config);
    if (errors.length > 0) {
      throw new TypeError(`invalid angle: ${errors.join("; ")}`);
    }
    if (angles.has(input.angle.angleId)) {
      throw new TypeError(`angle ${input.angle.angleId} already registered`);
    }
    // Same offer + same words under a new id is a duplicate, not a
    // new angle; approved wording is never silently re-registered.
    for (const existing of angles.values()) {
      if (
        existing.offerId === input.angle.offerId &&
        existing.text !== null &&
        existing.text === input.angle.text
      ) {
        throw new TypeError(
          `angle text already registered as ${existing.angleId} for this offer`,
        );
      }
    }
    // Registering active copy needs an approval reference: the
    // registry never self-approves words. Seeded live angles are
    // profile data and do not pass through here.
    if (
      input.angle.status === "active" &&
      (typeof input.angle.approvalRef !== "string" ||
        input.angle.approvalRef.length === 0)
    ) {
      throw new TypeError("active angle registration requires an approvalRef");
    }
    angles.set(input.angle.angleId, copy(input.angle));
    return events.record(input.eventId, {
      status: "angle_registered",
      angle: angleView(input.angle),
      selectable: isSelectable(input.angle),
    });
  }

  function getAngle(angleId) {
    requireId(angleId, "angleId");
    const angle = angles.get(angleId);
    return angle ? { ...angleView(angle), selectable: isSelectable(angle) } : null;
  }

  // Selectable angles only: active, approved/live, live (not
  // launch). Pending-approval seeds are visible in the registry
  // but can never be selected for use.
  function listSelectableAngles(filter = {}) {
    requireObject(filter, "filter");
    return [...angles.values()]
      .filter(isSelectable)
      .filter((x) => filter.offerId === undefined || x.offerId === filter.offerId)
      .filter((x) => filter.what === undefined || x.what === filter.what)
      .filter((x) => filter.when === undefined || x.when === filter.when)
      .filter((x) => filter.who === undefined || x.who === filter.who)
      .map(angleView);
  }

  function registerVariant(input) {
    const replay = events.check(input);
    if (replay) return replay;
    requireObject(input.variant, "variant");
    const v = input.variant;
    requireId(v.variantId, "variant.variantId");
    requireId(v.surface, "variant.surface");
    // A variant gets its angle tag before any test, and the tag
    // must be a real What_When_Who combination.
    requireId(v.angleTag, "variant.angleTag");
    const parts = v.angleTag.split("_");
    if (
      parts.length !== 3 ||
      !a.whatElements.includes(parts[0]) ||
      !a.whenPhases.includes(parts[1]) ||
      !a.whoPerspectives.includes(parts[2])
    ) {
      throw new TypeError("variant.angleTag must be a known what_when_who tag");
    }
    if (variants.has(v.variantId)) {
      throw new TypeError(`variant ${v.variantId} already registered`);
    }
    // A new variant is always a draft; it cannot register itself live.
    const stored = { ...copy(v), status: "draft" };
    variants.set(v.variantId, stored);
    return events.record(input.eventId, {
      status: "variant_registered",
      variant: copy(stored),
      testOrder: copy(a.testOrder),
    });
  }

  // Tag an arrival with its source cell. Unknown source stays
  // blank. guide_start inherits the arriving source's cell when
  // that source is known; otherwise its own cell stands.
  function tagSource(input) {
    requireObject(input, "input");
    const sourceId =
      input.sourceId === undefined || input.sourceId === null
        ? null
        : requireId(input.sourceId, "sourceId");
    if (sourceId === null || !sources.has(sourceId)) {
      return {
        status: "unknown_source",
        sourceId,
        coreFourCell: null,
        leadGetterType: null,
        sourceStatus: null,
        live: false,
      };
    }
    const source = sources.get(sourceId);
    let cell = source.coreFourCell;
    let inheritedFrom = null;
    if (source.inheritsArrivingCell === true && input.arrivingSourceId) {
      const arriving = sources.get(input.arrivingSourceId);
      if (arriving) {
        cell = arriving.coreFourCell;
        inheritedFrom = arriving.sourceId;
      }
    }
    return {
      status: "tagged",
      sourceId,
      coreFourCell: cell,
      leadGetterType: source.leadGetterType ?? null,
      sourceStatus: source.status,
      // Built/gated/proposed doors are facts, not live channels.
      live: source.status === "live",
      inheritedFrom,
    };
  }

  // Score variations by buyers over a named denominator. Views are
  // accepted as a fact and deliberately ignored for judging.
  function scoreboard(input) {
    requireObject(input, "input");
    const denominatorKind = requireEnum(
      input.denominatorKind,
      a.denominatorKinds,
      "denominatorKind",
    );
    if (!Array.isArray(input.rows)) throw new TypeError("rows must be a list");
    const seen = new Set();
    const rows = input.rows.map((row, i) => {
      requireObject(row, `rows[${i}]`);
      const id = requireId(row.id, `rows[${i}].id`);
      if (seen.has(id)) throw new TypeError(`duplicate scoreboard row ${id}`);
      seen.add(id);
      if (
        row.denominatorKind !== undefined &&
        row.denominatorKind !== denominatorKind
      ) {
        throw new TypeError(
          "scoreboard rows must share one denominator kind; never mix denominators",
        );
      }
      const denominator = requireCount(row.denominator, `rows[${i}].denominator`);
      const buyers = requireCount(row.buyers, `rows[${i}].buyers`);
      if (buyers > denominator) {
        throw new TypeError(`rows[${i}].buyers may not exceed its denominator`);
      }
      const readable = denominator >= a.minSamplePerVariation;
      return {
        id,
        denominatorKind,
        denominator,
        buyers,
        // Views never judge. Carried only so callers can see the
        // number was received and set aside.
        viewsIgnored: row.views === undefined ? null : requireCount(row.views, `rows[${i}].views`),
        rateStatus: readable ? "readable" : "single_dot",
        buyerRate: readable ? buyers / denominator : null,
      };
    });
    const readable = rows.filter((r) => r.rateStatus === "readable");
    let winner = null;
    if (readable.length > 0) {
      const best = Math.max(...readable.map((r) => r.buyerRate));
      const leaders = readable.filter((r) => r.buyerRate === best);
      // A tie is not a winner; unreadable rows can never win.
      winner = leaders.length === 1 ? leaders[0].id : null;
    }
    return {
      denominatorKind,
      minSamplePerVariation: a.minSamplePerVariation,
      judgedBy: "buyers",
      rows,
      winner,
      launchCopyStatus: a.launchCopy === null ? "gated_null" : "supplied",
    };
  }

  function report() {
    const all = [...angles.values()];
    return {
      angles: all.length,
      selectable: all.filter(isSelectable).length,
      pendingApproval: all.filter((x) => x.status === "pending_approval").length,
      launchAngles: all.filter((x) => x.liveOrLaunch === "launch").length,
      sources: [...sources.values()].map((s) => ({
        sourceId: s.sourceId,
        coreFourCell: s.coreFourCell,
        status: s.status,
        live: s.status === "live",
      })),
      variants: [...variants.values()].map(copy),
      testOrder: copy(a.testOrder),
      launchCopyStatus: a.launchCopy === null ? "gated_null" : "supplied",
    };
  }

  return {
    registerAngle,
    getAngle,
    listSelectableAngles,
    registerVariant,
    tagSource,
    scoreboard,
    report,
  };
}
