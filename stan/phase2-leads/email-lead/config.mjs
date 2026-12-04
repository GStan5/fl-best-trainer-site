// Stan slice: email/contact arbitration + lead-magnet registry — config.
//
// Preview/docs only, development phase. Pure logic: no database, network,
// email, or site imports, and nothing in the live site imports this.
// Content/copy is a later seam: this slice carries opaque refs only
// (copyRef / assetRef / hrefRef), never email words, headline words, or
// prices. Approved email words never change here because no words live here.
//
// DECIDED / DOCUMENTED rules encoded (sources in README):
// - Zero customer contact: every CTA resolves to a link, never a reply or
//   book-a-call ask.
// - Marketing send gate ON: only allowlisted recipients receive marketing
//   email; a gated skip is terminal (blackout), and the transactional
//   guide delivery is not gated. The real allowlist lives in the existing
//   site config and is NOT duplicated here — the caller supplies the
//   allowlisted person ids; blank (null) is gated, never assumed.
// - Unsubscribe stops marketing email; suppression is a state, never a
//   delete. Sunset: 90 silent days -> winback -> suppress after the final
//   winback step. Sequence pitch step is skipped for anyone who already
//   bought anything (never pitch down the ladder); the non-pitch check-in
//   still goes to buyers. Post-purchase nudge is skipped for buyers past
//   its target. Weekly is never skipped for buying (per-recipient deal).
// - Lead magnets: free 7-day guide LIVE only; 4-week Flagship trial
//   ADOPTED, not live, eager-buyer window first then trial; test magnet
//   KEPT as #3, build after the trial is measured. Do not add another
//   magnet until the existing ones are measured.
// - Variation test order DECIDED: headline > image > sub-headline.
//   Minimum sample ~100 before judging a magnet or variation; one
//   variable at a time (single-dot discipline).
// - Lead -> buyer rate is the deciding metric; opt-ins and page
//   conversion are directional, never the decision.
// - Monthly review keeps / improves / cuts; it fixes the weakest piece.
// - Gated data stays blank (null), never a fake zero.
//
// RECOMMENDATIONS, not Gavin decisions (labelled in decisionStatus):
// - Collision priority order between kinds, caps and cooldowns, and the
//   plan-update 28-day guard (from the plan-update design DRAFT, verdict
//   REVIEW). These defaults exist so the simulation can run; changing
//   them is a config change, and none is claimed as decided.
//
// OPEN / OWED, shipped null or gated, never invented:
// - Email deliverability readiness (deferred): status null = blank /
//   blocked for marketing arbitration until a caller asserts a verified
//   fact. Transactional delivery of a requested item is exempt, matching
//   the live guide delivery.
// - Rotation mechanism (by test, not preference — the mechanism itself
//   is owed), piece benchmarks, cut threshold, form-start and
//   delivery-open tracking, canonical source values, variation tagging
//   storage, test-magnet capture point, trial completer-price treatment.

const freeze = (value) => Object.freeze(value);

export const EMAIL_LEAD_CONFIG = freeze({
  profileId: "profile-1",
  previewOnly: true,
  live: false,

  time: freeze({
    hourMs: 60 * 60 * 1000,
    dayMs: 24 * 60 * 60 * 1000,
  }),

  decisionStatus: freeze({
    zeroContactCta: "decided",
    marketingSendGate: "decided",
    unsubscribeAndSuppression: "decided",
    sunsetWinback: "built-documented",
    boughtSkipRules: "built-documented",
    magnetInventory: "decided",
    variationTestOrder: "decided",
    minimumSample: "decided-approximate",
    decidingMetric: "decided",
    monthlyReview: "decided",
    collisionPriorities: "recommendation-not-decided",
    capsAndCooldowns: "recommendation-not-decided",
    planUpdateGuard: "draft-design-review-not-decided",
    deliverabilityGate: "deferred-blank",
    rotationMechanism: "owed-null",
    pieceBenchmarks: "owed-null",
    cutThreshold: "owed-null",
  }),

  // Marketing send gate. `on` is decided; the allowlist itself is caller
  // supplied (single source of truth stays in the existing site config).
  sendGate: freeze({
    on: true,
    gatedSkipTerminal: true,
    transactionalExempt: true,
  }),

  // Deliverability is deferred. null = blank/blocked, never fake-verified.
  // A caller may assert "verified" in a labelled simulation branch.
  deliverabilityGate: freeze({
    status: null, // null | "blocked" | "verified"
    appliesToMarketing: true,
    transactionalExempt: true,
  }),

  sunset: freeze({
    silentDays: 90,
    suppressAfterFinalWinbackStep: true,
  }),

  // RECOMMENDATION defaults (not decided): at most one marketing email
  // per rolling day, a cooldown between marketing sends, and a rolling
  // weekly ceiling so sequence + weekly + post-purchase cannot stack up.
  caps: freeze({
    maxMarketingPerRollingDay: 1,
    minHoursBetweenMarketing: 20,
    maxMarketingPerRollingWindow: 3,
    rollingWindowDays: 7,
    transactionalCountsTowardCaps: false,
  }),

  // RECOMMENDATION (draft design): one plan-update email per person per
  // plan per 28 days; a second update inside the window is held, not
  // dropped, and folds into the next one.
  planUpdateGuard: freeze({
    days: 28,
    keyedBySubject: true,
    heldNotDropped: true,
  }),

  // RECOMMENDATION priority order for same-person collisions. Reasoning:
  // the requested delivery first; then service mail about something the
  // person already owns; then the buyer path they just paid into; then
  // the timed sequence; then the weekly (it has a fixed weekly slot and
  // can defer a day without losing its meaning); winback last because
  // the person has already gone silent and it must never crowd out mail
  // they are still engaging with. Lower rank wins.
  kinds: freeze({
    "transactional-delivery": freeze({
      marketing: false,
      priorityRank: 1,
      exemptFromCaps: true,
      sendGateApplies: false,
      deliverabilityApplies: false,
      sunsetApplies: false,
      requiresCopyApproval: true,
    }),
    "plan-update": freeze({
      marketing: true,
      priorityRank: 2,
      exemptFromCaps: false,
      sendGateApplies: true,
      deliverabilityApplies: true,
      sunsetApplies: false,
      requiresCopyApproval: true,
    }),
    "post-purchase": freeze({
      marketing: true,
      priorityRank: 3,
      exemptFromCaps: false,
      sendGateApplies: true,
      deliverabilityApplies: true,
      sunsetApplies: false,
      requiresCopyApproval: true,
    }),
    sequence: freeze({
      marketing: true,
      priorityRank: 4,
      exemptFromCaps: false,
      sendGateApplies: true,
      deliverabilityApplies: true,
      sunsetApplies: true,
      requiresCopyApproval: true,
    }),
    weekly: freeze({
      marketing: true,
      priorityRank: 5,
      exemptFromCaps: false,
      sendGateApplies: true,
      deliverabilityApplies: true,
      sunsetApplies: true,
      requiresCopyApproval: true,
    }),
    winback: freeze({
      marketing: true,
      priorityRank: 6,
      exemptFromCaps: false,
      sendGateApplies: true,
      deliverabilityApplies: true,
      sunsetApplies: false,
      requiresCopyApproval: true,
    }),
  }),

  // Zero-contact CTA seam: exactly one CTA, resolving to a link. The
  // descriptor carries an opaque hrefRef only — no copy is inspected or
  // invented here.
  cta: freeze({
    allowedTypes: freeze(["link"]),
    forbiddenTypes: freeze([
      "reply",
      "book-call",
      "phone",
      "message",
      "form-contact",
    ]),
    exactlyOne: true,
  }),

  leadMagnets: freeze({
    minimumSample: 100,
    decidingMetric: "lead-to-buyer-rate",
    directionalMetrics: freeze(["opt-ins", "page-conversion-rate"]),
    variationTestOrder: freeze(["headline", "image", "subheadline"]),
    singleVariableAtATime: true,
    monthlyReview: freeze({
      cadence: "monthly",
      actions: freeze(["keep", "improve-weakest-piece", "cut"]),
      // No cut threshold is decided: ranking alone never cuts a magnet
      // (someone is always last). Null = cut decision gated.
      cutThresholdLeadToBuyerRate: null,
    }),
    rotation: freeze({
      principle: "by-test-not-preference",
      mechanism: null, // owed; caller may simulate "test-split"
      eligibleStatuses: freeze(["live"]),
      shareTotalBps: 10000,
    }),
    // The seven pieces every magnet is tracked by. Tracking for
    // form-start and delivery-open is owed, so those metrics arrive
    // null (blank) until named at build.
    pieces: freeze([
      freeze({ id: "offer", metric: "page-views-to-opt-ins", tracking: "directional-ga" }),
      freeze({ id: "page", metric: "page-conversion-rate", tracking: "directional-ga" }),
      freeze({ id: "form", metric: "form-starts-to-submits", tracking: "owed-null" }),
      freeze({ id: "email", metric: "opens-and-clicks", tracking: "email-events" }),
      freeze({ id: "delivery", metric: "delivery-opens-or-first-use", tracking: "owed-null" }),
      freeze({ id: "follow-up", metric: "clicks-to-next-step", tracking: "email-events" }),
      freeze({ id: "conversion-path", metric: "lead-to-buyer-rate", tracking: "deciding" }),
    ]),
    // Piece rates are not comparable across funnel stages (a conversion
    // rate is always smaller than an open rate), so "weakest piece" is
    // only rankable against per-piece benchmarks. None are decided:
    // all null = weakest-piece judgement gated, never guessed.
    pieceBenchmarks: freeze({
      offer: null,
      page: null,
      form: null,
      email: null,
      delivery: null,
      "follow-up": null,
      "conversion-path": null,
    }),
    fourNumbers: freeze([
      "opt-ins",
      "email-engagement",
      "lead-to-buyer-rate",
      "subscriber-state",
    ]),
    // Inventory as decided. Variation slots carry opaque refs only;
    // copyRef/assetRef null = content seam, recorded later, not invented.
    magnets: freeze([
      freeze({
        id: "free-7-day-guide",
        status: "live",
        deliveryMethod: "immediate-download-plus-email",
        sourceValue: null, // canonical leads.source value owed at build
        entryAfter: null,
        capturePoint: "form-before-delivery",
        variations: freeze({
          headline: freeze([freeze({ id: "guide-headline-a", copyRef: null })]),
          image: freeze([freeze({ id: "guide-image-a", assetRef: null })]),
          subheadline: freeze([freeze({ id: "guide-subheadline-a", copyRef: null })]),
        }),
      }),
      freeze({
        id: "flagship-trial-4-week",
        status: "adopted-not-live",
        deliveryMethod: "trial-access-plus-baseline-test",
        sourceValue: null,
        // Sequencing decided: eager-buyer window first after the guide,
        // then the trial if no buy.
        entryAfter: "eager-buyer-window",
        capturePoint: null, // journey/copy owed at build
        completerPriceTreatment: null, // OPEN, gated
        variations: freeze({
          headline: freeze([freeze({ id: "trial-headline-a", copyRef: null })]),
          image: freeze([freeze({ id: "trial-image-a", assetRef: null })]),
          subheadline: freeze([freeze({ id: "trial-subheadline-a", copyRef: null })]),
        }),
      }),
      freeze({
        id: "find-your-number-test",
        status: "kept-magnet-3-after-trial-measured",
        deliveryMethod: "score-on-page",
        sourceValue: null,
        entryAfter: "trial-measured",
        capturePoint: null, // email-capture point owed
        variations: freeze({
          headline: freeze([freeze({ id: "test-headline-a", copyRef: null })]),
          image: freeze([freeze({ id: "test-image-a", assetRef: null })]),
          subheadline: freeze([freeze({ id: "test-subheadline-a", copyRef: null })]),
        }),
      }),
    ]),
    magnetStatuses: freeze([
      "live",
      "adopted-not-live",
      "kept-magnet-3-after-trial-measured",
      "proposed",
      "cut",
    ]),
  }),
});

const isPlainObject = (v) =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export function validateEmailLeadConfig(config) {
  const errors = [];
  if (!isPlainObject(config)) return ["config must be a plain object"];
  const kinds = config.kinds ?? {};
  for (const required of [
    "transactional-delivery",
    "plan-update",
    "post-purchase",
    "sequence",
    "weekly",
    "winback",
  ]) {
    if (!kinds[required]) errors.push(`kind ${required} is missing from config`);
  }
  const ranks = new Set();
  for (const [kind, def] of Object.entries(kinds)) {
    if (!Number.isInteger(def?.priorityRank) || def.priorityRank < 1) {
      errors.push(`kind ${kind}: priorityRank must be a positive integer`);
    } else if (ranks.has(def.priorityRank)) {
      errors.push(`kind ${kind}: duplicate priorityRank ${def.priorityRank}`);
    } else {
      ranks.add(def.priorityRank);
    }
    if (typeof def?.marketing !== "boolean") {
      errors.push(`kind ${kind}: marketing must be boolean`);
    }
    // Transactional delivery must never be reclassified as marketing by
    // a config edit without breaking this validation loudly.
    if (kind === "transactional-delivery" && def?.marketing !== false) {
      errors.push("transactional-delivery must stay non-marketing");
    }
    if (def?.marketing === true && def?.sendGateApplies !== true) {
      errors.push(`kind ${kind}: marketing kinds must respect the send gate`);
    }
  }
  const caps = config.caps ?? {};
  for (const key of [
    "maxMarketingPerRollingDay",
    "minHoursBetweenMarketing",
    "maxMarketingPerRollingWindow",
    "rollingWindowDays",
  ]) {
    if (!Number.isInteger(caps[key]) || caps[key] < 0) {
      errors.push(`caps.${key} must be a non-negative integer`);
    }
  }
  if (caps.maxMarketingPerRollingDay === 0) {
    errors.push("caps.maxMarketingPerRollingDay of 0 would block all marketing");
  }
  if (!Number.isInteger(config.sunset?.silentDays) || config.sunset.silentDays < 1) {
    errors.push("sunset.silentDays must be a positive integer");
  }
  if (!Number.isInteger(config.planUpdateGuard?.days) || config.planUpdateGuard.days < 1) {
    errors.push("planUpdateGuard.days must be a positive integer");
  }
  const gateStatus = config.deliverabilityGate?.status;
  if (gateStatus !== null && gateStatus !== "blocked" && gateStatus !== "verified") {
    errors.push('deliverabilityGate.status must be null, "blocked", or "verified"');
  }
  const lm = config.leadMagnets ?? {};
  if (!Number.isInteger(lm.minimumSample) || lm.minimumSample < 1) {
    errors.push("leadMagnets.minimumSample must be a positive integer");
  }
  const order = lm.variationTestOrder ?? [];
  if (order.join(">") !== "headline>image>subheadline") {
    errors.push("variationTestOrder is decided: headline>image>subheadline");
  }
  const pieceIds = (lm.pieces ?? []).map((p) => p.id);
  if (pieceIds.length !== 7 || new Set(pieceIds).size !== 7) {
    errors.push("leadMagnets.pieces must be exactly seven unique pieces");
  }
  for (const pieceId of pieceIds) {
    const benchmark = lm.pieceBenchmarks?.[pieceId];
    if (
      benchmark !== null &&
      (typeof benchmark !== "number" || benchmark <= 0 || benchmark > 1)
    ) {
      errors.push(`pieceBenchmarks.${pieceId} must be null or a rate in (0,1]`);
    }
  }
  const magnetIds = new Set();
  let liveCount = 0;
  for (const magnet of lm.magnets ?? []) {
    if (!magnet.id || magnetIds.has(magnet.id)) {
      errors.push(`magnet id missing or duplicated: ${magnet.id}`);
    }
    magnetIds.add(magnet.id);
    if (!(lm.magnetStatuses ?? []).includes(magnet.status)) {
      errors.push(`magnet ${magnet.id}: unknown status ${magnet.status}`);
    }
    if (magnet.status === "live") liveCount += 1;
    for (const dimension of order) {
      const variations = magnet.variations?.[dimension];
      if (!Array.isArray(variations) || variations.length < 1) {
        errors.push(`magnet ${magnet.id}: needs a ${dimension} variation slot`);
      }
    }
    // No copy or price may ride in the registry: refs only.
    for (const key of Object.keys(magnet)) {
      if (["copy", "headline", "body", "subject", "price", "priceMinor"].includes(key)) {
        errors.push(`magnet ${magnet.id}: field ${key} is not allowed (refs only)`);
      }
    }
  }
  if (liveCount < 1) errors.push("at least one magnet must be live");
  if (lm.rotation?.mechanism !== null && lm.rotation?.mechanism !== "test-split") {
    errors.push('rotation.mechanism must be null (owed) or a simulated "test-split"');
  }
  return errors;
}
