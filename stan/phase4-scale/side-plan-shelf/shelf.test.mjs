import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shelfView, planGateReasons, SHELF_CONFIG } from "./shelf.mjs";

const designed = (id, extra = {}) => ({
  id, working_name: id, name: null, problem: "p", maturity: "designed",
  applicability: "launch-required", test: { variables: ["x_count"] },
  open_items: [{ type: "gavin_material", item: "cues" }, { type: "legal_review", item: "terms" }],
  ...extra,
});
const shipped = (id, extra = {}) => designed(id, {
  name: "Named", maturity: "operating", open_items: [], ...extra,
});

test("designed rows never sell and never reach customer shelf", () => {
  const v = shelfView({ catalog: [designed("side-plan-grip")] });
  assert.equal(v.sellableCount, 0);
  assert.equal(v.customerShelf.length, 0);
  assert.match(v.internalRows[0].gateReasons.join(" "), /maturity designed/);
  assert.equal(v.internalRows[0].price, null);
});

test("blocked-by-rule is gated even if otherwise shipped", () => {
  const v = shelfView({ catalog: [shipped("side-plan-energy-mood", { applicability: "blocked-by-rule" })] });
  assert.equal(v.sellableCount, 0);
  assert.equal(v.blockedCount, 1);
});

test("overlap group members cannot co-sell until resolved", () => {
  const cat = [shipped("side-plan-flexibility"), shipped("side-plan-overhead-reach")];
  assert.equal(shelfView({ catalog: cat }).sellableCount, 0);
  const resolved = { ...SHELF_CONFIG, priceResolved: true, overlapGroups: SHELF_CONFIG.overlapGroups.map((g) => ({ ...g, resolved: true })) };
  assert.equal(shelfView({ catalog: cat }, resolved).sellableCount, 2);
});

test("missing test or name fails closed", () => {
  assert.ok(planGateReasons(shipped("a", { test: { variables: [] } }), []).some((r) => r.includes("rule 12")));
  assert.ok(planGateReasons(shipped("a", { name: null }), []).some((r) => r.includes("name owed")));
});

test("duplicate ids throw; non-catalog throws", () => {
  assert.throws(() => shelfView({ catalog: [designed("a"), designed("a")] }), /duplicate/);
  assert.throws(() => shelfView({}), /array/);
});

test("real draft catalog: 12 rows, 0 sellable, 1 blocked", () => {
  const path = process.env.SIDE_PLAN_CATALOG;
  if (!path) return; // fixture tests above cover logic; real-catalog run sets env
  const v = shelfView(JSON.parse(readFileSync(path, "utf8")));
  assert.equal(v.totalRows, 12);
  assert.equal(v.sellableCount, 0);
  assert.equal(v.blockedCount, 1);
  assert.equal(v.customerShelf.length, 0);
  for (const row of v.internalRows) assert.ok(row.gateReasons.length > 0, row.id);
});

test("malformed rows fail closed without the validator", () => {
  const cfg = { ...SHELF_CONFIG, priceResolved: true };
  for (const bad of [
    shipped("a", { applicability: "whatever" }),
    shipped("a", { open_items: undefined }),
    shipped("a", { problem: null }),
    shipped("a", { applicability: "undecided-merge-or-cut" }),
  ]) assert.equal(shelfView({ catalog: [bad] }, cfg).sellableCount, 0, JSON.stringify(bad.applicability));
  // No resolved price -> nothing sellable, even a clean shipped row.
  assert.equal(shelfView({ catalog: [shipped("a")] }).sellableCount, 0);
});
