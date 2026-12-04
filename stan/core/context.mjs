// Stan Core: business-state context and the frontend visual gate.
//
// Every proposal is judged against the state the business is
// actually in, recorded in the profile: development stage,
// customers, revenue, live surfaces, constraints, and capacity.
// Later-stage machinery proposed ahead of its evidence is deferred,
// not built. Every frontend proposal is also judged on how it
// looks, at every screen size: works-but-looks-worse, or right on
// one size and broken on another, is a failing finding.

/** Development stages, earliest first. Order is the ranking. */
export const BUSINESS_STAGES = Object.freeze([
  "idea",
  "development",
  "pre-launch",
  "launched",
  "growth",
  "scale",
]);

/** Screen classes every frontend change must be evidenced on. */
export const SCREEN_CLASSES = Object.freeze([
  "phone",
  "tablet",
  "desktop",
  "wide",
]);

/** Visual dimensions judged on every frontend proposal. */
export const VISUAL_DIMENSIONS = Object.freeze([
  "layout",
  "spacing",
  "hierarchy",
  "typography",
  "color-contrast",
  "imagery",
  "polish",
  "accessibility",
]);

/** Per-dimension verdicts. Worse or broken fails the gate. */
export const VISUAL_VERDICTS = Object.freeze([
  "improved",
  "unchanged",
  "worse",
  "broken",
  "not-applicable",
]);

import { daysBetween, isValidIsoDate, todayIsoDate } from "./dates.mjs";

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function checkExactKeys(obj, allowed, path, problems) {
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) problems.push(`${path}: unknown field: ${key}`);
  }
  for (const key of allowed) {
    if (!(key in obj)) problems.push(`${path}: missing field: ${key}`);
  }
}

function checkStringArray(value, path, problems) {
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string" || v.trim().length === 0)) {
    problems.push(`${path} must be an array of non-empty strings`);
  }
}

function checkNonNegativeNumber(value, path, problems) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    problems.push(`${path} must be a non-negative number`);
  }
}

/**
 * Validate a profile business-context record. Returns problems;
 * an empty list means valid. Counts are dated evidence, never
 * inferred: unknown values are recorded as null, not zero.
 * @param {unknown} context
 * @returns {string[]}
 */
export function validateBusinessContext(context) {
  const problems = [];
  if (!isPlainObject(context)) return ["business_context must be an object"];
  checkExactKeys(
    context,
    [
      "development_stage",
      "paying_customers",
      "revenue_amount",
      "live_surfaces",
      "constraints",
      "capacity",
      "evidence_date",
    ],
    "business_context",
    problems,
  );
  if (!BUSINESS_STAGES.includes(context.development_stage)) {
    problems.push(
      `business_context.development_stage must be one of: ${BUSINESS_STAGES.join(", ")}`,
    );
  }
  for (const field of ["paying_customers", "revenue_amount"]) {
    if (context[field] !== null) {
      checkNonNegativeNumber(context[field], `business_context.${field}`, problems);
    }
  }
  if (context.live_surfaces !== null) {
    checkStringArray(context.live_surfaces, "business_context.live_surfaces", problems);
  }
  checkStringArray(context.constraints, "business_context.constraints", problems);
  if (!isPlainObject(context.capacity)) {
    problems.push("business_context.capacity must be an object");
  } else {
    checkExactKeys(
      context.capacity,
      ["human_hours_per_week", "notes"],
      "business_context.capacity",
      problems,
    );
    if (typeof context.capacity.human_hours_per_week === "number" && context.capacity.human_hours_per_week > 168) {
      problems.push("business_context.capacity.human_hours_per_week cannot exceed 168");
    }
    if (context.capacity.human_hours_per_week !== null) {
      checkNonNegativeNumber(
        context.capacity.human_hours_per_week,
        "business_context.capacity.human_hours_per_week",
        problems,
      );
    }
    checkStringArray(context.capacity.notes, "business_context.capacity.notes", problems);
  }
  if (!isValidIsoDate(context.evidence_date)) {
    problems.push("business_context.evidence_date must be a valid ISO calendar date (YYYY-MM-DD)");
  } else if (context.evidence_date > todayIsoDate()) {
    problems.push("business_context.evidence_date must not be in the future");
  } else if (daysBetween(context.evidence_date, todayIsoDate()) > 366) {
    problems.push("business_context.evidence_date is stale: older than 366 days");
  }
  if (context.paying_customers !== null && !Number.isInteger(context.paying_customers)) {
    problems.push("business_context.paying_customers must be an integer or null");
  }
  return problems;
}

/**
 * Judge one proposal against business state and, when it touches
 * the frontend, against the visual gate at every screen size.
 *
 * Proposal shape:
 * {
 *   id, touches_frontend, minimum_stage,
 *   requires_paying_customers, requires_live_surface,
 *   visual_evidence: { [screen]: { capture, checks:
 *     { [dimension]: verdict } } },  // frontend only
 *   decision: { upside, downside, probability, reversibility,
 *     ruin_possible, alternatives: [..., "do-nothing"],
 *     consequences: { first, second, third } }
 * }
 *
 * Returns { status, findings } where status is "pass", "fail", or
 * "deferred" (right idea, wrong stage: parked until the business
 * state reaches it, never built ahead of evidence).
 * @param {object} proposal
 * @param {object} context validated business context
 */
export function evaluateProposal(proposal, context) {
  const findings = [];
  const contextProblems = validateBusinessContext(context);
  if (contextProblems.length > 0) {
    return { status: "fail", findings: contextProblems };
  }
  if (!isPlainObject(proposal)) {
    return { status: "fail", findings: ["proposal must be an object"] };
  }

  for (const key of Object.keys(proposal)) {
    if (!["id", "touches_frontend", "minimum_stage", "requires_paying_customers", "requires_live_surface", "visual_evidence", "decision"].includes(key)) {
      findings.push(`proposal: unknown field: ${key}`);
    }
  }
  // Business-state fit: stage, customers, live surface.
  let deferred = false;
  const stageIndex = BUSINESS_STAGES.indexOf(context.development_stage);
  const minimumIndex = BUSINESS_STAGES.indexOf(proposal.minimum_stage);
  if (minimumIndex === -1) {
    findings.push(
      `proposal.minimum_stage must be one of: ${BUSINESS_STAGES.join(", ")}`,
    );
  } else if (minimumIndex > stageIndex) {
    deferred = true;
    findings.push(
      `deferred: needs stage ${proposal.minimum_stage}, business is at ${context.development_stage}`,
    );
  }
  for (const field of ["touches_frontend", "requires_paying_customers", "requires_live_surface"]) {
    if (typeof proposal[field] !== "boolean") {
      findings.push(`proposal.${field} must be true or false`);
    }
  }
  if (proposal.requires_paying_customers === true) {
    if (context.paying_customers === null) {
      findings.push("paying customer count is unknown; record dated evidence first");
    } else if (context.paying_customers === 0) {
      deferred = true;
      findings.push("deferred: needs paying customers, business has none yet");
    }
  }
  if (proposal.requires_live_surface === true && context.live_surfaces === null) {
    findings.push("live surfaces are unknown; record dated evidence first");
  } else if (
    proposal.requires_live_surface === true &&
    context.live_surfaces.length === 0
  ) {
    deferred = true;
    findings.push("deferred: needs a live surface, business has none yet");
  }

  // Visual gate: frontend proposals need capture evidence and a
  // verdict on every dimension at every screen size.
  if (proposal.touches_frontend === true) {
    const evidence = proposal.visual_evidence;
    if (!isPlainObject(evidence)) {
      findings.push("frontend proposal needs visual_evidence for every screen size");
    } else {
      const captures = SCREEN_CLASSES.map((screen) => evidence[screen]?.capture);
      if (
        captures.every((capture) => typeof capture === "string" && capture.trim().length > 0) &&
        new Set(captures.map((capture) => capture.trim())).size !== captures.length
      ) {
        findings.push("visual evidence captures must be distinct for every screen size");
      }
      for (const screen of SCREEN_CLASSES) {
        const entry = evidence[screen];
        if (!isPlainObject(entry)) {
          findings.push(`visual evidence missing for ${screen}`);
          continue;
        }
        if (typeof entry.capture !== "string" || entry.capture.trim().length === 0) {
          findings.push(`visual evidence for ${screen} needs a capture reference`);
        }
        if (!isPlainObject(entry.checks)) {
          findings.push(`visual checks missing for ${screen}`);
          continue;
        }
        for (const dimension of VISUAL_DIMENSIONS) {
          if (entry.checks[dimension] === "not-applicable") {
            findings.push(
              `visual checks for ${screen} ${dimension} cannot be not-applicable`,
            );
          }
        }
        for (const dimension of VISUAL_DIMENSIONS) {
          const verdict = entry.checks[dimension];
          if (!VISUAL_VERDICTS.includes(verdict)) {
            findings.push(
              `${screen} ${dimension}: verdict must be one of: ${VISUAL_VERDICTS.join(", ")}`,
            );
          } else if (verdict === "worse" || verdict === "broken") {
            findings.push(
              `${screen} ${dimension}: ${verdict} — works-but-looks-worse or broken at one size fails`,
            );
          }
        }
      }
    }
  }

  // Decision quality: a plausible ruin outcome fails at any
  // probability; alternatives include do-nothing; second- and
  // third-order consequences are named before building.
  if (proposal.decision === undefined) {
    findings.push("proposal.decision is required: upside, downside, probability, reversibility, ruin test, alternatives, consequences");
  } else {
    const d = proposal.decision;
    if (!isPlainObject(d)) {
      findings.push("proposal.decision must be an object");
    } else {
      for (const field of ["upside", "downside", "reversibility"]) {
        if (typeof d[field] !== "string" || d[field].trim().length < 3) {
          findings.push(`proposal.decision.${field} must be a substantive string`);
        }
      }
      if (typeof d.probability !== "number" || !Number.isFinite(d.probability) || d.probability < 0 || d.probability > 1) {
        findings.push("proposal.decision.probability must be a number from 0 to 1");
      }
      if (d.ruin_possible === true) {
        findings.push("ruin outcome possible: redesign or cap the downside first, at any probability");
      } else if (d.ruin_possible !== false) {
        findings.push("proposal.decision.ruin_possible must be true or false");
      }
      if (!Array.isArray(d.alternatives) || d.alternatives.length < 2 ||
          d.alternatives.some((a) => typeof a !== "string" || a.trim().length === 0) ||
          new Set(d.alternatives.map((a) => typeof a === "string" ? a.trim().toLowerCase() : a)).size !== d.alternatives.length ||
          !d.alternatives.includes("do-nothing")) {
        findings.push("proposal.decision.alternatives must compare at least two alternatives including do-nothing");
      }
      if (typeof d.builder_role !== "string" || d.builder_role.trim().length === 0 ||
          typeof d.checker_role !== "string" || d.checker_role.trim().length === 0) {
        findings.push("proposal.decision.builder_role and checker_role must be named");
      } else if (d.builder_role.trim().toLowerCase() === d.checker_role.trim().toLowerCase()) {
        findings.push("checker is never the builder: builder_role and checker_role must differ");
      }
      if (!isPlainObject(d.consequences)) {
        findings.push("proposal.decision.consequences must name first, second, and third order");
      } else {
        for (const order of ["first", "second", "third"]) {
          if (typeof d.consequences[order] !== "string" || d.consequences[order].trim().length < 3) {
            findings.push(`proposal.decision.consequences.${order} must be a non-empty string`);
          }
        }
      }
    }
  }

  const hardFailures = findings.filter((f) => !f.startsWith("deferred:"));
  if (hardFailures.length > 0) return { status: "fail", findings };
  if (deferred) return { status: "deferred", findings };
  return { status: "pass", findings };
}
