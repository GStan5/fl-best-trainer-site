// Rule tests for the merged hero flow (brief 2026-12-10 §6 + lock-in
// review 2026-12-10 §3, adopted by Gavin's tap 2026-12-10 10:08 EST).
// Run: npx tsc lib/hero-flow/*.ts --module commonjs --target es2020 --esModuleInterop --skipLibCheck --outDir /tmp/hf-test-build && node --test /tmp/hf-test-build/flow.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyTime, buyPackage, buyProgramOnly, captureGuide, completeStarter, completeTrial,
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
  assert.equal(packagePriceFor(s, T0), 763);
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
  assert.equal(packagePriceFor(initialState(), T0), 1200);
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
  assert.equal(packagePriceFor(closed, T0 + 7 * DAY), 1200);
});

// ——— The lock arms on trial start, never on account creation alone ———

test("startTrial in-window arms the lock; trial runs 28 days", () => {
  const s = withTrial();
  assert.equal(s.stage, "trial_active");
  assert.equal(s.price_lock?.status, "armed");
  assert.equal(s.price_lock?.armed_at, new Date(T0 + DAY).toISOString());
  assert.equal(new Date(s.trial_completes_at!).getTime() - (T0 + DAY), 28 * DAY);
  // Early buy during the trial is at the locked price (Keep Your Plan).
  assert.equal(packagePriceFor(s, T0 + DAY), 763);
});

test("trial started after the window closed runs WITHOUT a lock and ends at the list choice screen", () => {
  const closed = applyTime(withAccount(), T0 + 8 * DAY);
  const trial = startTrial(closed, T0 + 9 * DAY);
  assert.equal(trial.stage, "trial_active");
  assert.notEqual(trial.price_lock?.status, "armed");
  assert.equal(packagePriceFor(trial, T0 + 9 * DAY), 1200);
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
  assert.equal(packagePriceFor(s, doneAt), 763);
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
  // Timeline based in April 2027 so the lapse lands inside the published
  // May promo week (S-B9: no January 2027 promo window exists).
  const B = new Date("2027-04-03T15:00:00Z").getTime();
  const trial = startTrial(createAccount(initialState(), "acct-1", "visitor@example.com", B), B + DAY);
  const doneAt = B + DAY + 28 * DAY;
  const open = completeTrial(trial, doneAt);
  const still = applyTime(open, doneAt + 47 * HOUR);
  assert.equal(still.stage, "return_window");
  const lapsed = applyTime(open, doneAt + 48 * HOUR);
  assert.equal(lapsed.stage, "choice_list");
  assert.equal(lapsed.price_lock?.status, "closed");
  // The lapse lands inside the published May promo week, and this
  // person is promo-eligible (window lapsed unused, never bought): the
  // ONE resolver composes promo into this flow too — $999, not list.
  // (The old hero-flow rulebook had no promo state; subordination fixed
  // that, which is why this expectation changed from $1,200.)
  assert.equal(packagePriceFor(lapsed, doneAt + 48 * HOUR), 999);
  const bought = buyPackage(lapsed, doneAt + 49 * HOUR);
  assert.deepEqual(bought.purchase, { kind: "package", price: 999, via: "promo" });
});

// ——— Starter: the road back, priced honestly ———

test("takeStarter from the list choice screen; finishing Starter earns the completer price with no time box", () => {
  const doneAt = T0 + DAY + 28 * DAY;
  const lapsed = applyTime(completeTrial(withTrial(), doneAt), doneAt + 48 * HOUR);
  const s = takeStarter(lapsed, "premium_first_month", doneAt + 48 * HOUR);
  assert.equal(s.stage, "starter_active");
  assert.equal(s.starter_via, "premium_first_month");
  // CORRECTED (coordinator's ruling): this state is on the PREMIUM road
  // (starter_via "premium_first_month") — Starter was free with the
  // first premium month, so the finisher price is $763/$463 and never
  // expires (totals $800/$500 with the $37 first premium month).
  // $651/$351 is the STANDALONE road's completer pair, where the $149
  // paid for Starter counts. $763/$463 is not only the window pair.
  // See completerPriceFor in lib/purchase-system/resolver.ts.
  assert.equal(starterCompletionPrice(s, "package"), 763);
  assert.equal(starterCompletionPrice(s, "program_only"), 463);
});

test("takeStarter on the standalone road: finishing Starter earns $651/$351, the $149 counted", () => {
  const doneAt = T0 + DAY + 28 * DAY;
  const lapsed = applyTime(completeTrial(withTrial(), doneAt), doneAt + 48 * HOUR);
  const s = takeStarter(lapsed, "standalone", doneAt + 48 * HOUR);
  assert.equal(s.stage, "starter_active");
  assert.equal(s.starter_via, "standalone");
  assert.equal(starterCompletionPrice(s, "package"), 651);
  assert.equal(starterCompletionPrice(s, "program_only"), 351);
});

test("starterOfferLines with no road yet names BOTH roads plainly", () => {
  const joined = starterOfferLines().join("\n");
  assert.match(joined, /Finish Starter on its own/);
  assert.match(joined, /\$651/);
  assert.match(joined, /\$351/);
  assert.match(joined, /\$149 you paid for Starter counts/);
  assert.match(joined, /Finish Starter on the premium road/);
  assert.match(joined, /\$763/);
  assert.match(joined, /\$463/);
  assert.match(joined, /never expires/);
});

test("starterOfferLines for a determined road prints only that road's completer price", () => {
  const doneAt = T0 + DAY + 28 * DAY;
  const lapsed = applyTime(completeTrial(withTrial(), doneAt), doneAt + 48 * HOUR);
  const premium = starterOfferLines(takeStarter(lapsed, "premium_first_month", doneAt + 48 * HOUR)).join("\n");
  assert.match(premium, /\$763/);
  assert.match(premium, /\$463/);
  assert.match(premium, /never expires/);
  assert.doesNotMatch(premium, /\$651/);
  assert.doesNotMatch(premium, /\$351/);
  const standalone = starterOfferLines(takeStarter(lapsed, "standalone", doneAt + 48 * HOUR)).join("\n");
  assert.match(standalone, /\$651/);
  assert.match(standalone, /\$351/);
  assert.doesNotMatch(standalone, /\$763/);
  assert.doesNotMatch(standalone, /\$463/);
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
  const s = buyProgramOnly(withAccount(), T0);
  assert.deepEqual(s.purchase, { kind: "program_only", price: 463, via: "window" });
  assert.equal(s.price_lock?.status, "spent");
  assert.equal(programOnlyPriceFor(withAccount(), T0), 463);
  assert.equal(C.window_program_only_price, 463);
});

test("program-only reason in the window is the first-week reason", () => {
  const reason = programOnlyPriceReason(withAccount(), T0);
  // The resolver's own sentence, quoted verbatim — one source of reasons.
  assert.match(reason, /first 7 days are \$463 for the program alone/);
  assert.match(reason, /your week started/);
});

test("buyProgramOnly outside the window sells at list $900 via list (lock states are package-only)", () => {
  // 48h lock return: the lock promises the PACKAGE price; program-only is list.
  const doneAt = T0 + DAY + 28 * DAY;
  const returned = completeTrial(withTrial(), doneAt);
  assert.equal(returned.stage, "return_window");
  assert.equal(programOnlyPriceFor(returned, doneAt), 900);
  const s = buyProgramOnly(returned, doneAt);
  assert.deepEqual(s.purchase, { kind: "program_only", price: 900, via: "list" });
  // List choice screen after the return lapses: still list.
  const lapsed = applyTime(returned, doneAt + 48 * HOUR);
  assert.equal(lapsed.stage, "choice_list");
  assert.deepEqual(buyProgramOnly(lapsed, doneAt + 48 * HOUR).purchase, { kind: "program_only", price: 900, via: "list" });
});

// ——— Guide capture is the last resort and never destroys account state ———

test("captureGuide from landing captures; from an account it only flags", () => {
  const g = captureGuide(initialState(), T0);
  assert.equal(g.stage, "guide_captured");
  assert.equal(g.guide_captured, true);
  const a = captureGuide(withAccount(), T0);
  assert.equal(a.stage, "window_open");
  assert.equal(a.guide_captured, true);
});

// ——— The guide is a DOOR (G96): it opens the window; the account claims it ———

test("guide download opens the first-week window; creating the account claims the SAME window, never a fresh one", () => {
  const g = captureGuide(initialState(), T0);
  assert.equal(g.window_door, "guide_download");
  assert.equal(g.price_lock?.source_window, "guide_download");
  assert.equal(new Date(g.window_closes_at!).getTime() - T0, 7 * DAY);
  // Two days later the visitor makes the account: the week is NOT restarted.
  const a = createAccount(g, "acct-g", "guide@example.com", T0 + 2 * DAY);
  assert.equal(a.stage, "window_open");
  assert.equal(a.window_opens_at, g.window_opens_at);
  assert.equal(a.window_closes_at, g.window_closes_at);
  assert.equal(packagePriceFor(a, T0 + 2 * DAY), 763);
});

// ——— Time-trusting buys (overlook M11): the stage is never trusted over the clock ———

test("buyPackage checks the clock itself: a stale window_open state bought after day 7 pays list", () => {
  const stale = withAccount(); // stage still says window_open…
  const s = buyPackage(stale, T0 + 8 * DAY); // …but the week is over
  assert.deepEqual(s.purchase, { kind: "package", price: 1200, via: "list" });
});

test("buyProgramOnly checks the clock itself: after day 7 it pays list $900, not the window $463", () => {
  const s = buyProgramOnly(withAccount(), T0 + 8 * DAY);
  assert.deepEqual(s.purchase, { kind: "program_only", price: 900, via: "list" });
});

// ——— The Starter road back actually CHARGES the completer price (overlook M11) ———

test("finishing Starter: the buy transitions charge the completer price the page promises", () => {
  const doneAt = T0 + DAY + 28 * DAY;
  const lapsed = applyTime(completeTrial(withTrial(), doneAt), doneAt + 48 * HOUR);
  const started = takeStarter(lapsed, "standalone", doneAt + 49 * HOUR);
  const finished = completeStarter(started, doneAt + 49 * HOUR + 42 * DAY);
  assert.equal(finished.stage, "starter_completed");
  const pkg = buyPackage(finished, doneAt + 200 * DAY); // no clock on the completer price
  assert.deepEqual(pkg.purchase, { kind: "package", price: 651, via: "completer" });
  const po = buyProgramOnly(finished, doneAt + 200 * DAY);
  assert.deepEqual(po.purchase, { kind: "program_only", price: 351, via: "completer" });
});

test("promise == charge on the premium road: the lines and completion price equal what buyPackage/buyProgramOnly charge", () => {
  const doneAt = T0 + DAY + 28 * DAY;
  const lapsed = applyTime(completeTrial(withTrial(), doneAt), doneAt + 48 * HOUR);
  const started = takeStarter(lapsed, "premium_first_month", doneAt + 49 * HOUR);
  const finished = completeStarter(started, doneAt + 49 * HOUR + 42 * DAY);
  assert.equal(finished.stage, "starter_completed");
  // The promise: the road-aware completion price and the offer lines.
  assert.equal(starterCompletionPrice(finished, "package"), 763);
  assert.equal(starterCompletionPrice(finished, "program_only"), 463);
  const lines = starterOfferLines(finished).join("\n");
  assert.match(lines, /\$763/);
  assert.match(lines, /\$463/);
  // The charge: the actual buy transitions, at the same state.
  const pkg = buyPackage(finished, doneAt + 200 * DAY); // no clock on the finisher price
  assert.deepEqual(pkg.purchase, { kind: "package", price: 763, via: "completer" });
  assert.equal(pkg.purchase!.price, starterCompletionPrice(finished, "package"));
  const po = buyProgramOnly(finished, doneAt + 200 * DAY);
  assert.deepEqual(po.purchase, { kind: "program_only", price: 463, via: "completer" });
  assert.equal(po.purchase!.price, starterCompletionPrice(finished, "program_only"));
});

test("promise == charge on the standalone road: the lines and completion price equal what buyPackage/buyProgramOnly charge", () => {
  const doneAt = T0 + DAY + 28 * DAY;
  const lapsed = applyTime(completeTrial(withTrial(), doneAt), doneAt + 48 * HOUR);
  const started = takeStarter(lapsed, "standalone", doneAt + 49 * HOUR);
  const finished = completeStarter(started, doneAt + 49 * HOUR + 42 * DAY);
  assert.equal(starterCompletionPrice(finished, "package"), 651);
  assert.equal(starterCompletionPrice(finished, "program_only"), 351);
  const lines = starterOfferLines(finished).join("\n");
  assert.match(lines, /\$651/);
  assert.match(lines, /\$351/);
  const pkg = buyPackage(finished, doneAt + 200 * DAY);
  assert.deepEqual(pkg.purchase, { kind: "package", price: 651, via: "completer" });
  assert.equal(pkg.purchase!.price, starterCompletionPrice(finished, "package"));
  const po = buyProgramOnly(finished, doneAt + 200 * DAY);
  assert.deepEqual(po.purchase, { kind: "program_only", price: 351, via: "completer" });
  assert.equal(po.purchase!.price, starterCompletionPrice(finished, "program_only"));
});

// ——— Illegal transitions throw (fail closed) ———

test("illegal transitions throw", () => {
  assert.throws(() => startTrial(initialState(), T0), /not allowed/);
  assert.throws(() => completeTrial(withAccount(), T0), /not allowed/);
  assert.throws(() => takeStarter(withAccount(), "standalone", T0), /not allowed/);
  assert.throws(() => createAccount(withAccount(), "x", "y@z.com", T0), /not allowed/);
});
