// "Train 12, Get 4 Free" — tenure bonus program (Build: tenure upgrades).
//
// PURE logic + copy: no database, no env, no fetch, no email send.
// Every function here is testable without a database (see
// lib/tenure.test.ts). The data layer reads rows from Neon and calls
// these with already-judged inputs: this module consumes BANKED COMPLETE
// WEEKS (counted by the tracker, Build 5c) — it does not judge raw
// session/set/weight logs. The complete-week judge (every prescribed
// workout, every set with reps AND weight, weekly weigh-in) lives in the
// tracker; the weigh-in gate itself is a RULE (row 15 / U6-AQ2, DECIDED
// 2026-11-30: the gate stays), not code in this file.
//
// Sources (all under the goal's files/ dir):
// - tenure-bonus-program-design-DRAFT.md (the decided program)
// - tenure-bonus-train-12-improvement-evaluation-DRAFT.md (U1-U19, C1-C8)
// - alex-fixes-implementation-plan-DRAFT.md Part 1 (rows 3, 8-15, 31)
// - alex-suggestions-expanded-DRAFT.md (G13-G18, Ways 2-20)
// - tenure-bonus-program-audit-2-DRAFT.md (n-m1, n-m4, n-m5, n-m7, H1-H3)
//
// Status key used throughout: DECIDED = Gavin tapped it; PROPOSED =
// built to recommendation, not decided; OWED = named but not built,
// because the reward/content does not exist yet. Never present a
// PROPOSED item as decided.

// ---------------------------------------------------------------------------
// Program identity (DECIDED 2026-11-30, G10/G32)
// ---------------------------------------------------------------------------

/** Program name (DECIDED — Gavin tapped "Adopt 'Train 12, Get 4 Free'"). */
export const PROGRAM_NAME = "Train 12, Get 4 Free";

/** Marketing line (PROPOSED Q7 — both recs adopt). */
export const MARKETING_LINE = "Work out 12 weeks, get 4 weeks free.";

/** Complete weeks that earn one award of free weeks (DECIDED). */
export const WEEKS_PER_EARN = 12;
/** Free weeks granted per earn (DECIDED). */
export const FREE_WEEKS_PER_EARN = 4;
/** Maximum earns per calendar year (evaluation §1; audit §3). 52 weeks
 *  holds at most 4 full 12-week earns, so this cap is the natural max.
 *  NOTE: design §2.2 says "no cap on repeats" — the two wordings
 *  disagree; this constant follows the evaluation/audit's stated annual
 *  cap (4 earns = 16 free weeks/year) and the disagreement is flagged
 *  for the doc sweep, not silently resolved. */
export const MAX_EARNS_PER_YEAR = 4;
/** Free weeks earned per calendar year at the cap (4 earns x 4 weeks). */
export const MAX_FREE_WEEKS_PER_YEAR = 16;

// ---------------------------------------------------------------------------
// The milestone ladder — a reward every 6 weeks (U1, DECIDED 2026-11-30,
// 6-week cadence, G11). Rungs at 6, 12, 18, 24, 30, 36, 42, 48.
// ---------------------------------------------------------------------------

export interface TenureRung {
  /** Complete weeks at which the rung is reached. */
  weeks: number;
  /** Short name the counter uses for this rung (null = no name exists). */
  shortName: string | null;
  /** What the member gets. Null = OWED: a reward is owed at this rung
   *  but none is named yet; the rung must not be advertised as giving
   *  something it does not name. */
  reward: string | null;
  /** False while the reward is OWED or its content is undefined — the
   *  rung does not ship. */
  shipped: boolean;
  /** Why the rung is/is not shipped (source). */
  note: string;
}

/**
 * The ladder, as DECIDED. 6 = "Earning" label + bonus workout block;
 * 12 = 4 free weeks + 1 free Written Fix; 24 = 4 free weeks + label
 * upgrade; 36 = 4 free weeks. 18/30/42 rewards are OPEN (OWED).
 * 48 = 4 free weeks + the lifetime bonus (CA6, undefined) — the rung
 * does not ship until CA6 is named (evaluation §7).
 */
export const TENURE_LADDER: TenureRung[] = [
  {
    weeks: 6,
    shortName: "your bonus block",
    reward: "Status label (\"Earning\") + a bonus workout block",
    shipped: true,
    note: "U1 — DECIDED. The block itself is a grant (see grantBonusBlock); its exact workouts are NOT decided (B10 content decision) and are not invented here.",
  },
  {
    weeks: 12,
    shortName: "your free month",
    reward: "4 free weeks of membership + 1 free Written Fix",
    shipped: true,
    note: "U1 — DECIDED. The headline earn, unchanged.",
  },
  {
    weeks: 18,
    shortName: null,
    reward: null,
    shipped: false,
    note: "U1 — OWED (row 31). A reward is owed at every 6-week rung; the reward at 18 weeks is not named yet.",
  },
  {
    weeks: 24,
    shortName: "your free month",
    reward: "4 free weeks of membership + a label upgrade",
    shipped: true,
    note: "U1 — DECIDED. The label upgrade has no name yet (Gavin names labels); the upgrade is the visibly-better label, not a named one.",
  },
  {
    weeks: 30,
    shortName: null,
    reward: null,
    shipped: false,
    note: "U1 — OWED (row 31). Same as 18 weeks.",
  },
  {
    weeks: 36,
    shortName: "your free month",
    reward: "4 free weeks of membership",
    shipped: true,
    note: "U1 — DECIDED. The earn, repeated.",
  },
  {
    weeks: 42,
    shortName: null,
    reward: null,
    shipped: false,
    note: "U1 — OWED (row 31). Same as 18 weeks.",
  },
  {
    weeks: 48,
    shortName: null,
    reward: null,
    shipped: false,
    note: "U1 + U9/CA6 — OWED (row 31). 4 free weeks + the lifetime bonus; the lifetime bonus (CA6) is undefined, so the rung does not ship until it is named.",
  },
];

/** The next rung after `completeWeeks` banked, or null past the ladder. */
export function nextRung(completeWeeks: number): TenureRung | null {
  for (const rung of TENURE_LADDER) {
    if (rung.weeks > completeWeeks) return rung;
  }
  return null;
}

/** Shipped rungs the member has reached at `completeWeeks` banked. */
export function earnedRungs(completeWeeks: number): TenureRung[] {
  return TENURE_LADDER.filter((r) => r.shipped && r.weeks <= completeWeeks);
}

/** Rungs whose reward is OWED (named in the ladder, not built). */
export function owedRungs(): TenureRung[] {
  return TENURE_LADDER.filter((r) => !r.shipped);
}

/** Free weeks earned by `completeWeeks` banked (12 complete weeks = 4). */
export function freeWeeksEarned(completeWeeks: number): number {
  return Math.floor(completeWeeks / WEEKS_PER_EARN) * FREE_WEEKS_PER_EARN;
}

/** Free weeks for `earnsThisYear` earns in one calendar year, capped at
 *  the annual maximum (4 earns = 16 free weeks). */
export function annualFreeWeeks(earnsThisYear: number): number {
  return Math.min(earnsThisYear, MAX_EARNS_PER_YEAR) * FREE_WEEKS_PER_EARN;
}

/**
 * Weeks toward the NEXT 12-week earn, on the counter's 0-12 scale.
 * The counter resets to 0/12 after an earn (m1 / Way 12): at exactly 12,
 * 24, 36... banked weeks the member is 0 toward the next earn, not 12.
 */
export function weeksTowardNextEarn(completeWeeks: number): number {
  return completeWeeks % WEEKS_PER_EARN;
}

/** Weeks still to go until the next 12-week earn (12 at a fresh reset). */
export function weeksToNextEarn(completeWeeks: number): number {
  return WEEKS_PER_EARN - weeksTowardNextEarn(completeWeeks);
}

// ---------------------------------------------------------------------------
// Counter copy (U7 — earn email + counter name the next rung; n-m6 —
// the counter names ONE next rung, never a catalogue)
// ---------------------------------------------------------------------------

/**
 * Counter line (design §3.2, exact format):
 * "Train 12, Get 4 Free — 8 of 12 weeks done. 4 more weeks to your free month."
 */
export function counterLine(bankedWeeks: number): string {
  const toward = weeksTowardNextEarn(bankedWeeks);
  const more = weeksToNextEarn(bankedWeeks);
  return `${PROGRAM_NAME} — ${toward} of 12 weeks done. ${more} more weeks to your free month.`;
}

/**
 * The counter's one next-rung line (U7 / n-m6). Names the next rung and
 * what it gives. For an OWED rung (18/30/42/48) there is no reward to
 * name, so the line names the rung's week and says plainly the reward
 * is to be named — it never invents one. Past the ladder, the line
 * falls back to the repeating 12-week earn.
 */
export function nextRungLine(completeWeeks: number): string {
  const rung = nextRung(completeWeeks);
  if (rung === null) {
    return `${weeksToNextEarn(completeWeeks)} more weeks to your next free month.`;
  }
  const away = rung.weeks - completeWeeks;
  if (rung.reward !== null && rung.shortName !== null) {
    return `${away} more weeks to ${rung.shortName}.`;
  }
  return `${away} more weeks to week ${rung.weeks} — reward to be named.`;
}

// ---------------------------------------------------------------------------
// Status labels (Way 6 / AQ6 — DECIDED 2026-11-30: the label survives lapse)
// ---------------------------------------------------------------------------

/** The 6-week rung label (U1). */
export const EARNING_LABEL = "Earning";
/** The label earned with the free weeks (Gavin names it; DECIDED). */
export const FREE_MONTH_EARNER_LABEL = "Free Month Earner";

/** The earned label survives lapse (AQ6, DECIDED — Gavin: "Keep the label"). */
export function labelSurvivesLapse(label: string): boolean {
  return label === FREE_MONTH_EARNER_LABEL;
}

// ---------------------------------------------------------------------------
// The 6-week bonus workout block — UNLOCK/GRANT logic only (U1).
// The exact workouts are NOT decided (B10 content decision) — this module
// grants the slot, never the content. C8: the ladder names THAT a block
// arrives, not WHICH block — the block's identity is a surprise, so it
// is null here by design, not by omission.
// ---------------------------------------------------------------------------

export interface BonusBlockGrant {
  granted: boolean;
  /** The grant slot. The block's workouts are not decided; no workout
   *  content is named, listed, or implied anywhere in this module. */
  blockId: string;
  /** False until the B10 content decision names the workouts. */
  contentDecided: boolean;
  /** The block's name — null: the surprise is the WHICH, not the
   *  existence (C8 / Way 16). Named at reveal, never in the ladder. */
  blockName: string | null;
}

export const TENURE_BONUS_BLOCK_ID = "tenure-bonus-block";

/**
 * Grants the 6-week bonus workout block once, at 6 complete weeks.
 * Returns granted:false below 6 weeks or when already granted.
 */
export function grantBonusBlock(
  completeWeeks: number,
  alreadyGranted: boolean,
): BonusBlockGrant {
  const granted = completeWeeks >= 6 && !alreadyGranted;
  return {
    granted,
    blockId: TENURE_BONUS_BLOCK_ID,
    contentDecided: false,
    blockName: null,
  };
}

// ---------------------------------------------------------------------------
// Double Week (C2) — one complete week counts twice, announced in advance,
// max 4/year. The cap is the guard and is enforced here, not in copy.
// ---------------------------------------------------------------------------

/** Maximum Double Weeks per calendar year (C2 — the guard). */
export const DOUBLE_WEEKS_PER_YEAR_MAX = 4;

/** The counter line shown during a live Double Week (C2, exact). */
export const DOUBLE_WEEK_LINE = "Double Week — this week counts twice.";

/** Whether another Double Week may be declared this year. */
export function canDeclareDoubleWeek(doubleWeeksUsedThisYear: number): boolean {
  return doubleWeeksUsedThisYear < DOUBLE_WEEKS_PER_YEAR_MAX;
}

export interface BankWeekInput {
  /** True only when this week is a declared Double Week. */
  isDoubleWeek: boolean;
  /** A Double Week counts double only when announced in advance (C2).
   *  An unannounced double week is a surprise the member cannot plan
   *  around, so it banks as a normal week. */
  announced: boolean;
  /** Double Weeks already used this calendar year (the cap's count). */
  doubleWeeksUsedThisYear: number;
}

/**
 * Weeks banked by one complete week. 2 during an announced Double Week
 * inside the 4/year cap; 1 otherwise. A Double Week past the cap banks
 * 1 — the cap is enforced, never silently exceeded.
 */
export function bankWeekIncrement(input: BankWeekInput): number {
  if (
    input.isDoubleWeek &&
    input.announced &&
    canDeclareDoubleWeek(input.doubleWeeksUsedThisYear)
  ) {
    return 2;
  }
  return 1;
}

// ---------------------------------------------------------------------------
// Cohort line (C1) — aggregates only, never a rank, never one member's
// numbers. Renders ONLY from real logs, and ONLY when the group is >= 10
// (the aggregates boundary, DECIDED Q33/Q43). Below 10: nothing — no
// number, no placeholder.
// ---------------------------------------------------------------------------

export interface CohortInput {
  /** Real group size (members). Below 10 the line does not render. */
  groupSize: number;
  /** Real count of members who trained 3 times this week. */
  trainedThriceThisWeek: number;
}

/** "2,431 members trained 3 times this week" — or null below 10. */
export function cohortLine(input: CohortInput): string | null {
  if (input.groupSize < 10) return null;
  return `${input.trainedThriceThisWeek.toLocaleString("en-US")} members trained 3 times this week.`;
}

// ---------------------------------------------------------------------------
// Share line + referral link at the earn (C3) and the referral ask (C6)
// ---------------------------------------------------------------------------

/**
 * The share line (C3, exact): the member's own win, in their own words
 * — only what the member did, no invented result, no invented number.
 */
export function shareLine(completeWeeks: number): string {
  return `I trained ${completeWeeks} weeks and earned a free month — Independent for Life.`;
}

export interface ShareLineResult {
  line: string;
  /** The referral link. Null until the referral system (B3) ships —
   *  until then the line ships WITHOUT the link (C3). */
  referralUrl: string | null;
}

/** Share line + referral link at the earn (C3). */
export function shareLineWithReferral(
  completeWeeks: number,
  referralUrl: string | null,
): ShareLineResult {
  return { line: shareLine(completeWeeks), referralUrl };
}

/** The referral ask (C6 / Way 5, exact approved copy, PP email 3 P.P.S.). */
export const REFERRAL_ASK_LINE =
  "Know someone over 50 who could use this? Send them the free guide.";

// ---------------------------------------------------------------------------
// Perfect-month badge (C5) — display-only, never a gate, never a rung.
// 4 complete weeks in a calendar month. It lives on the account page
// ONLY — never in the counter, never in the earn email, never in the
// ladder (the guard: months must never share a line with weeks).
// ---------------------------------------------------------------------------

/** Badge name (C5). */
export const PERFECT_MONTH_BADGE = "Perfect Month";

/**
 * Whether the member earned the Perfect Month badge for `year`/`month`
 * (month 1-12). `completeWeekMondays` are YYYY-MM-DD Mondays of
 * complete weeks; a week belongs to the month its Monday falls in.
 * Display-only: the return value never changes the counter or any earn.
 */
export function hasPerfectMonth(
  completeWeekMondays: string[],
  year: number,
  month: number,
): boolean {
  const prefix = `${year}-${String(month).padStart(2, "0")}-`;
  let count = 0;
  for (const monday of completeWeekMondays) {
    if (monday.startsWith(prefix)) count += 1;
  }
  return count >= 4;
}

// ---------------------------------------------------------------------------
// Copy fixes U8–U19 (evaluation §3 table + expanded doc; exact wording
// carried verbatim where the source gives it)
// ---------------------------------------------------------------------------

/**
 * U8 (M1/G15 — headline qualifier, exact): the headline carries
 * "Top tier · Flagship" in the same sentence whenever it appears
 * outside the /monthly price context. On /monthly the line stays next
 * to the top-tier price, unqualified.
 */
export function headline(context: "monthly" | "elsewhere"): string {
  if (context === "monthly") return MARKETING_LINE;
  return "Top tier: work out 12 weeks, get 4 weeks free (the Flagship program).";
}

/**
 * U10 (m5 — Flagship purchase moment, evaluation wording, exact shape):
 * at Flagship purchase, the page shows the banked weeks the purchase
 * just unlocked. Parameterized by the real banked count — the "7" in
 * the source example is the guide (1) + Starter (6) bank, not a fixed
 * number. Shown only to buyers who hold the top tier (Way 4 condition:
 * the Flagship alone does not make a buyer top tier); null otherwise.
 */
export function flagshipPurchaseMomentLine(
  bankedWeeks: number,
  isTopTier: boolean,
): string | null {
  if (!isTopTier) return null;
  return `Your ${bankedWeeks} banked weeks now count toward your free month.`;
}

/** U10's purchase-confirmation line (Way 4, exact). Same top-tier gate. */
export function flagshipPurchaseConfirmationLine(
  isTopTier: boolean,
): string | null {
  if (!isTopTier) return null;
  return "Your training now earns free months.";
}

/**
 * U11 (M3 — first-month value): the counter starts from day one and a
 * $37 first-month member sees it counting their Starter weeks. The
 * counter line itself is counterLine(); this is the first-month note
 * the design leaves open (Way 9): Starter sessions count "toward the
 * Flagship". The $37 first month banks 4 of 12 weeks under branch A.
 */
export const FIRST_MONTH_COUNTER_NOTE =
  "Your Starter weeks count toward your free month — your first month banks 4 of 12 weeks.";

/**
 * U12 (Way 20 — 6/12-cycle line, exact first half): the line under the
 * counter naming the 6-cycle bonus. The 12-cycle half is WITHHELD here
 * on purpose: the lifetime bonus is undefined (CA6), and a line naming
 * it would promise something undefined. See twelveCycleLine().
 */
export const SIX_CYCLE_LINE =
  "At 6 cycles: a free Written Fix and a discount step.";

/**
 * U12, 12-cycle half: null until CA6 defines the lifetime bonus.
 * (Way 20: "the line must not name the lifetime bonus until it is
 * defined, or it must name only the 6-cycle bonus until the 12-cycle
 * bonus exists.")
 */
export function twelveCycleLine(): string | null {
  return null;
}

/**
 * U13 (Way 15 — annual welcome line, exact quoted phrase): the annual
 * buyer's welcome email states the +28-day extension in one line.
 * Copy only — it must not precede the +28-day mechanism existing.
 */
export const ANNUAL_WELCOME_LINE =
  "Your free weeks extend your paid-through date.";

/**
 * U14 (n-m1 — land-vs-start rule, exact dates form): every mention of
 * the free weeks states the dates, never "your free weeks land now"
 * without them. The free weeks LAND at the earn moment but START at
 * the next cycle boundary (design §2.3) — the dates are the simplest
 * true statement of the reward.
 */
export function earnDatesLine(oldChargeDate: string, newChargeDate: string): string {
  return `Your next charge moved from ${oldChargeDate} to ${newChargeDate}.`;
}

/**
 * U15 (n-m5 — plain-words full-rules text): the actual printed text the
 * simplicity check runs on, written from design §2 in its own words.
 * The counter is the primary surface; this is the full rules page.
 */
export function plainWordsRules(): string {
  return [
    "Train 12, Get 4 Free — the full rules, in plain words.",
    "Train the Flagship program 3 times a week for 12 weeks — every set, every workout, weigh in once a week — and your next 4 weeks are free.",
    "A week counts when you do every workout in your plan that week, log every set with its reps and weight, and weigh in once that week. Miss a workout and the week does not count — but nothing is lost, the count just waits.",
    "Your guide week and your Starter weeks count too, from day one. The free weeks are for top-tier members who own the Flagship — if you are not top tier yet, your weeks wait for you until you are.",
    "It repeats every 12 weeks, forever. The free weeks land by themselves — no forms, no claiming. Your next charge moves 4 weeks later, and we tell you the dates.",
    "If you cancel, your training weeks stay on your account, and your Free Month Earner label stays too. Your founding price, your tenure streak, and your earned discounts do not.",
  ].join("\n");
}

/**
 * U16 (n-m7 — cancellation-page line, exact design §2.5 sentence,
 * with AQ6 DECIDED: the label survives lapse, so it is in the line).
 */
export const CANCELLATION_PAGE_LINE =
  "Your training weeks toward your free month stay on your account, and your Free Month Earner label stays too. Your founding price, your tenure streak, and your earned discounts do not.";

/** U17 (H1 — guide PDF line, exact): points the member to the app to log. */
export const GUIDE_PDF_LINE =
  "Log your sessions in the app — your weeks count toward a free month.";

/**
 * U18 (n-m4 — thresholds for the §8 metrics): the design's nine metrics
 * gain a threshold line each — stated as a rule, with the NUMBERS set
 * at the first monthly review after the first earn data exists. No
 * threshold number is invented here: there is no earn-rate data, no
 * members, and a threshold set without a baseline is a guess.
 */
export interface TenureMetricThreshold {
  metric: string;
  threshold: number | null;
  setAt: string;
}

export const TENURE_METRIC_THRESHOLDS: TenureMetricThreshold[] = [
  { metric: "earn rate", threshold: null, setAt: "first monthly review after the first earn data exists" },
  { metric: "data completeness", threshold: null, setAt: "first monthly review after the first earn data exists" },
  { metric: "analytics engagement", threshold: null, setAt: "first monthly review after the first earn data exists" },
  { metric: "weigh-in coverage", threshold: null, setAt: "first monthly review after the first earn data exists" },
  { metric: "weeks-to-earn distribution", threshold: null, setAt: "first monthly review after the first earn data exists" },
  { metric: "retention by earn status", threshold: null, setAt: "first monthly review after the first earn data exists" },
  { metric: "grants delivered vs grants earned", threshold: null, setAt: "first monthly review after the first earn data exists" },
  { metric: "first-month-to-paid conversion", threshold: null, setAt: "first monthly review after the first earn data exists" },
  { metric: "founding holders still active", threshold: null, setAt: "first monthly review after the first earn data exists" },
];

/** True only once every §8 metric has a real (measured) threshold. */
export function thresholdsReady(): boolean {
  return TENURE_METRIC_THRESHOLDS.every((m) => m.threshold !== null);
}

// ---------------------------------------------------------------------------
// U19 cleanups (m2, m3, m6)
// ---------------------------------------------------------------------------

/**
 * U19 (m3): a session logged across two days counts on the day it
 * STARTED. Input is an ISO timestamp; the day is its UTC calendar date
 * (weeks are Monday–Sunday on YYYY-MM-DD strings in UTC, as in the
 * tracker). m2 (remove the "membership block" wording) is a doc edit
 * with no code — recorded in the ledger, not here.
 */
export function sessionDayFromTimestamp(startedAt: string): string {
  return startedAt.slice(0, 10);
}

/** U19 (m6): the Written Fix cap that bounds the stacking rule (§2.7).
 *  The design's cap reference is corrected to the form-check 5/week cap. */
export const FORM_CHECK_CAP_PER_WEEK = 5;
/** Free Written Fix redemptions inside that cap (max 2/week). */
export const FREE_WRITTEN_FIX_CAP_PER_WEEK = 2;

// ---------------------------------------------------------------------------
// C7 — Starter-completion milestone (G18). Finishing Starter earns a
// status label + a bonus workout block (zero-marginal-cost, NEVER a free
// month — G17 failed). Verified by the 18th full session log. The label
// is UNNAMED (Gavin names it) and must not duplicate the ladder's
// 6-week "Earning" label — one label family, not two — so it is null
// here until he names it. The block's workouts are not decided either.
// ---------------------------------------------------------------------------

export const STARTER_BONUS_BLOCK_ID = "starter-bonus-block";
/** Starter is 6 weeks, 18 sessions, 3x/week (tracker STARTER_SESSION_COUNT). */
export const STARTER_SESSION_COUNT = 18;

export interface StarterMilestone {
  earned: boolean;
  /** Null: Gavin names the label. Never invented here. */
  labelName: string | null;
  blockId: string;
  /** False until the B10 content decision names the workouts. */
  blockContentDecided: boolean;
}

/** Fires once, at the 18th full Starter session log. */
export function starterCompletionMilestone(
  fullStarterSessions: number,
  alreadyGranted: boolean,
): StarterMilestone {
  return {
    earned: fullStarterSessions >= STARTER_SESSION_COUNT && !alreadyGranted,
    labelName: null,
    blockId: STARTER_BONUS_BLOCK_ID,
    blockContentDecided: false,
  };
}

// ---------------------------------------------------------------------------
// The earn email (U7 + C3 + C6 + U14, composed).
// Design §3.3's base lines, verbatim: "You trained 12 weeks. Your next
// 4 weeks are free." + the dates line. U7 ADDS the next-rung line (the
// old "No upsell, no next rung" rule is superseded for the next rung —
// G14); C3 adds the share line; C6 adds the referral ask (a favour, not
// a pitch — Way 5). No email is sent from this module.
// ---------------------------------------------------------------------------

export interface EarnEmailInput {
  completeWeeks: number;
  oldChargeDate: string;
  newChargeDate: string;
  /** Null until the referral system (B3) ships — the share line then
   *  ships without the link (C3). */
  referralUrl: string | null;
}

export interface EarnEmail {
  subject: string;
  lines: string[];
}

/** Builds the earn email's subject + lines. Pure copy — sends nothing. */
export function buildEarnEmail(input: EarnEmailInput): EarnEmail {
  const lines: string[] = [
    `You trained ${input.completeWeeks} weeks. Your next 4 weeks are free.`,
    earnDatesLine(input.oldChargeDate, input.newChargeDate),
    nextRungLine(input.completeWeeks),
    shareLine(input.completeWeeks),
  ];
  if (input.referralUrl !== null) {
    lines.push(input.referralUrl);
  }
  lines.push(REFERRAL_ASK_LINE);
  return {
    subject: `You trained ${input.completeWeeks} weeks. Your next 4 weeks are free.`,
    lines,
  };
}
