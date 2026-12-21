// Phase 1 rule tests — resolver + fairness rules AS DECIDED (fairness brief
// DECISION note 2026-12-10; ledger G96; purchase-system plan Phase 1).
// Run: npx tsc lib/purchase-system/*.ts lib/workout-skeleton/*.ts --module commonjs --target es2020 --esModuleInterop --skipLibCheck --outDir /tmp/ps-test-build && node --test /tmp/ps-test-build/purchase-system/resolver.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import { PURCHASE_CONFIG as C } from "./config";
import {
  completeStarter, completeTrial, createAccount, createRegistry,
  downloadGuide, startStarter, startTrial,
} from "./spine";
import {
  assessWindowUseAtPayment, checkout, directBuySurface, lapsedStatement, resolvePrice,
} from "./resolver";
import type { Person } from "./types";

const T0 = new Date("2026-12-10T15:00:00Z").getTime();
const DAY = 24 * 3600_000;
const HOUR = 3600_000;

const viaGuide = (r = createRegistry(), email = "a@example.com") => downloadGuide(r, email, T0);
const viaAccount = (r = createRegistry(), email = "a@example.com") => createAccount(r, "acct-1", email, T0);

// ——— The window opens at doors only, once per person ———

test("guide door opens the window; the account door afterwards does NOT re-open or extend it", () => {
  const r = createRegistry();
  const p = viaGuide(r);
  assert.equal(p.window?.door, "guide_download");
  const closes = p.window!.closes_at;
  const p2 = createAccount(r, "acct-9", "a@example.com", T0 + 3 * DAY);
  assert.equal(p2.person_id, p.person_id); // same human, same record
  assert.equal(p2.window!.closes_at, closes); // unchanged — never re-opened
  assert.equal(p2.window!.door, "guide_download");
});

test("account door opens the window when it comes first; package resolves to $763 with its reason", () => {
  const p = viaAccount();
  const res = resolvePrice(p, "package", T0 + DAY);
  assert.equal(res.price, 763);
  assert.equal(res.state, "window");
  assert.match(res.reason, /first 7 days/i);
});

test("checkout NEVER creates a window: a no-window account buys at list and still has no window after", () => {
  const r = createRegistry();
  const p = viaAccount(r);
  p.window = null; p.lock = null; // an account that predates the window system
  const out = checkout(r, p.person_id, "package", "card-1", T0 + DAY);
  assert.equal(out.resolved.price, 1200);
  assert.equal(out.resolved.state, "list");
  assert.equal(p.window, null); // checkout created nothing
});

test("checkout requires an account — guide-only people cannot be checked out", () => {
  const r = createRegistry();
  const p = viaGuide(r);
  assert.throws(() => checkout(r, p.person_id, "package", "card-1", T0), /requires an account/);
});

// ——— Direct-buy route: list + doors, trial first ———

test("direct buyer (window lapsed unused) pays list $1,200 and is shown the doors, trial first", () => {
  const r = createRegistry();
  const p = viaAccount(r);
  const later = T0 + 10 * DAY;
  const surface = directBuySurface(p, "package", later);
  assert.equal(surface.resolved.price, 1200);
  assert.equal(surface.resolved.state, "list");
  assert.deepEqual(surface.doors.map((d) => d.id), ["trial", "guide", "account", "starter"]);
  const stmt = lapsedStatement(p, later);
  assert.match(stmt ?? "", /once per person/);
  assert.match(stmt ?? "", /Starter is the road back/);
});

// ——— Lock geometry ———

test("in-window trial start arms the lock; early buy during trial is $763 via trial_early", () => {
  const r = createRegistry();
  const p = viaAccount(r);
  startTrial(r, p, T0 + DAY);
  assert.equal(p.lock?.status, "armed");
  const res = resolvePrice(p, "package", T0 + 5 * DAY);
  assert.equal(res.price, 763);
  assert.equal(res.state, "trial_early");
});

test("trial completion opens the 48h return at $763; after 48h the lock is gone (best remaining price rules)", () => {
  // Timeline based in April 2027 so the post-lock moment lands inside the
  // published May promo window (S-B9: no January 2027 window exists).
  const B = new Date("2027-04-03T15:00:00Z").getTime();
  const r = createRegistry();
  const p = createAccount(r, "acct-1", "a@example.com", B);
  startTrial(r, p, B + DAY);
  completeTrial(r, p, B + 29 * DAY);
  assert.equal(p.lock?.status, "return_open");
  assert.equal(resolvePrice(p, "package", B + 29 * DAY + 47 * HOUR).price, 763);
  // 49h after completion is May 4, 2027 — inside the published May promo
  // window, and this never-bought person is promo-eligible, so the best
  // price is the promo $999, NOT list. Outside any promo window it is
  // list $1,200.
  const during = resolvePrice(p, "package", B + 29 * DAY + 49 * HOUR);
  assert.equal(during.price, 999);
  assert.equal(during.state, "promo");
  assert.equal(resolvePrice(p, "package", B + 60 * DAY).price, 1200);
});

test("a trial started after the window closed holds NO lock and ends at list", () => {
  const r = createRegistry();
  const p = viaAccount(r);
  startTrial(r, p, T0 + 10 * DAY); // window closed at day 7
  assert.notEqual(p.lock?.status, "armed");
  completeTrial(r, p, T0 + 38 * DAY);
  assert.equal(resolvePrice(p, "package", T0 + 38 * DAY).price, 1200);
});

// ——— Starter completer: the earned road back ———

test("Starter completer: $651 package / $351 program-only, no clock on it", () => {
  // CORRECTED 2026-12-18 (S1 build): this test previously asserted
  // $763/$463 — the window/trial-lock prices — as the completer prices.
  // The decided record (Gavin tap 2026-11-28; spec §4) separates them:
  // the standalone Starter path's $149 counts, so completer is
  // $651/$351 and every path totals $800/$500.
  const r = createRegistry();
  const p = viaAccount(r);
  startStarter(r, p, T0 + 30 * DAY);
  completeStarter(r, p, T0 + 72 * DAY);
  const muchLater = T0 + 300 * DAY;
  assert.equal(resolvePrice(p, "package", muchLater).price, 651);
  assert.equal(resolvePrice(p, "package", muchLater).state, "completer");
  assert.equal(resolvePrice(p, "program_only", muchLater).price, 351);
});

test("Starter completer, membership path: $763 package / $463 program-only, no clock on it", () => {
  // The SECOND decided pair (S2; decided record 2026-11-28): Starter
  // free with the first premium month ($37) → completer $763/$463,
  // and the finisher's $463 never expires — same no-clock promise,
  // different pair. startStarter records the road on the record.
  const r = createRegistry();
  const p = viaAccount(r);
  startStarter(r, p, T0 + 30 * DAY, "premium_first_month");
  completeStarter(r, p, T0 + 72 * DAY);
  assert.equal(p.starter?.via, "premium_first_month");
  const muchLater = T0 + 300 * DAY;
  const pkg = resolvePrice(p, "package", muchLater);
  assert.equal(pkg.price, 763);
  assert.equal(pkg.state, "completer");
  assert.equal(resolvePrice(p, "program_only", muchLater).price, 463);
});

test("both Starter roads total the same: $149 + $651 = $37 + $763 = $800 (and $500 program-only)", () => {
  assert.equal(C.starter_price + C.completer_package_price, 800);
  assert.equal(C.starter_price + C.completer_program_only_price, 500);
  assert.equal(C.premium_first_month_price + C.completer_membership_package_price, 800);
  assert.equal(C.premium_first_month_price + C.completer_membership_program_only_price, 500);
});

// ——— The $463-in-window switch (DECIDED 2026-12-11: ON) ———
// In the first week both versions carry the same first-week deal: package
// $763, program-only $463. After the week, $463 is earned only by finishing
// Starter — and the finisher's never expires, while the window's does.

test("program-only in the window is $463 by default — the first-week price, with its reason", () => {
  const p = viaAccount();
  const res = resolvePrice(p, "program_only", T0 + DAY);
  assert.equal(res.price, 463);
  assert.equal(res.state, "window");
  assert.match(res.reason, /first 7 days are \$463 for the program alone/i);
});

test("program-only after the window lapses is $900 at list (the window's $463 expires)", () => {
  const p = viaAccount();
  const res = resolvePrice(p, "program_only", T0 + 10 * DAY);
  assert.equal(res.price, 900);
  assert.equal(res.state, "list");
});

test("a program-only window purchase consumes the window; the next resolution is list", () => {
  const r = createRegistry();
  const p = viaAccount(r);
  const out = checkout(r, p.person_id, "program_only", "card-1", T0 + DAY);
  assert.equal(out.purchase.amount_paid, 463);
  assert.equal(out.purchase.door, "window");
  assert.ok(p.window?.consumed_at);
  assert.equal(resolvePrice(p, "program_only", T0 + 2 * DAY).price, 900);
});

test("the switch still governs: with it OFF, program-only in the window holds list $900", () => {
  const p = viaAccount();
  const offCfg = { ...C, program_only_window_price_enabled: false } as unknown as typeof C;
  const res = resolvePrice(p, "program_only", T0 + DAY, offCfg);
  assert.equal(res.price, 900);
  assert.equal(res.state, "list");
});

// ——— Checkout consumption + one-per-person at payment ———

test("a window purchase consumes the window; the next resolution is list", () => {
  const r = createRegistry();
  const p = viaAccount(r);
  const out = checkout(r, p.person_id, "package", "card-1", T0 + DAY);
  assert.equal(out.purchase.amount_paid, 763);
  assert.ok(p.window?.consumed_at);
  assert.equal(resolvePrice(p, "package", T0 + 2 * DAY).price, 1200);
});

test("farming: same person (spine signals agree — shared email + same card) gets the window VOIDED before payment", () => {
  const r = createRegistry();
  const first = viaAccount(r, "farmer@example.com");
  checkout(r, first.person_id, "package", "card-farm", T0 + DAY); // consumes window on card-farm

  // A second spine record that shares the email signal (a second account
  // the spine ties to the same human) presents a fresh window + same card.
  const second = createAccount(r, "acct-2", "farmer-alt@example.com", T0 + 2 * DAY);
  second.emails.push("farmer@example.com");
  const a = assessWindowUseAtPayment(r, second, "card-farm");
  assert.equal(a.verdict, "void");
  const out = checkout(r, second.person_id, "package", "card-farm", T0 + 2 * DAY);
  assert.equal(out.purchase.amount_paid, 1200); // corrected BEFORE payment
  assert.match(out.window_voided_reason ?? "", /once per person/);
  assert.match(out.window_voided_reason ?? "", /Starter/);
});

test("household: a different person paying with a shared card gets the BENEFIT OF THE DOUBT — price stands, flagged", () => {
  const r = createRegistry();
  const spouseA = viaAccount(r, "a@example.com");
  checkout(r, spouseA.person_id, "package", "card-house", T0 + DAY);
  const spouseB = createAccount(r, "acct-b", "b@example.com", T0 + 2 * DAY);
  const out = checkout(r, spouseB.person_id, "package", "card-house", T0 + 2 * DAY);
  assert.equal(out.purchase.amount_paid, 763); // her own window, her own price
  assert.match(out.benefit_of_doubt_note ?? "", /benefit|shared-card|review/i);
});

test("a fresh card with no window history is clear", () => {
  const r = createRegistry();
  const p = viaAccount(r);
  assert.equal(assessWindowUseAtPayment(r, p, "card-new").verdict, "clear");
});

// ——— Best entitled price wins; reasons always present ———

test("every resolved price carries a one-sentence reason", () => {
  const r = createRegistry();
  const p = viaAccount(r);
  for (const t of [T0, T0 + DAY, T0 + 30 * DAY]) {
    const res = resolvePrice(p, "package", t);
    assert.ok(res.reason.length > 10 && res.reason.endsWith("."));
  }
});
