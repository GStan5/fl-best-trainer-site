// S3 tests — the minimal membership-cycle surface (build plan §5,
// item 8: the surface criteria 11, 12 and spec §5.4 presuppose and
// the preview did not have). Cycles, tier prices from config, and the
// tenure machinery (Train 12, Get 4 Free) counted from training
// records — never from payments.
// Run: npx tsc lib/purchase-system/*.ts lib/workout-skeleton/*.ts --module commonjs --target es2020 --esModuleInterop --skipLibCheck --outDir /tmp/ps-test-build && node --test /tmp/ps-test-build/purchase-system/membership.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import { membershipTier } from "./config";
import {
  createAccount, createRegistry, iso,
} from "./spine";
import { checkout } from "./resolver";
import {
  materializeCycles, recordWorkedWeeks, startMembership, tenureView,
} from "./membership";
import type { Person, Registry } from "./types";

const T0 = new Date("2026-12-10T15:00:00Z").getTime();
const DAY = 24 * 3600_000;

const member = (r: Registry, email: string, tier: "core" | "top" | "founding", at = T0) => {
  const p = createAccount(r, `acct-${email}`, email, at);
  const m = startMembership(r, p, tier, at);
  return { p, m };
};

const listPurchase = (r: Registry, p: Person, at: number) => {
  p.window = null; p.lock = null; // no entitlement: buys at list
  return checkout(r, p.person_id, "package", "card-1", at).purchase;
};

// ——— Cycles ———

test("cycles are 28 days, sequential, and priced from the config tier rows", () => {
  const r = createRegistry();
  const { m } = member(r, "a@example.com", "core");
  materializeCycles(m, T0 + 70 * DAY);
  assert.equal(m.cycles.length, 3);
  assert.deepEqual(m.cycles.map((c) => c.index), [0, 1, 2]);
  assert.equal(m.cycles[0].starts_at, iso(T0));
  assert.equal(m.cycles[0].ends_at, iso(T0 + 28 * DAY));
  assert.equal(m.cycles[1].starts_at, m.cycles[0].ends_at); // sequential, no gaps
  assert.equal(m.cycles[2].starts_at, iso(T0 + 56 * DAY));
  for (const c of m.cycles) {
    assert.equal(c.tier, "core");
    assert.equal(c.tier_price, 97);
    assert.equal(c.charge_amount, 97);
    assert.equal(c.covered_by, "member");
  }
});

test("tier rows carry the decided prices; top and founding are the premium class", () => {
  assert.equal(membershipTier("core").cycle_price, 97);
  assert.equal(membershipTier("core").premium, false);
  assert.equal(membershipTier("top").cycle_price, 196);
  assert.equal(membershipTier("top").premium, true);
  assert.equal(membershipTier("founding").cycle_price, 92);
  assert.equal(membershipTier("founding").premium, true);
  assert.equal(membershipTier("founding").founding_cap, 20);
  const r = createRegistry();
  const { m } = member(r, "f@example.com", "founding");
  assert.equal(m.cycles[0].charge_amount, 92);
});

// ——— Tenure: Train 12, Get 4 Free ———

test("12 worked weeks bank 4 free weeks; the free cycle is added time and later charges move out", () => {
  const r = createRegistry();
  const { p, m } = member(r, "t@example.com", "top");
  listPurchase(r, p, T0); // the Flagship-ownership gate
  const view = recordWorkedWeeks(r, p, 12, T0 + DAY);
  assert.deepEqual(view, { worked_weeks: 0, free_weeks_banked: 4 });

  materializeCycles(m, T0 + 120 * DAY);
  const free = m.cycles.filter((c) => c.covered_by === "tenure_free");
  assert.equal(free.length, 1);
  assert.equal(free[0].charge_amount, 0);
  assert.equal(m.tenure.free_weeks_banked, 0); // consumed by the cycle

  // The shift, observed: the THIRD paid cycle starts one cycle later
  // than it does for an identical member who earned nothing.
  const r2 = createRegistry();
  const control = member(r2, "c@example.com", "top");
  listPurchase(r2, control.p, T0);
  materializeCycles(control.m, T0 + 120 * DAY);
  const paidStarts = (mm: typeof m) => mm.cycles.filter((c) => c.covered_by === "member").map((c) => c.starts_at);
  assert.equal(paidStarts(m)[2], iso(T0 + 84 * DAY));
  assert.equal(paidStarts(control.m)[2], iso(T0 + 56 * DAY));
});

test("tenure payout gates: weeks count without premium tier or Flagship ownership, but do not bank", () => {
  const r = createRegistry();
  const core = member(r, "core@example.com", "core"); // no flagship, not premium
  listPurchase(r, core.p, T0); // owns Flagship, but tier is not premium
  assert.deepEqual(recordWorkedWeeks(r, core.p, 12, T0 + DAY), { worked_weeks: 12, free_weeks_banked: 0 });

  const r2 = createRegistry();
  const top = member(r2, "top@example.com", "top"); // premium, but no Flagship
  assert.deepEqual(recordWorkedWeeks(r2, top.p, 12, T0 + DAY), { worked_weeks: 12, free_weeks_banked: 0 });
});

test("banked free weeks insert into already-materialized cycles, shifting every later charge", () => {
  const r = createRegistry();
  const { p, m } = member(r, "i@example.com", "top");
  listPurchase(r, p, T0);
  materializeCycles(m, T0 + 120 * DAY); // five member-paid cycles on record
  assert.equal(m.cycles.length, 5);
  assert.equal(m.cycles[1].starts_at, iso(T0 + 28 * DAY));

  recordWorkedWeeks(r, p, 12, T0 + DAY);
  assert.equal(m.cycles.length, 6); // one cycle inserted
  assert.equal(m.cycles[1].covered_by, "tenure_free");
  assert.equal(m.cycles[1].charge_amount, 0);
  assert.equal(m.cycles[1].starts_at, iso(T0 + 28 * DAY)); // the free cycle takes the slot
  assert.equal(m.cycles[2].starts_at, iso(T0 + 56 * DAY)); // the charge that was due at +28 now lands at +56
  assert.deepEqual(m.cycles.map((c) => c.index), [0, 1, 2, 3, 4, 5]); // re-indexed, in order
  assert.equal(tenureView(p).free_weeks_banked, 0);
});

test("worked weeks enter only through the training-record door", () => {
  const r = createRegistry();
  const p = createAccount(r, "acct-none", "none@example.com", T0);
  assert.throws(() => recordWorkedWeeks(r, p, 12, T0), /no membership|has none/);
  const { p: p2 } = member(r, "x@example.com", "top");
  assert.throws(() => recordWorkedWeeks(r, p2, 0, T0), /positive/);
});
