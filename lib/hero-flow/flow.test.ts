// Rule tests for the merged hero flow (brief 2026-12-10 §6 + lock-in
// review 2026-12-10 §3, adopted by Gavin's tap 2026-12-10 10:08 EST).
// Run: npx tsc lib/hero-flow/*.ts --module commonjs --target es2020 --esModuleInterop --skipLibCheck --outDir /tmp/hf-test-build && node --test /tmp/hf-test-build/flow.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyTime, buyPackage, buyProgramOnly, captureGuide, completeTrial,
  createAccount, initialState, lockIsOutstanding, packagePriceFor,
  priceBoardLines, programOnlyPriceFor, programOnlyPriceReason,
  starterCompletionPrice, starterOfferLines, startTrial, takeStarter,
} from "./flow";
import { FLOW_CONFIG as C } from "./config";

const T0 = new Date("2026-12-10T15:00:00Z").getTime();
const DAY = 24 * 3600_000;
const HOUR = 3600_000;

const withAccount = () => createAccount(initialState(), "acct-1", "visitor@example.com", T0);
const withTrial = () => startTrial(withAccount(), T0 + DAY); // start on day 1, in-window

// ——— Account creation opens the window and claims (not arms) the lock ———

test("createAccount: 7-day window opens at $763; lock claimed_unarmed; purchase-link email recorded as a seam", () => {
  const s = withAccount();
  assert.equal(s.stage, "window_open");
  assert.equal(packagePriceFor(s), 763);
  assert.equal(s.price_lock?.locked_package_price, 763);
  assert.equal(s.price_lock?.status, "claimed_unarmed");
  assert.equal(s.price_lock?.armed_at, null);
  assert.equal(s.price_lock?.source_window, "hero_account_creation");
  assert.equal(new Date(s.window_closes_at!).getTime() - T0, 7 * DAY);
  assert.equal(s.emails.length, 1);
  assert.equal(s.emails[0].kind, "purchase_link");
  assert.match(s.emails[0].seam_note, /not sent/);
  assert.equal(lockIsOutstanding(s.price_lock), true);
});

test("no account, no window: landing pays list", () => {
  assert.equal(packagePriceFor(initialState()), 1200);
  assert.throws(() => buyPackage(initialState(), T0), /not allowed/);
});

// ——— Window paths ———

test("buy in window: owned at $763 via window; lock spent", () => {
  const s = buyPackage(withAccount(), T0 + 2 * DAY);
  assert.equal(s.stage, "owned");
  assert.deepEqual(s.purchase, { kind: "package", price: 763, via: "window" });
  assert.equal(s.price_lock?.status, "spent");
  assert.equal(lockIsOutstanding(s.price_lock), false);
});

test("window lapses untouched by time alone before day 7, closes at day 7; unarmed lock closes with it", () => {
  const still = applyTime(withAccount(), T0 + 6 * DAY);
  assert.equal(still.stage, "window_open");
  const closed = applyTime(withAccount(), T0 + 7 * DAY);
  assert.equal(closed.stage, "window_closed");
  assert.equal(closed.price_lock?.status, "closed");
  assert.equal(packagePriceFor(closed), 1200);
});

// ——— The lock arms on trial start, never on account creation alone ———

test("startTrial in-window arms the lock; trial runs 28 days", () => {
  const s = withTrial();
  assert.equal(s.stage, "trial_active");
  assert.equal(s.price_lock?.status, "armed");
  assert.equal(s.price_lock?.armed_at, new Date(T0 + DAY).toISOString());
  assert.equal(new Date(s.trial_completes_at!).getTime() - (T0 + DAY), 28 * DAY);
  // Early buy during the trial is at the locked price (Keep Your Plan).
  assert.equal(packagePriceFor(s), 763);
});

test("trial started after the window closed runs WITHOUT a lock and ends at the list choice screen", () => {
  const closed = applyTime(withAccount(), T0 + 8 * DAY);
  const trial = startTrial(closed, T0 + 9 * DAY);
  assert.equal(trial.stage, "trial_active");
  assert.notEqual(trial.price_lock?.status, "armed");
  assert.equal(packagePriceFor(trial), 1200);
  const done = completeTrial(trial, T0 + 9 * DAY + 28 * DAY);
  assert.equal(done.stage, "choice_list");
});

// ——— Trial completion opens the 48-hour return of the LOCKED price ———

test("completeTrial with armed lock: return_window opens for exactly 48h at the locked price; return email is a seam", () => {
  const doneAt = T0 + DAY + 28 * DAY;
  const s = completeTrial(withTrial(), doneAt);
  assert.equal(s.stage, "return_window");
  assert.equal(s.price_lock?.status, "return_open");
  assert.equal(new Date(s.price_lock!.return_window_closes_at!).getTime() - doneAt, 48 * HOUR);
  assert.equal(packagePriceFor(s), 763);
  assert.equal(s.emails.at(-1)?.kind, "lock_return_open");
});

test("buy inside the 48h return: owned at locked $763 via lock_return — sold as the lock honored", () => {
  const doneAt = T0 + DAY + 28 * DAY;
  const s = buyPackage(completeTrial(withTrial(), doneAt), doneAt + 47 * HOUR);
  assert.equal(s.stage, "owned");
  assert.deepEqual(s.purchase, { kind: "package", price: 763, via: "lock_return" });
  assert.equal(s.price_lock?.status, "spent");
});

test("48h lapse: lock closes permanently, stage drops to list choice screen, no extension transition exists", () => {
  const doneAt = T0 + DAY + 28 * DAY;
  const open = completeTrial(withTrial(), doneAt);
  const still = applyTime(open, doneAt + 47 * HOUR);
  assert.equal(still.stage, "return_window");
  const lapsed = applyTime(open, doneAt + 48 * HOUR);
  assert.equal(lapsed.stage, "choice_list");
  assert.equal(lapsed.price_lock?.status, "closed");
  assert.equal(packagePriceFor(lapsed), 1200);
  // After lapse the package only sells at list through this flow.
  const bought = buyPackage(lapsed, doneAt + 49 * HOUR);
  assert.deepEqual(bought.purchase, { kind: "package", price: 1200, via: "list" });
});

// ——— Starter: the road back, priced honestly ———

test("takeStarter from the list choice screen; finishing Starter earns the completer price with no time box", () => {
  const doneAt = T0 + DAY + 28 * DAY;
  const lapsed = applyTime(completeTrial(withTrial(), doneAt), doneAt + 48 * HOUR);
  const s = takeStarter(lapsed, "premium_first_month");
  assert.equal(s.stage, "starter_active");
  assert.equal(s.starter_via, "premium_first_month");
  assert.equal(starterCompletionPrice("package"), 763);
  assert.equal(starterCompletionPrice("program_only"), 463);
});

test("price display: $37 is NEVER Starter's price — it is the first month of premium, plan free", () => {
  const lines = starterOfferLines();
  const joined = lines.join("\n");
  assert.match(joined, /Starter on its own: \$149/);
  assert.match(joined, /\$37 for the first month/);
  assert.match(joined, /then \$196 every 4 weeks/);
  // The forbidden readings: $37 presented AS Starter's price, in any of the
  // shapes a page might slip into. ($37 may only ever appear attached to
  // "first month of premium", which the matches above pin down.)
  assert.doesNotMatch(joined, /\$37 Starter/);
  assert.doesNotMatch(joined, /Starter (plan )?(costs|is|price|:|—) \$?37/i);
  assert.doesNotMatch(joined, /Starter for \$37/i);
  // Config sanity: the two numbers are distinct fields, not one reused value.
  assert.equal(C.starter_standalone_price, 149);
  assert.equal(C.premium_first_month_price, 37);
});

test("price board shows the decided list prices and both membership tiers", () => {
  const board = priceBoardLines().join("\n");
  assert.match(board, /Flagship package: \$1200/);
  assert.match(board, /Flagship program only: \$900/);
  assert.match(board, /\$97 every 4 weeks/);
  assert.match(board, /\$196 every 4 weeks/);
});

// ——— Program-only in the window: $463, same first-week deal (DECIDED 2026-12-11) ———

test("buyProgramOnly in the window sells at $463 via window and consumes the claim", () => {
  const s = buyProgramOnly(withAccount());
  assert.deepEqual(s.purchase, { kind: "program_only", price: 463, via: "window" });
  assert.equal(s.price_lock?.status, "spent");
  assert.equal(programOnlyPriceFor(withAccount()), 463);
  assert.equal(C.window_program_only_price, 463);
});

test("program-only reason in the window is the first-week reason", () => {
  const reason = programOnlyPriceReason(withAccount());
  assert.match(reason, /first 7 days are \$463 for the program alone/);
  assert.match(reason, /finishing Starter/);
});

test("buyProgramOnly outside the window sells at list $900 via list (lock states are package-only)", () => {
  // 48h lock return: the lock promises the PACKAGE price; program-only is list.
  const doneAt = T0 + DAY + 28 * DAY;
  const returned = completeTrial(withTrial(), doneAt);
  assert.equal(returned.stage, "return_window");
  assert.equal(programOnlyPriceFor(returned), 900);
  const s = buyProgramOnly(returned);
  assert.deepEqual(s.purchase, { kind: "program_only", price: 900, via: "list" });
  // List choice screen after the return lapses: still list.
  const lapsed = applyTime(returned, doneAt + 48 * HOUR);
  assert.equal(lapsed.stage, "choice_list");
  assert.deepEqual(buyProgramOnly(lapsed).purchase, { kind: "program_only", price: 900, via: "list" });
});

// ——— Guide capture is the last resort and never destroys account state ———

test("captureGuide from landing captures; from an account it only flags", () => {
  const g = captureGuide(initialState());
  assert.equal(g.stage, "guide_captured");
  assert.equal(g.guide_captured, true);
  const a = captureGuide(withAccount());
  assert.equal(a.stage, "window_open");
  assert.equal(a.guide_captured, true);
});

// ——— Illegal transitions throw (fail closed) ———

test("illegal transitions throw", () => {
  assert.throws(() => startTrial(initialState(), T0), /not allowed/);
  assert.throws(() => completeTrial(withAccount(), T0), /not allowed/);
  assert.throws(() => takeStarter(withAccount(), "standalone"), /not allowed/);
  assert.throws(() => createAccount(withAccount(), "x", "y@z.com", T0), /not allowed/);
});
