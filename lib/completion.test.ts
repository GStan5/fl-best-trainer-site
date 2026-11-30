// Tests for lib/completion.ts (Build 10b — the Starter-completion
// moment). Pure functions only: no database, no env, no sends.
// Prices are the DECIDED prices (plan §2.10): package list $1,200 /
// completer $763 membership / $651 standalone; program-only $900 /
// $463 / $351; block $147; upgrades $616/$316 / $504/$204; Q70(a)
// $300 in window / $737 / $849 after; Q52 lock 28 days.
import test from "node:test";
import assert from "node:assert/strict";
import {
  COMPLETION_EMAIL_KIND,
  COMPLETION_EMAIL_SUBJECT,
  buildCompletionEmail,
  choiceSetForBuyer,
  completionEmailSendRecord,
  completionEventFor,
  deadlineLineFor,
  deriveFlagshipBuyer,
  type FlagshipBuyer,
  type OwnedProductRow,
} from "./completion.ts";

const NOW = "2026-12-01";

function fullDates(n: number, from = "2026-10-19"): string[] {
  // n consecutive full-session days (Mon–Sun weeks don't matter here).
  const out: string[] = [];
  const d = new Date(`${from}T00:00:00.000Z`);
  for (let i = 0; i < n; i++) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

function owned(rows: Array<[string, string]>): OwnedProductRow[] {
  return rows.map(([product, created_at]) => ({ product, created_at }));
}

function membershipCompleter(): FlagshipBuyer {
  return deriveFlagshipBuyer({
    owned: owned([
      ["monthly-97", "2026-10-19T09:00:00.000Z"],
      ["starter-plan", "2026-10-19T09:00:00.000Z"],
    ]),
    fullSessionDates: fullDates(18),
  });
}

// ---------------------------------------------------------------------------
// deriveFlagshipBuyer — the Starter path + ownership, from purchase rows
// ---------------------------------------------------------------------------

test("membership path: monthly bought with Starter reads as membership", () => {
  const b = membershipCompleter();
  assert.equal(b.completedStarter, true);
  assert.equal(b.starterPath, "membership");
  assert.equal(b.completionDate, "2026-11-05");
});

test("standalone path: Starter plan only reads as standalone", () => {
  const b = deriveFlagshipBuyer({
    owned: owned([["starter-plan", "2026-10-19T09:00:00.000Z"]]),
    fullSessionDates: fullDates(18),
  });
  assert.equal(b.starterPath, "standalone");
  assert.equal(b.completionDate, "2026-11-05");
});

test("membership joined AFTER Starter stays standalone for the Flagship math", () => {
  const b = deriveFlagshipBuyer({
    owned: owned([
      ["starter-plan", "2026-10-19T09:00:00.000Z"],
      ["monthly-97", "2026-11-20T09:00:00.000Z"],
    ]),
    fullSessionDates: fullDates(18),
  });
  assert.equal(b.starterPath, "standalone");
});

test("17 full sessions is not a completer — no path, no date", () => {
  const b = deriveFlagshipBuyer({
    owned: owned([["starter-plan", "2026-10-19T09:00:00.000Z"]]),
    fullSessionDates: fullDates(17),
  });
  assert.equal(b.completedStarter, false);
  assert.equal(b.completionDate, null);
  assert.equal(b.starterPath, null);
});

test("ownership flags read from purchase rows (block + program-only + package)", () => {
  const b = deriveFlagshipBuyer({
    owned: owned([
      ["starter-plan", "2026-10-19T09:00:00.000Z"],
      ["flagship-block", "2026-11-06T09:00:00.000Z"],
      ["flagship-program-only", "2026-11-20T09:00:00.000Z"],
    ]),
    fullSessionDates: fullDates(18),
  });
  assert.equal(b.ownsBlock, true);
  assert.equal(b.blockPurchasedAt, "2026-11-06");
  assert.equal(b.ownsProgramOnly, true);
  assert.equal(b.programOnlyPurchasedAt, "2026-11-20");
  assert.equal(b.ownsPackage, false);
});

// ---------------------------------------------------------------------------
// choiceSetForBuyer — the completer choice set, side by side
// ---------------------------------------------------------------------------

test("membership completer in lock: $763 / $463 / $147 + membership $97", () => {
  const set = choiceSetForBuyer(membershipCompleter(), "2026-11-10");
  assert.equal(set.completed, true);
  assert.equal(set.completionDate, "2026-11-05");
  assert.equal(set.lockEndsDay, "2026-12-03");
  const byKey = Object.fromEntries(set.options.map((o) => [o.key, o]));
  assert.equal(byKey.package.priceCents, 76300);
  assert.equal(byKey.package.priceLabel, "$763");
  assert.equal(byKey.package.isObviousChoice, true);
  assert.equal(byKey["program-only"].priceCents, 46300);
  assert.equal(byKey.block.priceCents, 14700);
  assert.equal(byKey.membership.priceCents, 9700);
  assert.equal(byKey.membership.name, "Independent for Life");
  assert.equal(byKey.membership.priceLabel, "$97 per 4 weeks");
  // One deadline, both prices.
  assert.equal(
    deadlineLineFor(set),
    "These prices are yours until 2026-12-03. After that, the package is $1,200 and the program-only is $900 — and what you already paid still counts."
  );
});

test("standalone completer in lock: $651 / $351", () => {
  const b = deriveFlagshipBuyer({
    owned: owned([["starter-plan", "2026-10-19T09:00:00.000Z"]]),
    fullSessionDates: fullDates(18),
  });
  const set = choiceSetForBuyer(b, "2026-11-10");
  const byKey = Object.fromEntries(set.options.map((o) => [o.key, o]));
  assert.equal(byKey.package.priceCents, 65100);
  assert.equal(byKey["program-only"].priceCents, 35100);
  assert.equal(
    deadlineLineFor(set),
    "These prices are yours until 2026-12-03. After that, the package is $1,200 and the program-only is $900 — and what you already paid still counts."
  );
});

test("block owner completer: $616 / $316, after-window $1,053 / $753", () => {
  const b = deriveFlagshipBuyer({
    owned: owned([
      ["monthly-97", "2026-10-19T09:00:00.000Z"],
      ["starter-plan", "2026-10-19T09:00:00.000Z"],
      ["flagship-block", "2026-11-06T09:00:00.000Z"],
    ]),
    fullSessionDates: fullDates(18),
  });
  // Lock runs from the LATER of completion (Nov 5) / block (Nov 6).
  const set = choiceSetForBuyer(b, "2026-11-10");
  assert.equal(set.lockEndsDay, "2026-12-04");
  const byKey = Object.fromEntries(set.options.map((o) => [o.key, o]));
  assert.equal(byKey.package.priceCents, 61600);
  assert.equal(byKey["program-only"].priceCents, 31600);
  // The block is owned — omitted, never pitched.
  assert.equal(byKey.block, undefined);
  assert.equal(
    deadlineLineFor(set),
    "These prices are yours until 2026-12-04. After that, the package is $1,053 and the program-only is $753 — and what you already paid still counts."
  );
});

test("program-only owner in window: package is the $300 upgrade", () => {
  const b = deriveFlagshipBuyer({
    owned: owned([
      ["monthly-97", "2026-10-19T09:00:00.000Z"],
      ["starter-plan", "2026-10-19T09:00:00.000Z"],
      ["flagship-program-only", "2026-11-20T09:00:00.000Z"],
    ]),
    fullSessionDates: fullDates(18),
  });
  const set = choiceSetForBuyer(b, "2026-11-25");
  const byKey = Object.fromEntries(set.options.map((o) => [o.key, o]));
  assert.equal(byKey.package.priceCents, 30000);
  assert.equal(byKey.package.priceLabel, "$300 to upgrade");
  assert.equal(byKey.package.afterWindowPriceCents, 73700);
  // The program-only is owned — omitted, never pitched.
  assert.equal(byKey["program-only"], undefined);
});

test("package owner: the package is omitted, never pitched", () => {
  const b = deriveFlagshipBuyer({
    owned: owned([
      ["monthly-97", "2026-10-19T09:00:00.000Z"],
      ["starter-plan", "2026-10-19T09:00:00.000Z"],
      ["flagship-package", "2026-11-20T09:00:00.000Z"],
    ]),
    fullSessionDates: fullDates(18),
  });
  const set = choiceSetForBuyer(b, "2026-11-25");
  assert.equal(
    set.options.some((o) => o.key === "package"),
    false
  );
  assert.equal(set.options.some((o) => o.key === "membership"), true);
});

test("non-completer: no options, no pitch before the 18th full log", () => {
  const b = deriveFlagshipBuyer({
    owned: owned([["starter-plan", "2026-10-19T09:00:00.000Z"]]),
    fullSessionDates: fullDates(17),
  });
  const set = choiceSetForBuyer(b, NOW);
  assert.equal(set.completed, false);
  assert.deepEqual(set.options, []);
  assert.equal(deadlineLineFor(set), null);
});

test("gated rows are returned with their reason, never as buyable options", () => {
  const set = choiceSetForBuyer(membershipCompleter(), "2026-11-10");
  assert.equal(set.gated.length, 2);
  assert.equal(set.gated[0].key, "free-147-plan");
  assert.match(set.gated[0].reason, /Q47/);
  assert.equal(set.gated[1].key, "side-249-plans");
  assert.match(set.gated[1].reason, /S1/);
  assert.equal(
    set.options.some((o) => o.key === "free-147-plan"),
    false
  );
});

// ---------------------------------------------------------------------------
// buildCompletionEmail — DRAFT copy, zero-contact, lock stated plainly
// ---------------------------------------------------------------------------

test("completion email: subject, links, lock, guarantee — no reply, no 1-to-1", () => {
  const set = choiceSetForBuyer(membershipCompleter(), "2026-11-10");
  const email = buildCompletionEmail({
    email: "Test@Example.com",
    choiceSet: set,
    nowDay: "2026-11-10",
    unsubscribeUrl: "https://www.flbesttrainer.com/unsubscribe?token=test",
    footerBusiness: "FL Best Trainer LLC",
    footerAddress:
      "FL Best Trainer LLC, 336 E. College Avenue, Suite 301, Tallahassee, FL 32301",
  });
  assert.equal(email.subject, COMPLETION_EMAIL_SUBJECT);
  assert.equal(email.to, "Test@Example.com");
  assert.equal(email.ctaUrl, "https://www.flbesttrainer.com/account");
  assert.match(email.html, /You finished Starter/);
  assert.match(email.html, /\$763/);
  assert.match(email.html, /\$463/);
  assert.match(email.html, /\$147/);
  assert.match(email.html, /until 2026-12-03/);
  assert.match(email.html, /retest on Day 42/);
  assert.match(email.html, /See what you earned/);
  // Zero-contact: links only — no reply prompt, no call, no 1-to-1.
  assert.doesNotMatch(email.html, /reply to/i);
  assert.doesNotMatch(email.html, /book a call/i);
  assert.doesNotMatch(email.html, /one-to-one|1-to-1|1:1/i);
  assert.doesNotMatch(email.html, /future updates/i);
  // Plain text carries the same lines.
  assert.match(email.text, /\$763/);
  assert.match(email.text, /until 2026-12-03/);
});

// ---------------------------------------------------------------------------
// completionEventFor + send record — the trigger, and the BLOCKED write
// ---------------------------------------------------------------------------

test("completion event: fires once, email due only when never sent", () => {
  const dates = fullDates(18);
  const due = completionEventFor({
    milestonesFired: ["starter-finished"],
    fullSessionDates: dates,
    alreadySent: false,
  });
  assert.equal(due.firedNow, true);
  assert.equal(due.completionDate, "2026-11-05");
  assert.equal(due.emailDue, true);
  const sent = completionEventFor({
    milestonesFired: ["starter-finished"],
    fullSessionDates: dates,
    alreadySent: true,
  });
  assert.equal(sent.emailDue, false);
  const notFired = completionEventFor({
    milestonesFired: ["day-1"],
    fullSessionDates: fullDates(17),
    alreadySent: false,
  });
  assert.equal(notFired.firedNow, false);
  assert.equal(notFired.emailDue, false);
});

test("send record: one completion email per member, pending, resend channel", () => {
  const rec = completionEmailSendRecord("  Test@Example.com ");
  assert.equal(rec.email, "test@example.com");
  assert.equal(rec.kind, COMPLETION_EMAIL_KIND);
  assert.equal(rec.subject, COMPLETION_EMAIL_SUBJECT);
  assert.equal(rec.status, "pending");
  assert.equal(rec.channel, "resend");
});
