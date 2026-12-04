// Lead-magnet registry — pure logic, preview only.
//
// One place to see every magnet: magnet + delivery method + headline /
// sub-headline / image variation slots (opaque refs only, content is a
// later seam), the seven pieces, and the four numbers. The deciding
// metric is lead -> buyer rate; opt-ins and page conversion are
// directional only. Nothing is judged under the minimum sample, one
// variable is tested at a time in the decided order
// headline > image > sub-headline, rotation is by test not preference
// (mechanism owed, shipped null), and the monthly review keeps /
// improves the weakest piece / cuts — with the cut threshold and piece
// benchmarks owed, so those judgements stay gated instead of guessed.
// Blank metrics stay null, never a fake zero.

import { validateEmailLeadConfig } from "./config.mjs";
import {
  isPlainObject,
  optionalCount,
  requireId,
  strictKeys,
  triState,
} from "./validation.mjs";

function assertConfig(config) {
  const errors = validateEmailLeadConfig(config);
  if (errors.length > 0) {
    throw new TypeError(`invalid config: ${errors.join("; ")}`);
  }
}

function findMagnet(config, magnetId) {
  const magnet = config.leadMagnets.magnets.find((m) => m.id === magnetId);
  if (!magnet) throw new TypeError(`unknown magnetId "${magnetId}"`);
  return magnet;
}

export function listMagnets(config) {
  assertConfig(config);
  const magnets = config.leadMagnets.magnets.map((m) => ({
    id: m.id,
    status: m.status,
    deliveryMethod: m.deliveryMethod,
    entryAfter: m.entryAfter,
    capturePoint: m.capturePoint,
    sourceValue: m.sourceValue,
    variationCounts: Object.fromEntries(
      config.leadMagnets.variationTestOrder.map((dimension) => [
        dimension,
        m.variations[dimension].length,
      ]),
    ),
    contentSeams: config.leadMagnets.variationTestOrder.filter((dimension) =>
      m.variations[dimension].some(
        (v) => (v.copyRef ?? v.assetRef ?? null) === null,
      ),
    ),
  }));
  return {
    previewOnly: true,
    live: false,
    claimMade: false,
    magnets,
    liveCount: magnets.filter((m) => m.status === "live").length,
    adoptedNotLiveCount: magnets.filter((m) => m.status === "adopted-not-live")
      .length,
    decidingMetric: config.leadMagnets.decidingMetric,
    minimumSample: config.leadMagnets.minimumSample,
    variationTestOrder: [...config.leadMagnets.variationTestOrder],
  };
}

// Registration seam: validate a candidate magnet against the schema
// without mutating the registry. Standing rule: no new magnet until
// the existing ones are measured (caller asserts that fact; blank
// gates). A candidate may not claim live status in this slice.
export function validateMagnetRegistration(config, candidate, facts = {}) {
  assertConfig(config);
  strictKeys(facts, ["existingMagnetsMeasured"], "facts");
  const errors = [];
  if (!isPlainObject(candidate)) return { ok: false, errors: ["candidate-not-object"] };
  const allowed = [
    "id",
    "status",
    "deliveryMethod",
    "sourceValue",
    "entryAfter",
    "capturePoint",
    "variations",
  ];
  for (const key of Object.keys(candidate)) {
    if (!allowed.includes(key)) errors.push(`unknown-key-${key}`);
  }
  if (typeof candidate.id !== "string" || candidate.id.trim() === "") {
    errors.push("id-missing");
  } else if (config.leadMagnets.magnets.some((m) => m.id === candidate.id)) {
    errors.push("id-already-registered");
  }
  if (!config.leadMagnets.magnetStatuses.includes(candidate.status)) {
    errors.push("status-unknown");
  }
  if (candidate.status === "live") {
    errors.push("live-status-not-grantable-in-preview-slice");
  }
  if (
    typeof candidate.deliveryMethod !== "string" ||
    candidate.deliveryMethod.trim() === ""
  ) {
    errors.push("delivery-method-missing");
  }
  for (const dimension of config.leadMagnets.variationTestOrder) {
    const variations = candidate.variations?.[dimension];
    if (!Array.isArray(variations) || variations.length < 1) {
      errors.push(`variation-slot-missing-${dimension}`);
      continue;
    }
    for (const variation of variations) {
      if (!isPlainObject(variation) || typeof variation.id !== "string") {
        errors.push(`variation-id-missing-${dimension}`);
        continue;
      }
      for (const key of Object.keys(variation)) {
        if (!["id", "copyRef", "assetRef"].includes(key)) {
          errors.push(`variation-field-not-allowed-${key}`);
        }
      }
    }
  }
  const measured = triState(
    facts.existingMagnetsMeasured,
    "facts.existingMagnetsMeasured",
  );
  if (measured === null) errors.push("existing-magnets-measured-blank-gated");
  if (measured === false) {
    errors.push("do-not-add-magnet-until-existing-measured");
  }
  return { ok: errors.length === 0, errors, previewOnly: true, live: false };
}

const rate = (numerator, denominator) =>
  numerator === null || denominator === null || denominator === 0
    ? null
    : numerator / denominator;

// The four numbers for one magnet. Any number the caller cannot
// supply stays null (blank), never zero.
export function fourNumbers(config, magnetId, metrics = {}) {
  assertConfig(config);
  const magnet = findMagnet(config, magnetId);
  strictKeys(
    metrics,
    ["optIns", "emailEngagement", "leads", "buyers", "subscriberState"],
    "metrics",
  );
  const optIns = optionalCount(metrics.optIns, "metrics.optIns");
  const leads = optionalCount(metrics.leads, "metrics.leads");
  const buyers = optionalCount(metrics.buyers, "metrics.buyers");
  if (leads !== null && buyers !== null && buyers > leads) {
    throw new TypeError("metrics.buyers cannot exceed metrics.leads");
  }
  let emailEngagement = null;
  if (metrics.emailEngagement !== undefined && metrics.emailEngagement !== null) {
    strictKeys(metrics.emailEngagement, ["opens", "clicks"], "metrics.emailEngagement");
    emailEngagement = {
      opens: optionalCount(metrics.emailEngagement.opens, "opens"),
      clicks: optionalCount(metrics.emailEngagement.clicks, "clicks"),
      // Clicks are the decision-grade signal; opens are approximate.
      primarySignal: "clicks",
    };
  }
  let subscriberState = null;
  if (metrics.subscriberState !== undefined && metrics.subscriberState !== null) {
    strictKeys(
      metrics.subscriberState,
      ["active", "unsubscribed", "suppressed"],
      "metrics.subscriberState",
    );
    subscriberState = {
      active: optionalCount(metrics.subscriberState.active, "active"),
      unsubscribed: optionalCount(
        metrics.subscriberState.unsubscribed,
        "unsubscribed",
      ),
      suppressed: optionalCount(metrics.subscriberState.suppressed, "suppressed"),
    };
  }
  const leadToBuyerRate = rate(buyers, leads);
  const sampleSufficient =
    leads === null ? null : leads >= config.leadMagnets.minimumSample;
  return {
    magnetId: magnet.id,
    status: magnet.status,
    optIns,
    emailEngagement,
    leadToBuyer: { leads, buyers, rate: leadToBuyerRate },
    subscriberState,
    decidingMetric: config.leadMagnets.decidingMetric,
    minimumSample: config.leadMagnets.minimumSample,
    sampleSufficient,
    judgement:
      leads === null
        ? "gated-blank"
        : sampleSufficient
          ? "judgeable-by-lead-to-buyer-rate"
          : "insufficient-sample-do-not-judge",
  };
}

// Seven-piece scoring. Piece metrics arrive as numerator/denominator
// or null (tracking owed). Weakest piece is rankable only against
// per-piece benchmarks; with benchmarks null it stays gated.
export function scorePieces(config, magnetId, pieceMetrics = {}) {
  assertConfig(config);
  findMagnet(config, magnetId);
  const pieceIds = config.leadMagnets.pieces.map((p) => p.id);
  strictKeys(pieceMetrics, pieceIds, "pieceMetrics");
  const pieces = config.leadMagnets.pieces.map((piece) => {
    const raw = pieceMetrics[piece.id];
    let numerator = null;
    let denominator = null;
    if (raw !== undefined && raw !== null) {
      strictKeys(raw, ["numerator", "denominator"], `pieceMetrics.${piece.id}`);
      numerator = optionalCount(raw.numerator, `${piece.id}.numerator`);
      denominator = optionalCount(raw.denominator, `${piece.id}.denominator`);
      if (
        numerator !== null &&
        denominator !== null &&
        numerator > denominator
      ) {
        throw new TypeError(`pieceMetrics.${piece.id}: numerator exceeds denominator`);
      }
    }
    const pieceRate = rate(numerator, denominator);
    const benchmark = config.leadMagnets.pieceBenchmarks[piece.id];
    return {
      pieceId: piece.id,
      metric: piece.metric,
      tracking: piece.tracking,
      numerator,
      denominator,
      rate: pieceRate,
      benchmark,
      // Shortfall ratio: below 1 means under benchmark. Null when the
      // rate or the benchmark is blank.
      benchmarkRatio:
        pieceRate === null || benchmark === null ? null : pieceRate / benchmark,
      sampleSufficient:
        denominator === null
          ? null
          : denominator >= config.leadMagnets.minimumSample,
    };
  });
  const rankable = pieces.filter(
    (p) => p.benchmarkRatio !== null && p.sampleSufficient === true,
  );
  const weakest =
    rankable.length === 0
      ? null
      : [...rankable].sort(
          (a, b) =>
            a.benchmarkRatio - b.benchmarkRatio ||
            (a.pieceId < b.pieceId ? -1 : 1),
        )[0];
  return {
    magnetId,
    pieces,
    weakestPieceId: weakest ? weakest.pieceId : null,
    weakestPieceJudgement: weakest
      ? "weakest-by-benchmark-shortfall"
      : config.leadMagnets.pieces.some(
            (p) => config.leadMagnets.pieceBenchmarks[p.id] === null,
          )
        ? "gated-piece-benchmarks-owed"
        : "insufficient-sample-do-not-judge",
  };
}

// Single-dot discipline: a variation test changes exactly one
// dimension, and dimensions are tested in the decided order.
export function nextVariationTest(config, magnetId, facts = {}) {
  assertConfig(config);
  findMagnet(config, magnetId);
  strictKeys(facts, ["completedDimensions"], "facts");
  const completed = facts.completedDimensions ?? [];
  if (!Array.isArray(completed)) {
    throw new TypeError("facts.completedDimensions must be an array");
  }
  for (const dimension of completed) {
    if (!config.leadMagnets.variationTestOrder.includes(dimension)) {
      throw new TypeError(`unknown variation dimension "${dimension}"`);
    }
  }
  const next = config.leadMagnets.variationTestOrder.find(
    (dimension) => !completed.includes(dimension),
  );
  return {
    magnetId,
    nextDimension: next ?? null,
    order: [...config.leadMagnets.variationTestOrder],
    singleVariableAtATime: config.leadMagnets.singleVariableAtATime,
    minimumSamplePerVariation: config.leadMagnets.minimumSample,
  };
}

export function validateVariationTest(config, test) {
  assertConfig(config);
  strictKeys(test, ["magnetId", "dimensions", "variationIds"], "test");
  findMagnet(config, requireId(test.magnetId, "test.magnetId"));
  const errors = [];
  if (!Array.isArray(test.dimensions) || test.dimensions.length !== 1) {
    errors.push("single-dot-exactly-one-dimension");
  } else if (!config.leadMagnets.variationTestOrder.includes(test.dimensions[0])) {
    errors.push("dimension-unknown");
  }
  if (!Array.isArray(test.variationIds) || test.variationIds.length < 2) {
    errors.push("test-needs-at-least-two-variations");
  }
  return { ok: errors.length === 0, errors };
}

// Judge a variation test by the deciding metric only. Opt-in / page
// conversion movement is reported as directional and never crowns a
// winner. Under the minimum sample per variation: no judgement.
export function judgeVariationTest(config, input) {
  assertConfig(config);
  strictKeys(input, ["magnetId", "dimension", "variations"], "input");
  findMagnet(config, requireId(input.magnetId, "input.magnetId"));
  if (!config.leadMagnets.variationTestOrder.includes(input.dimension)) {
    throw new TypeError(`unknown variation dimension "${input.dimension}"`);
  }
  if (!Array.isArray(input.variations) || input.variations.length < 2) {
    throw new TypeError("input.variations needs at least two variations");
  }
  const variations = input.variations.map((raw, index) => {
    strictKeys(
      raw,
      ["variationId", "leads", "buyers", "optIns", "pageViews"],
      `input.variations[${index}]`,
    );
    const leads = optionalCount(raw.leads, "leads");
    const buyers = optionalCount(raw.buyers, "buyers");
    if (leads !== null && buyers !== null && buyers > leads) {
      throw new TypeError("buyers cannot exceed leads");
    }
    return {
      variationId: requireId(raw.variationId, "variationId"),
      leads,
      buyers,
      leadToBuyerRate: rate(buyers, leads),
      directionalOptInRate: rate(
        optionalCount(raw.optIns, "optIns"),
        optionalCount(raw.pageViews, "pageViews"),
      ),
      sampleSufficient:
        leads === null ? null : leads >= config.leadMagnets.minimumSample,
    };
  });
  if (new Set(variations.map((v) => v.variationId)).size !== variations.length) {
    throw new TypeError("input.variations: duplicate variationId");
  }
  const judgeable = variations.every(
    (v) => v.sampleSufficient === true && v.leadToBuyerRate !== null,
  );
  let winnerVariationId = null;
  let judgement = "insufficient-sample-do-not-judge";
  if (variations.some((v) => v.leads === null || v.buyers === null)) {
    judgement = "gated-blank";
  } else if (judgeable) {
    const sorted = [...variations].sort(
      (a, b) =>
        b.leadToBuyerRate - a.leadToBuyerRate ||
        (a.variationId < b.variationId ? -1 : 1),
    );
    if (sorted[0].leadToBuyerRate === sorted[1].leadToBuyerRate) {
      judgement = "tie-no-winner";
    } else {
      winnerVariationId = sorted[0].variationId;
      judgement = "winner-by-lead-to-buyer-rate";
    }
  }
  return {
    magnetId: input.magnetId,
    dimension: input.dimension,
    variations,
    winnerVariationId,
    judgement,
    decidingMetric: config.leadMagnets.decidingMetric,
  };
}

// Rotation by test, not preference. The mechanism is owed (null), so
// the shipped config returns a gated plan. A caller may simulate a
// "test-split" mechanism in a labelled branch config; only eligible
// (live) magnets may receive front-door share.
export function rotationPlan(config, input = {}) {
  assertConfig(config);
  strictKeys(input, ["sharesBps"], "input");
  const eligible = config.leadMagnets.magnets.filter((m) =>
    config.leadMagnets.rotation.eligibleStatuses.includes(m.status),
  );
  const base = {
    previewOnly: true,
    live: false,
    principle: config.leadMagnets.rotation.principle,
    mechanism: config.leadMagnets.rotation.mechanism,
    eligibleMagnetIds: eligible.map((m) => m.id),
    excluded: config.leadMagnets.magnets
      .filter((m) => !eligible.includes(m))
      .map((m) => ({ magnetId: m.id, status: m.status })),
  };
  if (config.leadMagnets.rotation.mechanism === null) {
    return { ...base, assignment: null, judgement: "gated-rotation-mechanism-owed" };
  }
  const shares = input.sharesBps ?? {};
  if (!isPlainObject(shares)) throw new TypeError("input.sharesBps must be an object");
  let total = 0;
  for (const [magnetId, bps] of Object.entries(shares)) {
    if (!eligible.some((m) => m.id === magnetId)) {
      throw new TypeError(`sharesBps: magnet "${magnetId}" is not rotation-eligible`);
    }
    if (!Number.isInteger(bps) || bps < 0) {
      throw new TypeError("sharesBps values must be non-negative integers");
    }
    total += bps;
  }
  if (total !== config.leadMagnets.rotation.shareTotalBps) {
    throw new TypeError(
      `sharesBps must sum to ${config.leadMagnets.rotation.shareTotalBps}`,
    );
  }
  return {
    ...base,
    assignment: { ...shares },
    judgement: "simulated-test-split-caller-supplied-mechanism",
  };
}

// Monthly review: rank judgeable magnets by lead -> buyer rate, name
// the weakest piece where benchmarks allow, and never cut on rank
// alone while the cut threshold is owed.
export function monthlyReview(config, input = {}) {
  assertConfig(config);
  strictKeys(input, ["metricsByMagnet", "pieceMetricsByMagnet"], "input");
  const metricsByMagnet = input.metricsByMagnet ?? {};
  const pieceMetricsByMagnet = input.pieceMetricsByMagnet ?? {};
  if (!isPlainObject(metricsByMagnet) || !isPlainObject(pieceMetricsByMagnet)) {
    throw new TypeError("monthlyReview inputs must be plain objects");
  }
  for (const key of [
    ...Object.keys(metricsByMagnet),
    ...Object.keys(pieceMetricsByMagnet),
  ]) {
    findMagnet(config, key);
  }
  const rows = config.leadMagnets.magnets.map((magnet) => {
    const numbers = fourNumbers(config, magnet.id, metricsByMagnet[magnet.id] ?? {});
    const pieces = scorePieces(
      config,
      magnet.id,
      pieceMetricsByMagnet[magnet.id] ?? {},
    );
    let action = "no-judgement";
    if (numbers.judgement === "judgeable-by-lead-to-buyer-rate") {
      action = pieces.weakestPieceId
        ? "improve-weakest-piece"
        : "keep-measuring-piece-benchmarks-owed";
    }
    return {
      magnetId: magnet.id,
      status: magnet.status,
      fourNumbers: numbers,
      weakestPieceId: pieces.weakestPieceId,
      weakestPieceJudgement: pieces.weakestPieceJudgement,
      action,
      cutJudgement:
        config.leadMagnets.monthlyReview.cutThresholdLeadToBuyerRate === null
          ? "gated-cut-threshold-owed"
          : "judgeable-against-cut-threshold",
    };
  });
  const judgeable = rows
    .filter((r) => r.fourNumbers.judgement === "judgeable-by-lead-to-buyer-rate")
    .sort(
      (a, b) =>
        b.fourNumbers.leadToBuyer.rate - a.fourNumbers.leadToBuyer.rate ||
        (a.magnetId < b.magnetId ? -1 : 1),
    );
  return {
    previewOnly: true,
    live: false,
    claimMade: false,
    cadence: config.leadMagnets.monthlyReview.cadence,
    decidingMetric: config.leadMagnets.decidingMetric,
    magnets: rows,
    rankingByLeadToBuyerRate: judgeable.map((r) => r.magnetId),
    frontDoorWinnerMagnetId: judgeable.length > 0 ? judgeable[0].magnetId : null,
    // Identifying a winner is not assigning the front door: rotation
    // mechanism is owed, so assignment stays gated/null.
    frontDoorAssignment: null,
    frontDoorAssignmentJudgement:
      config.leadMagnets.rotation.mechanism === null
        ? "gated-rotation-mechanism-owed"
        : "mechanism-supplied-by-caller-config",
  };
}
