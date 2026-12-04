// Segmented winback + angle registry + naming registry — profile config.
//
// Preview-only pure logic. No database, network, payment, email, or site
// imports; nothing in the live site imports this. Every tunable lives
// here (profile data) — the logic modules hardcode no segments, routes,
// windows, caps, catalogs, names, or prices.
//
// Honesty rules encoded by shape, not by copy:
// - Open decisions are null (gated): the winback shape, the beginner
//   on-ramp shape, the trial-completer price rule, all customer copy,
//   launch angle copy, and launch names. Building to the recommended
//   default behind config does not decide any of them; the resolver
//   labels every route gated and never emits copy or a price amount.
//   Price truth stays with the offer grid / checkout owners — routes
//   carry an opaque priceRef (null here), never an amount.
// - The beginner on-ramp offer may be routed to from exactly one
//   segment (beginner / not-ready), only after a refusal or expiry,
//   never as an equal option during the trial. Config validation
//   rejects any other placement.
// - No route may carry a discount, and the already-completed first
//   trial block may never be re-sold to trial completers. Both are
//   enforced against the forbidden lists below, in profile data.
// - Zero-contact: the only action kind any route may emit is a link.
// - The health-concern segment routes to a safety-information seam
//   only: no sales pitch, no medical advice, ever.
// - Angles are seeded from the live registry only. Launch-offer copy
//   is not seeded and cannot be registered while launchCopy is null.
// - The naming registry ships empty: no candidate name is invented
//   here. Names arrive later as approved copy through the seam.

import { isPlainObject, isUniqueStringList } from "./validation.mjs";

export const WINBACK_ANGLE_CONFIG = {
  profileId: "profile-1",
  // Business-state context (development stage): judged as a launch
  // foundation, not as an operating system. Evidence date is profile
  // data; stale evidence demotes maturity claims downstream.
  businessContext: {
    stage: "development",
    payingCustomers: 0,
    evidenceDate: "2026-12-04",
  },
  winback: {
    // OPEN decisions. null = gated, never decided by this build.
    openDecisions: {
      winbackShape: null,
      beginnerOnrampShape: null,
      trialCompleterPrice: null,
      customerCopy: null,
    },
    // One reason tap, one segment, one next step. The segment is only
    // ever what the person tapped — never inferred from behaviour,
    // and never a guess about health, fear, or income.
    segments: [
      "beginner_not_ready",
      "price",
      "time",
      "equipment",
      "form_confidence",
      "health_concern",
      "forgot",
      "other",
    ],
    // The one segment the beginner on-ramp may serve.
    beginnerSegment: "beginner_not_ready",
    beginnerOfferId: "starter",
    // Trial states in which a winback route may be shown at all.
    // During the trial there is no winback (and the on-ramp is never
    // an equal in-trial option); buyers/members have exited.
    routableTrialStates: ["declined", "expired_nonbuyer"],
    trialStates: [
      "in_trial",
      "declined",
      "expired_nonbuyer",
      "buyer",
      "member",
    ],
    exitTrialStates: ["buyer", "member"],
    // Route per segment: exactly one primary next step each. Every
    // action is a link to an opaque destinationRef; copyRef and
    // priceRef stay null while copy/pricing presentation are gated.
    routes: {
      beginner_not_ready: {
        routeId: "beginner_onramp",
        actionKind: "link",
        destinationRef: "starter_beginner_onramp",
        offerId: "starter",
        placement: "post_refusal_only",
        salesPitch: true,
        discount: null,
        priceRef: null,
        copyRef: null,
      },
      price: {
        routeId: "installments_at_list",
        actionKind: "link",
        destinationRef: "flagship_installments",
        offerId: "flagship",
        placement: "post_refusal_only",
        salesPitch: true,
        // Cash wall removed by splitting, never by cutting price.
        discount: null,
        priceRef: null,
        copyRef: null,
      },
      time: {
        routeId: "duration_fit",
        actionKind: "link",
        destinationRef: "duration_choice",
        offerId: null,
        placement: "post_refusal_only",
        salesPitch: false,
        discount: null,
        priceRef: null,
        copyRef: null,
      },
      equipment: {
        routeId: "equipment_fit",
        actionKind: "link",
        destinationRef: "equipment_fitted_version",
        offerId: null,
        placement: "post_refusal_only",
        salesPitch: false,
        discount: null,
        priceRef: null,
        copyRef: null,
      },
      form_confidence: {
        routeId: "form_first_practice",
        actionKind: "link",
        destinationRef: "form_first_content",
        offerId: null,
        placement: "post_refusal_only",
        salesPitch: false,
        discount: null,
        priceRef: null,
        copyRef: null,
      },
      health_concern: {
        routeId: "safety_information_seam",
        actionKind: "link",
        destinationRef: "safety_information",
        offerId: null,
        placement: "any_state",
        // Safety seam only: no pitch, no advice. Further sales
        // touches are suppressed for this segment (see contact).
        salesPitch: false,
        safetySeam: true,
        medicalAdvice: false,
        discount: null,
        priceRef: null,
        copyRef: null,
      },
      forgot: {
        routeId: "proof_recap_choice",
        actionKind: "link",
        destinationRef: "choice_screen_recap",
        offerId: null,
        placement: "post_refusal_only",
        salesPitch: false,
        discount: null,
        priceRef: null,
        copyRef: null,
      },
      other: {
        routeId: "value_nurture",
        actionKind: "link",
        destinationRef: "value_nurture",
        offerId: null,
        placement: "post_refusal_only",
        salesPitch: false,
        discount: null,
        priceRef: null,
        copyRef: null,
      },
    },
    // When no reason has been tapped, the only honest next step is
    // the one-tap reason prompt itself — no segment is guessed.
    reasonPromptRoute: {
      routeId: "reason_tap_prompt",
      actionKind: "link",
      destinationRef: "reason_tap",
      offerId: null,
      salesPitch: false,
      discount: null,
      priceRef: null,
      copyRef: null,
    },
    // Never re-sell the block trial users already did free, and
    // never let a discount appear for waiting. Profile data so the
    // logic stays generic; validation enforces both on every route.
    forbiddenOfferIds: ["trial_first_block"],
    forbiddenPriceAmounts: [147],
    contact: {
      // Simulation defaults from the existing re-engagement shape
      // (touches ~5 days apart, three touches, then suppression).
      // Profile assumptions to re-decide at wiring time, not
      // promises; contact arbitration across sequences is downstream.
      cooldownDays: 5,
      maxTouchesTotal: 3,
      maxTouchesPerWindow: 3,
      windowDays: 90,
      // Segments that receive no further sales touches once tapped.
      salesSuppressedSegments: ["health_concern"],
    },
    outcomeKinds: ["bought", "joined", "suppressed", "opted_out"],
  },
  angle: {
    // What x When x Who. Tag format: what_when_who.
    whatElements: [
      "dream",
      "nightmare",
      "likelihood",
      "risk",
      "speed",
      "delay",
      "ease",
      "effort",
    ],
    whenPhases: ["past", "present", "future"],
    whoPerspectives: ["self", "spouse", "kids", "friends"],
    coreFourCells: [
      "warm_1_to_1",
      "warm_1_to_many",
      "cold_1_to_1",
      "cold_1_to_many",
    ],
    // OPEN: launch-offer copy is gated until launch is declared.
    // While null, no launch angle may be registered or selected.
    launchCopy: null,
    launchOfferIds: [
      "trial",
      "flagship",
      "membership",
      "side_plan",
      "guarantee",
    ],
    // Judge by buyers, not views. Below this denominator a rate is a
    // single-dot hypothesis: counts may show, a rate may not.
    minSamplePerVariation: 100,
    denominatorKinds: ["landing_visitors", "leads"],
    // Headline first, image second, sub-headline third.
    testOrder: ["headline", "image", "subheadline"],
    // Every door tagged. Unknown source = blank cell, never guessed.
    // guide_start inherits the arriving source's cell when known.
    sources: [
      { sourceId: "blog_search", coreFourCell: "cold_1_to_many", leadGetterType: "search", status: "live" },
      { sourceId: "guide_start", coreFourCell: "cold_1_to_many", leadGetterType: "us", status: "live", inheritsArrivingCell: true },
      { sourceId: "email_sequence", coreFourCell: "warm_1_to_many", leadGetterType: "us", status: "built_test_only" },
      { sourceId: "newsletter", coreFourCell: "warm_1_to_many", leadGetterType: "us", status: "built_test_only" },
      { sourceId: "partner_share", coreFourCell: "cold_1_to_1", leadGetterType: "partner", status: "built_gated" },
      { sourceId: "referral_share", coreFourCell: "warm_1_to_1", leadGetterType: "customer", status: "live" },
      { sourceId: "gbp_local", coreFourCell: "cold_1_to_many", leadGetterType: "gbp", status: "proposed" },
      { sourceId: "paid_ads", coreFourCell: "cold_1_to_many", leadGetterType: "us", status: "gated" },
    ],
    // Live angles only, seeded verbatim from the registry reviewed
    // 2026-12-03. Approved words are tagged, never rewritten.
    // Likelihood angles carry a proofRef or do not ship.
    angles: [
      { angleId: "ANG-001", offerId: "guide", what: "dream", when: "future", who: "self", text: "Stay Strong, Steady, and Independent After 50", proofRef: null, approvalStatus: "live", liveOrLaunch: "live", status: "active" },
      { angleId: "ANG-002", offerId: "guide", what: "ease", when: "present", who: "self", text: "10-15 minutes a day. No gym.", proofRef: null, approvalStatus: "live", liveOrLaunch: "live", status: "active" },
      { angleId: "ANG-003", offerId: "guide", what: "likelihood", when: "present", who: "self", text: "A Day 1 baseline test so you can measure exactly what changes", proofRef: "guide Day 1 baseline test in live guide", approvalStatus: "live", liveOrLaunch: "live", status: "active" },
      { angleId: "ANG-004", offerId: "blog_cta", what: "risk", when: "present", who: "self", text: "Get the free guide", proofRef: null, approvalStatus: "live", liveOrLaunch: "live", status: "active" },
      { angleId: "ANG-005", offerId: "blog", what: "ease", when: "present", who: "self", text: "How many days a week should someone over 50 lift weights?", proofRef: null, approvalStatus: "approved", liveOrLaunch: "live", status: "active" },
      { angleId: "ANG-006", offerId: "blog", what: "ease", when: "present", who: "self", text: "I've never lifted weights. Where do I even start?", proofRef: null, approvalStatus: "approved", liveOrLaunch: "live", status: "active" },
      { angleId: "ANG-007", offerId: "blog", what: "dream", when: "future", who: "self", text: "Can I start lifting weights in my 70s?", proofRef: null, approvalStatus: "approved", liveOrLaunch: "live", status: "active" },
      { angleId: "ANG-008", offerId: "blog", what: "likelihood", when: "present", who: "self", text: "Is walking enough exercise after 50?", proofRef: "post body teaching, boundary present", approvalStatus: "approved", liveOrLaunch: "live", status: "active" },
      { angleId: "ANG-009", offerId: "blog", what: "ease", when: "present", who: "self", text: "My doctor said weight-bearing exercise. What does that mean?", proofRef: null, approvalStatus: "approved", liveOrLaunch: "live", status: "active" },
      { angleId: "ANG-010", offerId: "blog", what: "dream", when: "present", who: "self", text: "Why do you do farmer carries in every class?", proofRef: null, approvalStatus: "approved", liveOrLaunch: "live", status: "active" },
      { angleId: "ANG-011", offerId: "blog", what: "ease", when: "present", who: "self", text: "Should I lift slow or fast after 50?", proofRef: null, approvalStatus: "approved", liveOrLaunch: "live", status: "active" },
      // Seeded because the registry lists it, but pending approval:
      // never selectable until approval lands. Wording stays in its
      // source document; only the tag lives here.
      { angleId: "ANG-012", offerId: "partner_blurb", what: "ease", when: "present", who: "self", text: null, proofRef: null, approvalStatus: "pending_approval", liveOrLaunch: "live", status: "pending_approval" },
    ],
    headlineVariants: [
      {
        variantId: "start-h1-v1",
        surface: "/start",
        headline: "Stay Strong, Steady, and Independent After 50",
        angleTag: "dream_future_self",
        status: "live",
      },
    ],
  },
  naming: {
    // Naming formula components: magnet reason-why, avatar, goal,
    // interval, container. Use 3-5 parts; order is flexible.
    components: [
      "magnet_reason_why",
      "avatar",
      "goal",
      "interval",
      "container",
    ],
    minParts: 3,
    maxParts: 5,
    // Test 2-3 names; the winner becomes the control. Judged by
    // buyers at the same minimum sample as angles.
    minTestCandidates: 2,
    maxTestCandidates: 3,
    minSamplePerCandidate: 100,
    denominatorKinds: ["landing_visitors", "leads"],
    // OPEN: no launch name is decided and none is invented here.
    // The registry ships empty; candidate copy arrives through the
    // content seam as opaque refs.
    launchNames: null,
    candidates: [],
  },
};

function validateRoute(route, label, config, errors) {
  const w = config.winback;
  if (!isPlainObject(route)) {
    errors.push(`${label} must be an object`);
    return;
  }
  if (typeof route.routeId !== "string" || route.routeId.length === 0) {
    errors.push(`${label}.routeId must be a non-empty string`);
  }
  // Zero-contact: a link is the only action that may exist.
  if (route.actionKind !== "link") {
    errors.push(`${label}.actionKind must be "link" (zero-contact)`);
  }
  if (
    typeof route.destinationRef !== "string" ||
    route.destinationRef.length === 0
  ) {
    errors.push(`${label}.destinationRef must be a non-empty string`);
  }
  if (route.discount !== null && route.discount !== undefined) {
    errors.push(`${label}.discount must be null (no discount winback)`);
  }
  if (
    route.offerId !== null &&
    route.offerId !== undefined &&
    Array.isArray(w.forbiddenOfferIds) &&
    w.forbiddenOfferIds.includes(route.offerId)
  ) {
    errors.push(`${label}.offerId is a forbidden winback offer`);
  }
  // Routes never carry an amount at all — price truth lives with
  // the grid/checkout owners, so a completer or first-block amount
  // cannot sneak back in as a winback discount.
  if (route.priceAmount !== null && route.priceAmount !== undefined) {
    errors.push(`${label}.priceAmount must be absent (routes carry no amount)`);
  }
  if (route.medicalAdvice === true) {
    errors.push(`${label}.medicalAdvice must never be true`);
  }
}

export function angleTagOf(angle) {
  return `${angle.what}_${angle.when}_${angle.who}`;
}

export function validateAngleRecord(angle, config, label = "angle") {
  const errors = [];
  const a = config.angle;
  if (!isPlainObject(angle)) return [`${label} must be an object`];
  for (const field of ["angleId", "offerId"]) {
    if (typeof angle[field] !== "string" || angle[field].length === 0) {
      errors.push(`${label}.${field} must be a non-empty string`);
    }
  }
  if (!a.whatElements.includes(angle.what)) {
    errors.push(`${label}.what is not a known value element`);
  }
  if (!a.whenPhases.includes(angle.when)) {
    errors.push(`${label}.when is not a known phase`);
  }
  if (!a.whoPerspectives.includes(angle.who)) {
    errors.push(`${label}.who is not a known perspective`);
  }
  if (
    angle.angleTag !== undefined &&
    angle.angleTag !== angleTagOf(angle)
  ) {
    errors.push(`${label}.angleTag must equal what_when_who`);
  }
  // Likelihood claims need proof or they do not ship.
  if (
    angle.what === "likelihood" &&
    (typeof angle.proofRef !== "string" || angle.proofRef.length === 0)
  ) {
    errors.push(`${label}.proofRef is required for likelihood angles`);
  }
  if (!["live", "launch"].includes(angle.liveOrLaunch)) {
    errors.push(`${label}.liveOrLaunch must be live or launch`);
  }
  // Launch copy is gated: while launchCopy is null, launch angles
  // and launch-offer angles cannot enter the registry at all.
  if (a.launchCopy === null || a.launchCopy === undefined) {
    if (angle.liveOrLaunch === "launch") {
      errors.push(`${label} is launch copy and launch copy is gated`);
    }
    if (a.launchOfferIds.includes(angle.offerId)) {
      errors.push(`${label}.offerId is a launch offer and launch copy is gated`);
    }
  }
  if (angle.status === "active") {
    if (!["live", "approved"].includes(angle.approvalStatus)) {
      errors.push(`${label} cannot be active without live/approved status`);
    }
    if (typeof angle.text !== "string" || angle.text.length === 0) {
      errors.push(`${label}.text is required for an active angle`);
    }
  }
  return errors;
}

export function validateWinbackAngleConfig(config) {
  const errors = [];
  if (!isPlainObject(config)) return ["config must be an object"];
  if (typeof config.profileId !== "string" || config.profileId.length === 0) {
    errors.push("profileId must be a non-empty string");
  }
  const w = config.winback;
  if (!isPlainObject(w)) {
    errors.push("winback must be an object");
  } else {
    if (!isUniqueStringList(w.segments)) {
      errors.push("winback.segments must be a non-empty list of unique strings");
    }
    if (!isUniqueStringList(w.trialStates)) {
      errors.push("winback.trialStates must be a non-empty list of unique strings");
    }
    for (const field of ["routableTrialStates", "exitTrialStates"]) {
      if (
        !isUniqueStringList(w[field], { allowEmpty: true }) ||
        (Array.isArray(w.trialStates) &&
          w[field].some((s) => !w.trialStates.includes(s)))
      ) {
        errors.push(`winback.${field} must list known trial states`);
      }
    }
    if (
      Array.isArray(w.routableTrialStates) &&
      Array.isArray(w.exitTrialStates) &&
      w.routableTrialStates.some((s) => w.exitTrialStates.includes(s))
    ) {
      errors.push("routable and exit trial states must not overlap");
    }
    if (!Array.isArray(w.segments) || !w.segments.includes(w.beginnerSegment)) {
      errors.push("winback.beginnerSegment must be a known segment");
    }
    if (!isPlainObject(w.routes)) {
      errors.push("winback.routes must be an object keyed by segment");
    } else if (Array.isArray(w.segments)) {
      for (const segment of w.segments) {
        const route = w.routes[segment];
        if (route === undefined) {
          errors.push(`winback.routes.${segment} is missing (one next step each)`);
          continue;
        }
        validateRoute(route, `winback.routes.${segment}`, config, errors);
        // The beginner on-ramp serves its segment only, after
        // refusal/expiry only — never an equal in-trial option.
        if (route.offerId === w.beginnerOfferId) {
          if (segment !== w.beginnerSegment) {
            errors.push(
              `winback.routes.${segment} may not route to the beginner on-ramp`,
            );
          }
          if (route.placement !== "post_refusal_only") {
            errors.push(
              `winback.routes.${segment}.placement must be post_refusal_only`,
            );
          }
        }
        // A safety-seam route is information only: no pitch, no
        // offer, no advice — whichever segment carries it.
        if (isPlainObject(route) && route.safetySeam === true) {
          if (route.salesPitch !== false) {
            errors.push(`winback.routes.${segment} safety seam must not be a sales pitch`);
          }
          if (route.offerId !== null && route.offerId !== undefined) {
            errors.push(`winback.routes.${segment} safety seam must not carry an offer`);
          }
        }
      }
      for (const key of Object.keys(w.routes)) {
        if (!w.segments.includes(key)) {
          errors.push(`winback.routes.${key} is not a known segment`);
        }
      }
    }
    validateRoute(w.reasonPromptRoute, "winback.reasonPromptRoute", config, errors);
    if (
      isPlainObject(w.reasonPromptRoute) &&
      w.reasonPromptRoute.offerId === w.beginnerOfferId
    ) {
      errors.push("reason prompt may not route to the beginner on-ramp");
    }
    const c = w.contact;
    if (!isPlainObject(c)) {
      errors.push("winback.contact must be an object");
    } else {
      for (const field of [
        "cooldownDays",
        "maxTouchesTotal",
        "maxTouchesPerWindow",
        "windowDays",
      ]) {
        if (!Number.isSafeInteger(c[field]) || c[field] <= 0) {
          errors.push(`winback.contact.${field} must be a positive safe integer`);
        }
      }
      if (
        Number.isSafeInteger(c.maxTouchesTotal) &&
        Number.isSafeInteger(c.maxTouchesPerWindow) &&
        c.maxTouchesPerWindow > c.maxTouchesTotal
      ) {
        errors.push("maxTouchesPerWindow may not exceed maxTouchesTotal");
      }
      if (
        !isUniqueStringList(c.salesSuppressedSegments, { allowEmpty: true }) ||
        (Array.isArray(w.segments) &&
          c.salesSuppressedSegments.some((s) => !w.segments.includes(s)))
      ) {
        errors.push("winback.contact.salesSuppressedSegments must list known segments");
      }
    }
    if (!isUniqueStringList(w.outcomeKinds)) {
      errors.push("winback.outcomeKinds must be a non-empty list of unique strings");
    }
    if (!isPlainObject(w.openDecisions)) {
      errors.push("winback.openDecisions must be an object (null = gated)");
    }
  }
  const a = config.angle;
  if (!isPlainObject(a)) {
    errors.push("angle must be an object");
  } else {
    for (const field of [
      "whatElements",
      "whenPhases",
      "whoPerspectives",
      "coreFourCells",
      "launchOfferIds",
      "denominatorKinds",
      "testOrder",
    ]) {
      if (!isUniqueStringList(a[field])) {
        errors.push(`angle.${field} must be a non-empty list of unique strings`);
      }
    }
    if (
      !Number.isSafeInteger(a.minSamplePerVariation) ||
      a.minSamplePerVariation < 2
    ) {
      errors.push("angle.minSamplePerVariation must be a safe integer >= 2");
    }
    if (!Array.isArray(a.sources)) {
      errors.push("angle.sources must be a list");
    } else {
      const ids = new Set();
      for (const [i, s] of a.sources.entries()) {
        if (!isPlainObject(s) || typeof s.sourceId !== "string" || !s.sourceId) {
          errors.push(`angle.sources[${i}].sourceId must be a non-empty string`);
          continue;
        }
        if (ids.has(s.sourceId)) errors.push(`duplicate source ${s.sourceId}`);
        ids.add(s.sourceId);
        if (!a.coreFourCells?.includes(s.coreFourCell)) {
          errors.push(`angle.sources[${i}].coreFourCell is not a known cell`);
        }
      }
    }
    if (!Array.isArray(a.angles)) {
      errors.push("angle.angles must be a list");
    } else {
      const ids = new Set();
      for (const [i, angle] of a.angles.entries()) {
        errors.push(...validateAngleRecord(angle, config, `angle.angles[${i}]`));
        if (isPlainObject(angle) && typeof angle.angleId === "string") {
          if (ids.has(angle.angleId)) {
            errors.push(`duplicate angle ${angle.angleId}`);
          }
          ids.add(angle.angleId);
        }
      }
    }
    if (!Array.isArray(a.headlineVariants)) {
      errors.push("angle.headlineVariants must be a list");
    } else {
      for (const [i, v] of a.headlineVariants.entries()) {
        if (
          !isPlainObject(v) ||
          typeof v.variantId !== "string" ||
          !v.variantId ||
          typeof v.angleTag !== "string" ||
          !v.angleTag
        ) {
          errors.push(
            `angle.headlineVariants[${i}] needs variantId and angleTag before any test`,
          );
        } else {
          const parts = v.angleTag.split("_");
          if (
            parts.length !== 3 ||
            !a.whatElements?.includes(parts[0]) ||
            !a.whenPhases?.includes(parts[1]) ||
            !a.whoPerspectives?.includes(parts[2])
          ) {
            errors.push(
              `angle.headlineVariants[${i}].angleTag must be a known what_when_who tag`,
            );
          }
        }
      }
    }
  }
  const n = config.naming;
  if (!isPlainObject(n)) {
    errors.push("naming must be an object");
  } else {
    if (!isUniqueStringList(n.components)) {
      errors.push("naming.components must be a non-empty list of unique strings");
    }
    if (
      !Number.isSafeInteger(n.minParts) ||
      !Number.isSafeInteger(n.maxParts) ||
      n.minParts < 1 ||
      n.maxParts < n.minParts ||
      (Array.isArray(n.components) && n.maxParts > n.components.length)
    ) {
      errors.push("naming part bounds must satisfy 1 <= minParts <= maxParts <= components");
    }
    if (
      !Number.isSafeInteger(n.minTestCandidates) ||
      !Number.isSafeInteger(n.maxTestCandidates) ||
      n.minTestCandidates < 2 ||
      n.maxTestCandidates < n.minTestCandidates
    ) {
      errors.push("naming test candidate bounds must satisfy 2 <= min <= max");
    }
    if (
      !Number.isSafeInteger(n.minSamplePerCandidate) ||
      n.minSamplePerCandidate < 2
    ) {
      errors.push("naming.minSamplePerCandidate must be a safe integer >= 2");
    }
    if (!isUniqueStringList(n.denominatorKinds)) {
      errors.push("naming.denominatorKinds must be a non-empty list of unique strings");
    }
    if (!Array.isArray(n.candidates)) {
      errors.push("naming.candidates must be a list");
    } else {
      const ids = new Set();
      for (const [i, c] of n.candidates.entries()) {
        const { errors: candErrors } = validateNameCandidate(c, config);
        errors.push(...candErrors.map((e) => `naming.candidates[${i}]: ${e}`));
        if (isPlainObject(c) && typeof c.candidateId === "string") {
          if (ids.has(c.candidateId)) {
            errors.push(`duplicate seeded candidate ${c.candidateId}`);
          }
          ids.add(c.candidateId);
        }
      }
    }
  }
  return errors;
}

export function assertValidWinbackAngleConfig(config) {
  const errors = validateWinbackAngleConfig(config);
  if (errors.length > 0) {
    throw new TypeError(`invalid winback/angle config: ${errors.join("; ")}`);
  }
  return config;
}

// Naming candidate validation lives with the config so seeded
// candidates and registered candidates obey exactly one rule set.
export function validateNameCandidate(candidate, config) {
  const n = config.naming;
  const errors = [];
  const warnings = [];
  if (!isPlainObject(candidate)) {
    return { errors: ["candidate must be an object"], warnings };
  }
  for (const field of ["candidateId", "offerRef"]) {
    if (typeof candidate[field] !== "string" || candidate[field].length === 0) {
      errors.push(`${field} must be a non-empty string`);
    }
  }
  if ("price" in candidate || "priceAmount" in candidate) {
    errors.push("candidate must not carry a price; pricing lives elsewhere");
  }
  const parts = candidate.parts;
  if (!isPlainObject(parts)) {
    errors.push("parts must be an object keyed by component");
    return { errors, warnings };
  }
  const present = Object.keys(parts);
  for (const key of present) {
    if (!n.components.includes(key)) {
      errors.push(`parts.${key} is not a known naming component`);
    } else if (typeof parts[key] !== "string" || parts[key].length === 0) {
      errors.push(`parts.${key} must be a non-empty ref`);
    }
  }
  if (present.length < n.minParts || present.length > n.maxParts) {
    errors.push(
      `candidate must use ${n.minParts}-${n.maxParts} parts, got ${present.length}`,
    );
  }
  if (!isUniqueStringList(candidate.partOrder, { allowEmpty: true })) {
    errors.push("partOrder must be a list of unique component names");
  } else if (
    candidate.partOrder.length !== present.length ||
    candidate.partOrder.some((c) => !present.includes(c))
  ) {
    errors.push("partOrder must list exactly the parts present");
  }
  if (
    candidate.assembledNameRef !== null &&
    candidate.assembledNameRef !== undefined &&
    (typeof candidate.assembledNameRef !== "string" ||
      candidate.assembledNameRef.length === 0)
  ) {
    errors.push("assembledNameRef must be null (copy owed) or a non-empty ref");
  }
  if (
    candidate.parentOfferRef !== null &&
    candidate.parentOfferRef !== undefined &&
    (typeof candidate.parentOfferRef !== "string" ||
      candidate.parentOfferRef.length === 0)
  ) {
    errors.push("parentOfferRef must be null or a non-empty ref");
  }
  if (present.includes("interval") && candidate.quantifiedClaim === true) {
    warnings.push("interval_plus_quantified_claim_needs_compliance_review");
  }
  return { errors, warnings };
}
