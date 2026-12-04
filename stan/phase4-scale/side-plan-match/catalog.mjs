// Side-plan catalog + problem registry validation and readiness.
//
// The catalog is dynamic data: entries arrive from the caller, never from a
// list hardcoded in logic. A plan is showable/sellable/recommendable only
// when its data says so — status "ready" AND content ready AND its test
// ready (rule 12: a plan without a test does not ship; no plan is sold
// until its content exists). Copy is keys plus a status; a plan whose copy
// is owed may be structured in a view-model but must not render as
// finished copy, and its purpose line (stated before purchase, G77) is a
// required key seam on every entry.

function isNonEmptyString(value) {
  return typeof value === "string" && value.length > 0;
}

export function validateProblems(problems) {
  const errors = [];
  if (!Array.isArray(problems)) {
    return ["problems must be a list"];
  }
  const seen = new Set();
  for (const problem of problems) {
    if (problem === null || typeof problem !== "object" || Array.isArray(problem)) {
      errors.push("every problem must be an object");
      continue;
    }
    if (!isNonEmptyString(problem.id)) {
      errors.push("every problem needs a non-empty id");
      continue;
    }
    if (seen.has(problem.id)) {
      errors.push(`duplicate problem id: ${problem.id}`);
    }
    seen.add(problem.id);
    if (!isNonEmptyString(problem.askCopyKey)) {
      errors.push(`problem ${problem.id}: askCopyKey must be a non-empty copy key`);
    }
    if (problem.copyStatus !== "owed" && problem.copyStatus !== "ready") {
      errors.push(`problem ${problem.id}: copyStatus must be "owed" or "ready"`);
    }
  }
  return errors;
}

export function validateCatalog(catalog, problems) {
  const errors = [];
  if (!Array.isArray(catalog)) {
    return ["catalog must be a list"];
  }
  const problemIds = new Set(
    (Array.isArray(problems) ? problems : [])
      .filter((p) => p && isNonEmptyString(p.id))
      .map((p) => p.id),
  );
  const seen = new Set();
  for (const plan of catalog) {
    if (plan === null || typeof plan !== "object" || Array.isArray(plan)) {
      errors.push("every catalog entry must be an object");
      continue;
    }
    if (!isNonEmptyString(plan.id)) {
      errors.push("every catalog entry needs a non-empty id");
      continue;
    }
    if (seen.has(plan.id)) {
      errors.push(`duplicate catalog id: ${plan.id}`);
    }
    seen.add(plan.id);
    if (
      !Array.isArray(plan.problemIds) ||
      plan.problemIds.length === 0 ||
      plan.problemIds.some((id) => !isNonEmptyString(id))
    ) {
      errors.push(`plan ${plan.id}: problemIds must be a non-empty list of problem ids`);
    } else {
      if (new Set(plan.problemIds).size !== plan.problemIds.length) {
        errors.push(`plan ${plan.id}: problemIds must be unique`);
      }
      for (const problemId of plan.problemIds) {
        if (!problemIds.has(problemId)) {
          errors.push(`plan ${plan.id}: unknown problem id: ${problemId}`);
        }
      }
    }
    if (plan.status !== "draft" && plan.status !== "ready") {
      errors.push(`plan ${plan.id}: status must be "draft" or "ready"`);
    }
    if (typeof plan.contentReady !== "boolean") {
      errors.push(`plan ${plan.id}: contentReady must be a boolean`);
    }
    if (typeof plan.testReady !== "boolean") {
      errors.push(`plan ${plan.id}: testReady must be a boolean`);
    }
    if (!isNonEmptyString(plan.copyKey)) {
      errors.push(`plan ${plan.id}: copyKey must be a non-empty copy key`);
    }
    if (!isNonEmptyString(plan.purposeCopyKey)) {
      errors.push(`plan ${plan.id}: purposeCopyKey must be a non-empty copy key`);
    }
    if (plan.copyStatus !== "owed" && plan.copyStatus !== "ready") {
      errors.push(`plan ${plan.id}: copyStatus must be "owed" or "ready"`);
    }
    if (
      plan.priority !== undefined &&
      (!Number.isSafeInteger(plan.priority) || plan.priority < 0)
    ) {
      errors.push(`plan ${plan.id}: priority must be a non-negative safe integer`);
    }
  }
  return errors;
}

export function requireValidCatalog(catalog, problems) {
  const errors = [...validateProblems(problems), ...validateCatalog(catalog, problems)];
  if (errors.length > 0) {
    throw new RangeError(`invalid side-plan catalog: ${errors.join("; ")}`);
  }
}

// Readiness is data, all three legs required. Anything else — draft, no
// content, no test — is invisible to matching, pricing, and recommendation.
export function isPlanReady(plan) {
  return plan.status === "ready" && plan.contentReady === true && plan.testReady === true;
}

// Deterministic catalog ordering: explicit priority first (lower first),
// then catalog position. Ordering is data, not a code preference.
export function catalogOrder(catalog) {
  return catalog
    .map((plan, index) => ({ plan, index }))
    .sort((a, b) => {
      const priorityA = a.plan.priority ?? Number.MAX_SAFE_INTEGER;
      const priorityB = b.plan.priority ?? Number.MAX_SAFE_INTEGER;
      return priorityA - priorityB || a.index - b.index;
    })
    .map(({ plan }) => plan);
}

// Structured view of a plan. Carries copy keys and their status only; the
// caller renders finished copy only when renderableAsFinishedCopy is true.
export function planView(plan) {
  return {
    planId: plan.id,
    problemIds: [...plan.problemIds],
    copyKey: plan.copyKey,
    purposeCopyKey: plan.purposeCopyKey,
    copyStatus: plan.copyStatus,
    renderableAsFinishedCopy: plan.copyStatus === "ready",
  };
}

export function validateOwnedPlanIds(ownedPlanIds) {
  if (ownedPlanIds === undefined) return [];
  if (
    !Array.isArray(ownedPlanIds) ||
    ownedPlanIds.some((id) => !isNonEmptyString(id))
  ) {
    throw new TypeError("ownedPlanIds must be a list of plan ids");
  }
  return [...new Set(ownedPlanIds)];
}
