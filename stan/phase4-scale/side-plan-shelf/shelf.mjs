// Side-plan shelf: catalog rows -> customer/internal view-models.
// Pure logic, preview only. Catalog is caller-supplied data (the draft
// catalog JSON is the source; this module stores no copy, prices, or plans).
// Development phase: content/cues/demos are later seams, so every designed
// row fails closed as not sellable with its seam reasons named.

export const SHELF_CONFIG = Object.freeze({
  // Overlap groups are data: plans that may answer the same problem must not
  // co-sell until the merge/separate decision is recorded as resolved.
  overlapGroups: Object.freeze([
    Object.freeze({ id: "reaching", planIds: Object.freeze(["side-plan-flexibility", "side-plan-overhead-reach", "side-plan-pick-up-floor"]), resolved: false }),
    Object.freeze({ id: "transfers", planIds: Object.freeze(["side-plan-sit-stand", "side-plan-car-bed"]), resolved: false }),
    Object.freeze({ id: "walking-energy", planIds: Object.freeze(["side-plan-walking", "side-plan-energy-mood"]), resolved: false }),
  ]),
  sellableMaturities: Object.freeze(["operating", "proven"]),
  knownApplicabilities: Object.freeze(["launch-required", "post-launch", "parked-until-trigger", "blocked-by-rule", "undecided-merge-or-cut"]),
  // Sellable requires a resolved price from the offer resolver; until a
  // caller supplies one, every plan gates on the price seam.
  priceResolved: false,
});

function overlapGroupFor(planId, config) {
  return config.overlapGroups.find((g) => g.planIds.includes(planId)) ?? null;
}

export function planGateReasons(plan, catalog, config = SHELF_CONFIG) {
  const reasons = [];
  if (!config.knownApplicabilities.includes(plan.applicability))
    reasons.push(`unknown applicability: ${plan.applicability ?? "missing"}`);
  if (plan.applicability === "blocked-by-rule") reasons.push("blocked-by-rule: guarantee test unresolved");
  if (plan.applicability === "undecided-merge-or-cut") reasons.push("undecided-merge-or-cut: existence decision owed");
  if (plan.applicability === "parked-until-trigger") reasons.push("parked-until-trigger");
  if (!plan.problem) reasons.push("problem/copy owed");
  if (!Array.isArray(plan.open_items)) reasons.push("open_items missing: blockers unrecorded");
  if (!config.priceResolved) reasons.push("price resolver seam: no resolved price");
  if (!config.sellableMaturities.includes(plan.maturity))
    reasons.push(`maturity ${plan.maturity}: content/test not shipped`);
  if (!plan.name) reasons.push("customer name owed");
  if (!plan.test?.variables?.length) reasons.push("test owed (rule 12)");
  for (const item of plan.open_items ?? []) reasons.push(`open: ${item.type}`);
  const group = overlapGroupFor(plan.id, config);
  if (group && !group.resolved) {
    const siblings = catalog.filter((p) => p.id !== plan.id && group.planIds.includes(p.id));
    if (siblings.length) reasons.push(`overlap group "${group.id}" merge/separate decision owed`);
  }
  return [...new Set(reasons)];
}

export function shelfView(catalogDoc, config = SHELF_CONFIG) {
  const catalog = catalogDoc?.catalog;
  if (!Array.isArray(catalog)) throw new TypeError("catalogDoc.catalog must be an array");
  const ids = new Set();
  for (const plan of catalog) {
    if (!plan?.id || ids.has(plan.id)) throw new RangeError(`duplicate or missing plan id: ${plan?.id}`);
    ids.add(plan.id);
  }
  const rows = catalog.map((plan) => {
    const gateReasons = planGateReasons(plan, catalog, config);
    return Object.freeze({
      id: plan.id,
      workingName: plan.working_name ?? null, // internal only, never customer copy
      customerName: plan.name ?? null,
      problem: plan.problem ?? null,
      maturity: plan.maturity,
      applicability: plan.applicability,
      testVariables: Object.freeze([...(plan.test?.variables ?? [])]),
      openItemTypes: Object.freeze([...new Set((plan.open_items ?? []).map((o) => o.type))]),
      price: null, // resolver owns prices; shelf never stores one
      sellable: gateReasons.length === 0,
      gateReasons: Object.freeze(gateReasons),
    });
  });
  return Object.freeze({
    totalRows: rows.length,
    sellableCount: rows.filter((r) => r.sellable).length,
    blockedCount: rows.filter((r) => r.applicability === "blocked-by-rule").length,
    // Customer shelf shows only sellable plans; designed/blocked never leak.
    customerShelf: Object.freeze(rows.filter((r) => r.sellable)),
    internalRows: Object.freeze(rows),
  });
}
