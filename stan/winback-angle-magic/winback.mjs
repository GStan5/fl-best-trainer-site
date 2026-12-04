// Segmented winback — pure logic.
//
// One reason tap, one segment, one next step. The segment is only
// ever what the person tapped; behaviour signals alone never infer
// a segment (no guessing fear, health, or income). Without a tap
// the only honest next step is the reason prompt itself.
//
// Guardrails, all from config:
// - The beginner on-ramp serves the beginner segment only, after a
//   refusal or expiry only, never as an equal in-trial option.
// - No discount ever appears for waiting; routes carry no amount.
// - Buyers/members exit immediately; suppressed people get nothing.
// - Cooldown and touch caps gate every sales touch; a safety-seam
//   segment receives no further sales touches at all.
// - Zero-contact: every emitted action is a link.
// - Open decisions stay gated: routes are labelled simulation-only
//   with copyRef/priceRef null while those decisions are null.
//
// Every mutating call is idempotent by eventId. Dates are
// caller-asserted; no clock. Ledgers are profile-isolated.

import {
  WINBACK_ANGLE_CONFIG,
  assertValidWinbackAngleConfig,
} from "./config.mjs";
import {
  copy,
  createEventRegistry,
  daysBetween,
  parseIsoDate,
  requireEnum,
  requireId,
  requireObject,
} from "./validation.mjs";

export function createWinbackLedger(config = WINBACK_ANGLE_CONFIG) {
  assertValidWinbackAngleConfig(config);
  config = structuredClone(config); // caller mutation cannot bypass validation
  const w = config.winback;
  const events = createEventRegistry(config.profileId);
  // personId -> { taps, touches (sales), safetyTouches,
  //               outcome: {kind, on} | null, suppressed: bool }
  const people = new Map();
  let seq = 0;

  function person(personId) {
    let p = people.get(personId);
    if (!p) {
      p = { taps: [], touches: [], safetyTouches: [], outcome: null, suppressed: false };
      people.set(personId, p);
    }
    return p;
  }

  // Current segment = the latest tap by date; ties go to the most
  // recently recorded tap. An out-of-order older tap is kept in
  // history but never overwrites a newer segment.
  function currentSegment(p, asOf = null) {
    let best = null;
    for (const tap of p.taps) {
      if (asOf !== null && tap.tappedOn > asOf) continue;
      if (
        best === null ||
        tap.tappedOn > best.tappedOn ||
        (tap.tappedOn === best.tappedOn && tap.seq > best.seq)
      ) {
        best = tap;
      }
    }
    return best === null ? null : best.segment;
  }

  function gatedFlags() {
    return {
      simulationOnly: true,
      copyStatus: w.openDecisions.customerCopy === null ? "gated_null" : "supplied",
      winbackShapeStatus:
        w.openDecisions.winbackShape === null ? "gated_null" : "supplied",
    };
  }

  function routeView(route, segment) {
    return {
      segment,
      routeId: route.routeId,
      // One primary next step, link only. No copy, no amount.
      primaryAction: {
        kind: "link",
        destinationRef: route.destinationRef,
        copyRef: route.copyRef ?? null,
      },
      offerId: route.offerId ?? null,
      salesPitch: route.salesPitch === true,
      safetySeam: route.safetySeam === true,
      medicalAdvice: false,
      discount: null,
      priceRef: route.priceRef ?? null,
      ...gatedFlags(),
    };
  }

  function recordReasonTap(input) {
    const replay = events.check(input);
    if (replay) return replay;
    const personId = requireId(input.personId, "personId");
    const segment = requireEnum(input.segment, w.segments, "segment");
    parseIsoDate(input.tappedOn, "tappedOn");
    const p = person(personId);
    seq += 1;
    p.taps.push({ segment, tappedOn: input.tappedOn, seq });
    return events.record(input.eventId, {
      status: "reason_tapped",
      personId,
      segment,
      currentSegment: currentSegment(p),
    });
  }

  function recordOutcome(input) {
    const replay = events.check(input);
    if (replay) return replay;
    const personId = requireId(input.personId, "personId");
    const kind = requireEnum(input.kind, w.outcomeKinds, "kind");
    parseIsoDate(input.on, "on");
    const p = person(personId);
    // First exit outcome wins; a later outcome never resurrects or
    // reclassifies someone who already bought/joined/suppressed.
    if (p.outcome === null) {
      p.outcome = { kind, on: input.on };
      if (kind === "suppressed" || kind === "opted_out") p.suppressed = true;
    }
    return events.record(input.eventId, {
      status: "outcome_recorded",
      personId,
      outcome: copy(p.outcome),
      exited: true,
    });
  }

  // Resolve the one next step for a person in a given trial state.
  // Read-only: resolving never sends or records a touch.
  function resolveNextStep(input) {
    requireObject(input, "input");
    const personId = requireId(input.personId, "personId");
    const trialState = requireEnum(input.trialState, w.trialStates, "trialState");
    parseIsoDate(input.asOf, "asOf");
    const p = people.get(personId) ?? {
      taps: [],
      touches: [],
      safetyTouches: [],
      outcome: null,
      suppressed: false,
    };
    // As-of discipline: a future tap or outcome is not yet true.
    const segment = currentSegment(p, input.asOf);
    const outcome =
      p.outcome !== null && p.outcome.on <= input.asOf ? p.outcome : null;

    if (outcome?.kind === "suppressed" || outcome?.kind === "opted_out") {
      return { status: "suppressed", personId, segment, primaryAction: null, ...gatedFlags() };
    }
    // A safety-seam segment routes to safety information in any
    // trial state — that is care, not a sales touch — and receives
    // no sales pitch alongside it. Suppression above still wins:
    // an opted-out person is not contacted for any reason. A
    // buyer/member exit below ends sales routing, never safety.
    if (segment !== null && w.routes[segment].safetySeam === true) {
      return { status: "routed", personId, ...routeView(w.routes[segment], segment) };
    }

    if (outcome !== null || w.exitTrialStates.includes(trialState)) {
      return { status: "exited", personId, segment, primaryAction: null, ...gatedFlags() };
    }

    if (!w.routableTrialStates.includes(trialState)) {
      // Still in trial (or another non-routable state): no winback
      // route is shown, so the on-ramp can never sit as an equal
      // in-trial option beside the trial itself.
      return {
        status: "not_routable_yet",
        personId,
        segment,
        trialState,
        primaryAction: null,
        ...gatedFlags(),
      };
    }

    if (segment === null) {
      return {
        status: "reason_needed",
        personId,
        ...routeView(w.reasonPromptRoute, null),
      };
    }

    const route = w.routes[segment];
    // Defence in depth beyond config validation: the on-ramp route
    // is unreachable from any other segment or placement.
    if (
      route.offerId === w.beginnerOfferId &&
      (segment !== w.beginnerSegment || route.placement !== "post_refusal_only")
    ) {
      return { status: "blocked_placement", personId, segment, primaryAction: null, ...gatedFlags() };
    }
    return { status: "routed", personId, ...routeView(route, segment) };
  }

  // May a winback touch be sent on this date? Facts only — sending
  // is downstream and gated. Sales touches obey suppression,
  // cooldown, and caps; the safety seam is not a sales touch.
  function touchEligibility(input) {
    requireObject(input, "input");
    const personId = requireId(input.personId, "personId");
    const trialState = requireEnum(input.trialState, w.trialStates, "trialState");
    parseIsoDate(input.asOf, "asOf");
    const resolved = resolveNextStep(input);
    if (resolved.status !== "routed" && resolved.status !== "reason_needed") {
      return { eligible: false, reason: resolved.status, resolved };
    }
    const p = people.get(personId);
    const allTouches = [...(p?.touches ?? []), ...(p?.safetyTouches ?? [])];
    // Cooldown runs from the latest touch of any kind: a safety
    // message and a sales message never land back to back.
    const inCooldown = allTouches.some(
      (t) => daysBetween(t.touchedOn, input.asOf) < w.contact.cooldownDays,
    );
    if (resolved.safetySeam === true) {
      // Showing the safety link is never capped; sending it is.
      return inCooldown
        ? { eligible: false, reason: "cooldown", resolved }
        : { eligible: true, reason: "safety_seam_not_a_sales_touch", resolved };
    }
    const segment = resolved.segment;
    if (segment !== null && w.contact.salesSuppressedSegments.includes(segment)) {
      return { eligible: false, reason: "segment_sales_suppressed", resolved };
    }
    const touches = p?.touches ?? [];
    if (touches.length >= w.contact.maxTouchesTotal) {
      return { eligible: false, reason: "touch_cap_total_reached", resolved };
    }
    const inWindow = touches.filter(
      (t) => daysBetween(t.touchedOn, input.asOf) >= 0 &&
        daysBetween(t.touchedOn, input.asOf) < w.contact.windowDays,
    );
    if (inWindow.length >= w.contact.maxTouchesPerWindow) {
      return { eligible: false, reason: "touch_cap_window_reached", resolved };
    }
    // A future-dated touch also blocks (never send around it):
    // its negative gap is inside the cooldown by construction.
    if (inCooldown) {
      return { eligible: false, reason: "cooldown", resolved };
    }
    return { eligible: true, reason: "within_caps", resolved };
  }

  // Record that a touch was sent (downstream fact). Recording is
  // refused — not silently accepted — when eligibility fails, so
  // the ledger can never show a touch the rules forbade. The
  // safety seam is recorded without consuming sales caps.
  function recordTouch(input) {
    const replay = events.check(input);
    if (replay) return replay;
    const personId = requireId(input.personId, "personId");
    parseIsoDate(input.touchedOn, "touchedOn");
    const eligibility = touchEligibility({
      personId,
      trialState: input.trialState,
      asOf: input.touchedOn,
    });
    if (!eligibility.eligible) {
      return events.record(input.eventId, {
        status: "touch_refused",
        personId,
        reason: eligibility.reason,
        simulationOnly: true,
      });
    }
    const p = person(personId);
    const routeId = eligibility.resolved.routeId;
    if (eligibility.resolved.safetySeam === true) {
      p.safetyTouches.push({ touchedOn: input.touchedOn, routeId });
    } else {
      p.touches.push({ touchedOn: input.touchedOn, routeId });
    }
    return events.record(input.eventId, {
      status: "touch_recorded",
      personId,
      routeId,
      salesTouches: p.touches.length,
      simulationOnly: true,
    });
  }

  function snapshotPerson(personId) {
    requireId(personId, "personId");
    const p = people.get(personId);
    if (!p) return null;
    return copy({
      personId,
      currentSegment: currentSegment(p),
      taps: p.taps.map(({ segment, tappedOn }) => ({ segment, tappedOn })),
      touches: p.touches,
      safetyTouches: p.safetyTouches,
      outcome: p.outcome,
      suppressed: p.suppressed,
    });
  }

  // Segment mix is a front-door diagnostic: counts by tapped
  // segment, plus how many people never tapped (never guessed).
  function report() {
    const bySegment = Object.fromEntries(w.segments.map((s) => [s, 0]));
    let noTap = 0;
    let exited = 0;
    let suppressed = 0;
    for (const p of people.values()) {
      const segment = currentSegment(p);
      if (segment === null) noTap += 1;
      else bySegment[segment] += 1;
      if (p.outcome !== null) exited += 1;
      if (p.suppressed) suppressed += 1;
    }
    return {
      people: people.size,
      bySegment,
      noReasonTapped: noTap,
      exited,
      suppressed,
      ...gatedFlags(),
    };
  }

  return {
    recordReasonTap,
    recordOutcome,
    resolveNextStep,
    touchEligibility,
    recordTouch,
    snapshotPerson,
    report,
  };
}
