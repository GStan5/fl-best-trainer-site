// The Starter-completion moment (Build 10b, plan §2.10 / offer-grid-
// design.md §2.3 state 4b — G24, the front-end that funds
// acquisition).
//
// PURE logic: no database, no env, no fetch. Every function here is
// testable without a database (see lib/completion.test.ts). The data
// layer (pages/api/completion/choice-set.ts) calls these with the
// buyer's state and returns what they return. The writes themselves
// are BLOCKED (lib/completion-migration.sql — defined only, not
// applied): the completion email send record is a database change,
// and database changes wait on Gavin's explicit approval (his
// 2026-11-29 standing safety rule — never touch the database or
// in-person data). No email is ever SENT by this build (the send
// path is a gate — the send wiring is a later build).
//
// Design rules carried in code (sources in comments):
// - Trigger: the 18th full session log (6-week Starter, entire
//   workout logged, max 1 completion-credit/day). The tracker is
//   the proof — B5c's "starter-finished" milestone fires on the
//   18th full log (lib/tracker.ts detectSessionMilestones); B10b
//   does NOT rebuild the completion judge, it reads the milestone.
// - Choice set (grid doc state 4b): package, program-only, first
//   block, 4-Week Membership core. Prices are buyer-specific from
//   lib/flagship.ts (completer $763/$463 membership path,
//   $651/$351 standalone path; block $147; upgrades $616/$316 /
//   $504/$204; Q70(a) upgrade $300 in window / $737/$849 after).
//   Owned options are OMITTED, never pitched (price null in
//   flagship.ts means already owned).
// - Q52 lock: ONE deadline with both prices. The completer prices
//   are locked 4 weeks from the LATER of (block purchase) or
//   (Starter completion); after the window they lapse to list
//   ($1,200/$900) with what the buyer paid still credited (the
//   $147 block is never re-bought; a program-only buyer still
//   credits their $463/$351). The screen shows the lock-end date
//   and the after-window prices in one line — one deadline, not two.
// - The $147-plan branch is GATED on a DISTINCT $147 plan existing
//   (Q47 / B10c) — the block does NOT satisfy it. The $249 plans
//   are GATED on their content existing (S1 — no plan shown or sold
//   until its content exists, no-promise rule). Gated rows are
//   returned with their reason, never as buyable options.
// - The membership option is Independent for Life (the program name
//   DECIDED 2026-11-30 — not "a monthly service"), Keep Showing Up
//   tier, core $97 per 4-week cycle. Its link is /flagship today:
//   the grid doc (§2.3) says /flagship carries the 4-Week
//   Membership next step, and the dedicated membership page link is
//   OWED to B8 (which re-adds the page). The link is recorded, not
//   hidden.
// - No 1-to-1 anywhere; no promise of future updates (updates reach
//   owners as a bonus, never promised). The guarantee (Q62, DECIDED
//   — first block, retest Day 42, refund the price paid if the
//   numbers don't improve, conditional on doing the work +
//   retesting) may be stated as the decided guarantee, never as a
//   new promise.
// - The completion email ("You finished Starter") is DRAFT copy in
//   Gavin's voice (plain, short, encouraging) — DRAFT, for his
//   approval, never presented as approved. Zero-contact: links
//   only, no reply prompt, no "book a call". It states the 4-week
//   lock plainly.

import {
  FIRST_BLOCK_CENTS,
  FLAGSHIP_COMPLETION_BONUS_CENTS,
  FLAGSHIP_COMPLETION_SESSIONS,
  FLAGSHIP_LIST_CENTS,
  FLAGSHIP_WINDOW_DAYS,
  PROGRAM_ONLY_LIST_CENTS,
  PROGRAM_ONLY_UPGRADE_CENTS,
  STARTER_MEMBERSHIP_CREDIT_CENTS,
  STARTER_STANDALONE_CREDIT_CENTS,
  blockPriceFor,
  daysBetween,
  emptyFlagshipBuyer,
  lockStatusFor,
  packagePriceFor,
  programOnlyPriceFor,
  programOnlyUpgradeFor,
  starterCompletionDate,
  type FlagshipBuyer,
  type StarterPath,
} from "./flagship.ts";
import { renderEmailTemplate } from "./emailTemplate.ts";
import { SITE } from "./ladder.ts";

// ---------------------------------------------------------------------------
// Config values (design values, not code magic — change them here)
// ---------------------------------------------------------------------------

/** 4-Week Membership core cycle price, cents (tiers Q12/Q13 —
 *  core $97/cycle, unchanged by the 2026-11-29 reprice). */
export const MEMBERSHIP_CORE_CYCLE_CENTS = 9700;
/** The program name (DECIDED 2026-11-30 — Gavin tapped
 *  "Independent for Life"). */
export const MEMBERSHIP_PROGRAM_NAME = "Independent for Life";
/** The core tier name (Decision 5, ruled + revised by Gavin
 *  2026-12-21: core = Keep Showing Up; "Keep Building" retired). */
export const MEMBERSHIP_CORE_TIER_NAME = "Keep Showing Up";
/** Completion email subject (DRAFT copy — see below). */
export const COMPLETION_EMAIL_SUBJECT = "You finished Starter";
/** The email_sends kind for the completion email send record. */
export const COMPLETION_EMAIL_KIND = "starter-completion";

// ---------------------------------------------------------------------------
// Flagship ownership slugs (the slugs the future checkout writes to
// purchase_emails — B10a's grant source is `flagship-package`; the
// checkout itself does not exist yet, so today no buyer owns any of
// these and every option shows. Defined here, never invented at
// read time: a slug that does not exist yet reads as "not owned".)
// ---------------------------------------------------------------------------

export const FLAGSHIP_PACKAGE_PRODUCT = "flagship-package";
export const FLAGSHIP_PROGRAM_ONLY_PRODUCT = "flagship-program-only";
export const FLAGSHIP_BLOCK_PRODUCT = "flagship-block";
export const STARTER_PLAN_PRODUCT = "starter-plan";
export const MEMBERSHIP_PRODUCTS = ["monthly-97", "monthly-147", "monthly-197"];

/** One purchase_emails row (product + when), as read by the
 *  choice-set endpoint (same query shape as lib/newsletter.ts). */
export interface OwnedProductRow {
  product: string;
  created_at: string;
}

/**
 * Derive the FlagshipBuyer from what the member owns.
 *
 * Starter path (Q60/Q65): membership path when they hold a
 * membership product purchased on or before the Starter purchase
 * (the $37 first month of premium with the plan free); standalone
 * path when they hold the Starter plan only (the $149 plan on its
 * own). purchase_emails carries product + created_at only — no
 * amount — so the path is derived from the membership purchase
 * date, and the derivation is stated here, not hidden. A member
 * who joined the membership AFTER buying Starter standalone is
 * still standalone for the Flagship math: they paid $149 for
 * Starter, and the $149 counts.
 */
export function deriveFlagshipBuyer(input: {
  owned: OwnedProductRow[];
  /** Full session dates from the tracker (B5c fullSessionDates). */
  fullSessionDates: string[];
}): FlagshipBuyer {
  const buyer = emptyFlagshipBuyer();
  const products = new Set(input.owned.map((r) => r.product));
  const completionDate = starterCompletionDate(input.fullSessionDates);
  buyer.completedStarter = completionDate !== null;
  buyer.completionDate = completionDate;

  const starterRow = input.owned
    .filter((r) => r.product === STARTER_PLAN_PRODUCT)
    .sort((a, b) => (a.created_at < b.created_at ? -1 : 1))[0];
  const membershipRows = input.owned
    .filter((r) => MEMBERSHIP_PRODUCTS.includes(r.product))
    .sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  const starterPath: StarterPath | null = !buyer.completedStarter
    ? null
    : starterRow &&
        membershipRows.length > 0 &&
        membershipRows[0].created_at <= starterRow.created_at
      ? "membership"
      : "standalone";
  buyer.starterPath = starterPath;

  const firstOf = (product: string): string | null => {
    const row = input.owned
      .filter((r) => r.product === product)
      .sort((a, b) => (a.created_at < b.created_at ? -1 : 1))[0];
    return row ? row.created_at.slice(0, 10) : null;
  };
  buyer.ownsBlock = products.has(FLAGSHIP_BLOCK_PRODUCT);
  buyer.blockPurchasedAt = firstOf(FLAGSHIP_BLOCK_PRODUCT);
  buyer.ownsProgramOnly = products.has(FLAGSHIP_PROGRAM_ONLY_PRODUCT);
  buyer.programOnlyPurchasedAt = firstOf(FLAGSHIP_PROGRAM_ONLY_PRODUCT);
  buyer.ownsPackage = products.has(FLAGSHIP_PACKAGE_PRODUCT);
  return buyer;
}

// ---------------------------------------------------------------------------
// The choice set (what the account page shows a Starter completer)
// ---------------------------------------------------------------------------

export type ChoiceOptionKey =
  | "package"
  | "program-only"
  | "block"
  | "membership";

export interface ChoiceSetOption {
  key: ChoiceOptionKey;
  name: string;
  detail: string;
  /** Price in cents, or null when already owned (omitted). */
  priceCents: number | null;
  /** "$763" / "$97 per 4 weeks" — the label the screen shows. */
  priceLabel: string;
  url: string;
  /** The package is flagged as the obvious choice (plan §2.10). */
  isObviousChoice: boolean;
  /** After-window price (the Q52 lapse), or null when the price
   *  does not lapse (block $147, membership $97/cycle). */
  afterWindowPriceCents: number | null;
}

export interface GatedChoiceRow {
  key: "free-147-plan" | "side-249-plans";
  name: string;
  /** Why it is not offered yet — shown in code, never as a pitch. */
  reason: string;
}

export interface CompleterChoiceSet {
  /** Is this member a Starter completer (18 full sessions)? The
   *  screen renders only when true — no pitch before the 18th
   *  full log (build-plan B10b gate). */
  completed: boolean;
  /** YYYY-MM-DD of the 18th full session log, or null. */
  completionDate: string | null;
  /** The ONE deadline: the day the Q52 lock ends, or null when no
   *  lock (no completer price to lock). */
  lockEndsDay: string | null;
  /** Live, buyable options (owned options omitted). */
  options: ChoiceSetOption[];
  /** Rows that exist in the design but are not offered yet. */
  gated: GatedChoiceRow[];
  /** The decided guarantee, stated once (Q62) — never a new promise. */
  guaranteeLine: string;
}

/** The decided guarantee line (Q62) — the only words the screen
 *  and the email use for it. */
export const GUARANTEE_LINE =
  "Finish the first 4-week block, retest on Day 42 — if your numbers don't improve, the price you paid comes back.";

function dollars(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US")}`;
}

/** After-window price for the package / program-only: list minus
 *  what they already paid (the block credit and the program-only
 *  credit survive the lapse — what they paid still credits).
 *  For a program-only owner the package's after-window price is
 *  the Q70(a) upgrade after the window: $300 list (unchanged),
 *  $737 completer membership, $849 standalone. */
function afterWindowPrice(
  buyer: FlagshipBuyer,
  listCents: number
): number {
  if (listCents === FLAGSHIP_LIST_CENTS && buyer.ownsProgramOnly) {
    if (!buyer.completedStarter) return PROGRAM_ONLY_UPGRADE_CENTS;
    const credit =
      buyer.starterPath === "standalone"
        ? STARTER_STANDALONE_CREDIT_CENTS
        : STARTER_MEMBERSHIP_CREDIT_CENTS;
    const paid =
      PROGRAM_ONLY_LIST_CENTS -
      (FLAGSHIP_COMPLETION_BONUS_CENTS + credit);
    return FLAGSHIP_LIST_CENTS - paid;
  }
  let price = listCents;
  if (buyer.ownsBlock) price -= FIRST_BLOCK_CENTS;
  return price;
}

/**
 * The completer choice set for this buyer. Returns
 * completed: false (and no options) for anyone who has not
 * finished Starter — the screen never pitches before the 18th
 * full log. Owned options are omitted, never pitched. The
 * membership option is the core tier ($97/cycle); the top tier is
 * the retention upgrade inside continuity (plan §2.10 ladder fix)
 * and is never the completer offer.
 */
export function choiceSetForBuyer(
  buyer: FlagshipBuyer,
  nowDay: string
): CompleterChoiceSet {
  const gated: GatedChoiceRow[] = [
    {
      key: "free-147-plan",
      name: "One $147 plan free",
      reason:
        "No DISTINCT $147 plan exists yet (Q47 / B10c) — the first block does not satisfy the branch",
    },
    {
      key: "side-249-plans",
      name: "$249 side plans",
      reason:
        "No side-plan content exists yet (S1) — no plan is shown or sold until its content exists",
    },
  ];
  if (!buyer.completedStarter) {
    return {
      completed: false,
      completionDate: null,
      lockEndsDay: null,
      options: [],
      gated,
      guaranteeLine: GUARANTEE_LINE,
    };
  }
  const lock = lockStatusFor(buyer, nowDay);
  const pkg = packagePriceFor(buyer, nowDay);
  const programOnly = programOnlyPriceFor(buyer, nowDay);
  const block = blockPriceFor(buyer);
  const upgrade = buyer.ownsProgramOnly
    ? programOnlyUpgradeFor(buyer, nowDay)
    : null;
  const options: ChoiceSetOption[] = [];

  if (pkg.cents !== null) {
    options.push({
      key: "package",
      name: "Flagship package",
      detail:
        "The whole Flagship — the program for life, the free year of Independent for Life at the top tier, 4 video form checks, and the founder price while you stay a member.",
      priceCents: pkg.cents,
      priceLabel:
        upgrade !== null
          ? `${dollars(upgrade.cents)} to upgrade`
          : dollars(pkg.cents),
      url: `${SITE}/flagship`,
      isObviousChoice: true,
      afterWindowPriceCents: afterWindowPrice(buyer, FLAGSHIP_LIST_CENTS),
    });
  }
  if (programOnly.cents !== null) {
    options.push({
      key: "program-only",
      name: "Flagship program-only",
      detail:
        "The same program for life — just the program, on its own. No free year, no video form checks, no founder price.",
      priceCents: programOnly.cents,
      priceLabel: dollars(programOnly.cents),
      url: `${SITE}/flagship`,
      isObviousChoice: false,
      afterWindowPriceCents: afterWindowPrice(buyer, PROGRAM_ONLY_LIST_CENTS),
    });
  }
  if (block.cents !== null) {
    options.push({
      key: "block",
      name: "Flagship first block",
      detail:
        "The first 4 weeks of the Flagship — 12 sessions. The taste of it. The $147 counts toward the package or the program-only if you upgrade.",
      priceCents: block.cents,
      priceLabel: dollars(block.cents),
      url: `${SITE}/flagship`,
      isObviousChoice: false,
      afterWindowPriceCents: null,
    });
  }
  options.push({
    key: "membership",
    name: MEMBERSHIP_PROGRAM_NAME,
    detail: `${MEMBERSHIP_CORE_TIER_NAME} — keep going with the tracker, the weekly check, and the next block. $97 per 4-week cycle.`,
    priceCents: MEMBERSHIP_CORE_CYCLE_CENTS,
    priceLabel: "$97 per 4 weeks",
    url: `${SITE}/flagship`,
    isObviousChoice: false,
    afterWindowPriceCents: null,
  });
  return {
    completed: true,
    completionDate: buyer.completionDate,
    lockEndsDay: lock.lockEndsDay,
    options,
    gated,
    guaranteeLine: GUARANTEE_LINE,
  };
}

/**
 * The ONE deadline line for the screen: the lock-end date and the
 * after-window prices, in one sentence. Null when no lock (the
 * completer prices are not on a clock — e.g. a program-only owner
 * whose upgrade window is the only clock; that clock is on the
 * package option itself).
 */
export function deadlineLineFor(set: CompleterChoiceSet): string | null {
  if (!set.completed || !set.lockEndsDay) return null;
  const pkg = set.options.find((o) => o.key === "package");
  const programOnly = set.options.find((o) => o.key === "program-only");
  const parts: string[] = [];
  if (pkg && pkg.afterWindowPriceCents !== null) {
    parts.push(`the package is ${dollars(pkg.afterWindowPriceCents)}`);
  }
  if (programOnly && programOnly.afterWindowPriceCents !== null) {
    parts.push(
      `the program-only is ${dollars(programOnly.afterWindowPriceCents)}`
    );
  }
  if (parts.length === 0) return null;
  return (
    `These prices are yours until ${set.lockEndsDay}. After that, ` +
    `${parts.join(" and ")} — and what you already paid still counts.`
  );
}

// ---------------------------------------------------------------------------
// The completion email ("You finished Starter") — DRAFT copy
// ---------------------------------------------------------------------------
//
// DRAFT, for Gavin's approval — the copy is owed, not approved, and
// is never presented as approved. Plain, short, encouraging, in
// Gavin's voice. Zero-contact: the plans as links, one primary
// button to the account choice screen, no reply prompt, no "book a
// call", no 1-to-1. The 4-week lock is stated plainly. The
// guarantee is the decided guarantee (Q62), stated once.

export interface CompletionEmailInput {
  email: string;
  /** The choice set for this member (from choiceSetForBuyer). */
  choiceSet: CompleterChoiceSet;
  /** YYYY-MM-DD today (for the lock line). */
  nowDay: string;
  /** Supplied by the caller from lib/newsletter.ts — the footer and
   *  unsubscribe link are the newsletter module's single source of
   *  truth, and this module does not import it (newsletter.ts pulls
   *  in the mailer, which the unit tests cannot load — the values
   *  arrive as inputs instead, and the choice-set endpoint passes
   *  them through). */
  unsubscribeUrl: string;
  footerBusiness: string;
  footerAddress: string;
}

export interface CompletionEmail {
  to: string;
  subject: string;
  preheader: string;
  headline: string;
  /** Rendered HTML (shared template — same as every other email). */
  html: string;
  /** Plain-text version, built from the same lines. */
  text: string;
  /** The one primary button: the account choice screen. */
  ctaUrl: string;
}

function emailLineForOption(o: ChoiceSetOption): string {
  return `<p style="margin: 0 0 12px;"><a href="${o.url}" style="color: #1D4ED8; text-decoration: underline;">${o.name} — ${o.priceLabel}</a><br><span style="color: #4B5563;">${o.detail}</span></p>`;
}

function textLineForOption(o: ChoiceSetOption): string {
  return `${o.name} — ${o.priceLabel}\n${o.detail}\n${o.url}`;
}

export function buildCompletionEmail(input: CompletionEmailInput): CompletionEmail {
  const set = input.choiceSet;
  const deadline = deadlineLineFor(set);
  const optionsHtml = set.options.map(emailLineForOption).join("\n");
  const optionsText = set.options.map(textLineForOption).join("\n\n");
  const lockLine = deadline ? `<p>${deadline}</p>` : "";
  const lockText = deadline ? `\n\n${deadline}` : "";
  const bodyHtml = [
    "<p>You did 18 sessions. That is the whole Starter plan, done.</p>",
    "<p>Here is what you earned:</p>",
    optionsHtml,
    lockLine,
    `<p>${GUARANTEE_LINE}</p>`,
  ]
    .filter(Boolean)
    .join("\n");
  const bodyText = [
    "You did 18 sessions. That is the whole Starter plan, done.",
    "",
    "Here is what you earned:",
    "",
    optionsText,
    lockText,
    "",
    GUARANTEE_LINE,
  ]
    .filter(Boolean)
    .join("\n");
  return {
    to: input.email,
    subject: COMPLETION_EMAIL_SUBJECT,
    preheader: "18 sessions. You did the work. Here is what you earned.",
    headline: "You finished Starter.",
    html: renderEmailTemplate({
      bodyHtml,
      headline: "You finished Starter.",
      preheader: "18 sessions. You did the work. Here is what you earned.",
      cta: { label: "See what you earned", url: `${SITE}/account` },
      unsubscribeUrl: input.unsubscribeUrl,
      footerBusiness: input.footerBusiness,
      footerAddress: input.footerAddress,
      source: "starter-completion",
    }),
    text: bodyText,
    ctaUrl: `${SITE}/account`,
  };
}

// ---------------------------------------------------------------------------
// The completion event + the send record (BLOCKED — the write waits
// on Gavin; no email is ever sent by this build)
// ---------------------------------------------------------------------------

/**
 * The completion event: the 18th full session log fired the
 * "starter-finished" milestone (B5c detectSessionMilestones). The
 * log-session response carries this flag — the send itself is a
 * gate, wired by a later build.
 */
export interface CompletionEvent {
  /** The "starter-finished" milestone fired on this log. */
  firedNow: boolean;
  /** YYYY-MM-DD of the 18th full session log, or null. */
  completionDate: string | null;
  /** The completion email is due (fired now and never sent). */
  emailDue: boolean;
}

export function completionEventFor(input: {
  milestonesFired: string[];
  fullSessionDates: string[];
  /** Has the completion email already been sent to this member? */
  alreadySent: boolean;
}): CompletionEvent {
  const completionDate = starterCompletionDate(input.fullSessionDates);
  const firedNow = input.milestonesFired.includes("starter-finished");
  return {
    firedNow,
    completionDate,
    emailDue: firedNow && !input.alreadySent,
  };
}

/**
 * The email_sends row for the completion email — the record to
 * write when the send path is approved (a later build wires the
 * send; this build writes nothing). One completion email per
 * member, ever: dedupe on (email, kind) before writing.
 * kind 'starter-completion', status 'sent' once Resend confirms
 * it, channel 'resend' (the Resend mailer, branch resend-mailer —
 * account/DNS deferred per Gavin, so the channel is named here,
 * not used here).
 */
export interface CompletionEmailSendRecord {
  email: string;
  kind: typeof COMPLETION_EMAIL_KIND;
  subject: typeof COMPLETION_EMAIL_SUBJECT;
  status: "pending";
  channel: "resend";
}

export function completionEmailSendRecord(email: string): CompletionEmailSendRecord {
  return {
    email: email.trim().toLowerCase(),
    kind: COMPLETION_EMAIL_KIND,
    subject: COMPLETION_EMAIL_SUBJECT,
    status: "pending",
    channel: "resend",
  };
}

/** Re-exported for the choice-set endpoint: the session count that
 *  completes Starter (B5c STARTER_SESSION_COUNT is the same value). */
export const COMPLETION_SESSIONS = FLAGSHIP_COMPLETION_SESSIONS;

/** The Q52 window length, in days (4 weeks). */
export const COMPLETION_LOCK_DAYS = FLAGSHIP_WINDOW_DAYS;

/** Days between two YYYY-MM-DD dates (re-exported for tests). */
export { daysBetween };
