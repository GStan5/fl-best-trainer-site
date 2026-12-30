// Smoke tests for the overhaul foundation (Two-Lane Build System, Wave 0).
// Pure data checks — no DB, no network. Run with: npm test (node --test).
// The render check for the new routes is the production build + a live
// fetch of /overhaul and /internal/stub-map on the preview server.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  colors,
  typeLadder,
  typeSizeRem,
  NEVER_LIST,
  COLOR_HEX_STATUS,
  tokenCssVars,
} from "./tokens.ts";
import { overhaulConfig } from "./config.ts";
import { STUB_ITEMS, FENCED_ITEMS } from "./stub-map-data.ts";

test("tokens carry exactly the 12 colours of the usage standard, with its hexes", () => {
  const expected: Record<string, string> = {
    white: "#FFFFFF",
    bone: "#EFE6D2",
    stone: "#6E675C",
    inkBlack: "#1E2A30",
    pastel: "#A9C6D4",
    line: "#8CA6BE",
    slate: "#2E4A5F",
    door: "#40668A",
    gold: "#D9A441",
    rust: "#A34A26",
    sage: "#66795A",
    trueBlack: "#111111",
  };
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(colors).map(([k, v]) => [k, v.hex])
    ),
    expected
  );
  assert.equal(COLOR_HEX_STATUS, "working"); // P-06: working until re-proof
  assert.equal(NEVER_LIST.length, 6); // P-05
});

test("type ladder keeps the locked ratios (Q-12): L1 1.25x, L2 1.1x, L4 = L3, never smaller", () => {
  assert.equal(typeLadder.l1.scale, 1.25);
  assert.equal(typeLadder.l2.scale, 1.1);
  assert.equal(typeLadder.l3.scale, 1.0);
  assert.equal(typeLadder.l4.scale, 1.0);
  assert.equal(typeSizeRem.l4, typeSizeRem.l3);
  assert.equal(typeLadder.l1.weight, 700);
  assert.equal(typeLadder.l2.weight, 700);
});

test("token CSS vars expose every colour, type level, and radius", () => {
  const vars = tokenCssVars();
  for (const name of Object.keys(colors)) {
    const kebab = name.replace(/([A-Z])/g, "-$1").toLowerCase();
    assert.ok(vars[`--fl-color-${kebab}`], `missing --fl-color-${kebab}`);
  }
  for (const lvl of ["l1", "l2", "l3", "l4"]) {
    assert.ok(vars[`--fl-type-${lvl}`], `missing --fl-type-${lvl}`);
  }
  assert.ok(vars["--fl-radius-lg"]);
  assert.ok(vars["--fl-content-max"]);
});

test("config carries the decided values (F-06, A-16, A-12, D-01)", () => {
  assert.equal(overhaulConfig.counter.clientHours, 845);
  assert.match(overhaulConfig.counter.clientHoursSource, /PR-20/);
  assert.equal(overhaulConfig.deliveryCost.onlinePerCustomer, 1);
  assert.equal(overhaulConfig.deliveryCost.classPerPersonSession, 20);
  assert.equal(overhaulConfig.deliveryCost.writtenFixPerFix, 25);
  assert.equal(overhaulConfig.flagship.startDate, null);
  assert.equal(overhaulConfig.flagship.cap, null);
  assert.equal(overhaulConfig.membership.tierNames.core, "Keep Showing Up");
  assert.equal(overhaulConfig.membership.tierNames.top, "Never Miss a Block");
  assert.equal(overhaulConfig.membership.tierNames.founding, "Founding Member");
});

test("stub map lists the inventory's STUB and FENCED rows, each with an unlock", () => {
  assert.equal(STUB_ITEMS.length, 66);
  assert.equal(FENCED_ITEMS.length, 60);
  const all = [...STUB_ITEMS, ...FENCED_ITEMS];
  const ids = new Set(all.map((i) => i.id));
  assert.equal(ids.size, all.length, "no duplicate rows");
  for (const item of all) {
    assert.ok(item.decision.length > 0, `${item.id} has a decision`);
    assert.ok(item.unlocks.length > 0, `${item.id} names what unlocks it`);
  }
  // Spot-check the rows whose unlocks are stated in the plan itself.
  const byId = new Map(all.map((i) => [i.id, i]));
  assert.match(byId.get("Q-07")!.unlocks, /Plúr capture/);
  assert.match(byId.get("A-02")!.unlocks, /stacking ceiling/);
  assert.match(byId.get("N-10")!.unlocks, /charity gate/);
  assert.match(byId.get("C-19")!.unlocks, /ships with its test/);
});

import { GALLERY_ELEMENTS, homeCopy } from "./gallery.ts";
import * as fs from "node:fs";

test("gallery registry: every element is named, zoned, and carries its graduation page (DDA fences)", () => {
  const ids = new Set(GALLERY_ELEMENTS.map((e) => e.id));
  assert.equal(ids.size, GALLERY_ELEMENTS.length, "no duplicate elements");
  for (const el of GALLERY_ELEMENTS) {
    assert.ok(el.name.length > 0, `${el.id} has a name`);
    assert.ok(el.graduatesTo.length > 0, `${el.id} names its real page`);
    assert.ok(el.states.length > 0, `${el.id} lists its states`);
    assert.ok(fs.existsSync(new URL(`../../${el.component}`, import.meta.url)), `${el.id} component file exists: ${el.component}`);
    if (el.selling) assert.equal(el.lane, "showcase", `${el.id}: selling pieces always prove on the showcase (Q3)`);
  }
});

test("element-zone copy carries no self-referential words (DDA F2)", () => {
  const values: string[] = [];
  const collect = (v: unknown) => {
    if (typeof v === "string") values.push(v);
    else if (Array.isArray(v)) v.forEach(collect);
    else if (v && typeof v === "object") Object.values(v).forEach(collect);
  };
  collect(homeCopy);
  const copy = values.join(" ").toLowerCase();
  for (const phrase of overhaulConfig.pageRules.selfRefWords) {
    assert.ok(!copy.includes(phrase), `home copy must not contain "${phrase}"`);
  }
});

test("the retired rope badge appears in no overhaul page or component (Gavin, 2026-12-30)", () => {
  const roots = ["pages/overhaul", "components/overhaul"];
  const files: string[] = [];
  const walk = (rel: string) => {
    for (const e of fs.readdirSync(new URL(`../../${rel}`, import.meta.url), { withFileTypes: true })) {
      const p = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(p);
      else if (/\.(ts|tsx)$/.test(e.name)) files.push(p);
    }
  };
  roots.forEach(walk);
  assert.ok(files.length > 0);
  for (const f of files) {
    const src = fs.readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
    assert.ok(!/badge-(winner|reversed|onecolour|mark)/.test(src), `${f} still references the retired badge`);
  }
});
