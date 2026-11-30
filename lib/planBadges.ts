// Plan-page badges + guarantee copy (plan §2.10 / §2.11, DECIDED 2026-11-30).
// Pure functions, no DB. Run with: npm test (node --test).
//
// Three badges, no more — a buyer sees in one look what the plan includes:
//   TEST — this plan has a test (baseline + retest).
//   EARN-BACK — premium members earn their money back on completing the plan,
//     ONLY where it applies, stated as the premium terms — never a promise
//     to every buyer.
//   GUARANTEE — money back if you don't see results after COMPLETING the
//     entire workout. ONLY on plans with a decided guarantee shape.
// A badge never appears where its rule does not apply. In particular:
//   - the 4-Week Membership gets TEST + EARN-BACK and NO guarantee badge —
//     its guarantee shape is OWED (an ongoing subscription with no finish);
//     do not invent one.
//   - the free guide gets NO badge yet — its test is OWED (plan §1 rule 12);
//     TEST only once its test is defined.

export type PlanId = "guide" | "starter" | "flagship" | "side-plan" | "membership";

export type BadgeKind = "test" | "earn-back" | "guarantee";

export interface PlanBadge {
  kind: BadgeKind;
  /** Short label shown on the badge itself. */
  label: string;
  /** One plain-words line shown beside / under the badge. */
  detail: string;
}

const TEST_BADGE: PlanBadge = {
  kind: "test",
  label: "Tested",
  detail:
    "This plan has a test — measure Day 1, retest at the end, and see your numbers improve.",
};

const GUARANTEE_BADGE: PlanBadge = {
  kind: "guarantee",
  label: "Money-back guarantee",
  detail:
    "Finish the plan and retest. If your numbers don't improve, the price you paid comes back.",
};

/** The per-plan badge set, exactly as decided (plan §2.11). */
export const PLAN_BADGES: Record<PlanId, PlanBadge[]> = {
  // Free guide: no badge until its test exists (OWED — plan §1 rule 12).
  guide: [],
  starter: [TEST_BADGE, GUARANTEE_BADGE],
  // Flagship (package / program-only / first block): TEST + GUARANTEE
  // (first-block guarantee, Q62). No earn-back — the tenure earn lives
  // on the membership page, not here.
  flagship: [TEST_BADGE, GUARANTEE_BADGE],
  // $249 side plans: TEST + GUARANTEE + EARN-BACK, stated as the premium
  // terms — never a promise to every buyer (core pays $249, no money-back).
  "side-plan": [
    TEST_BADGE,
    {
      kind: "earn-back",
      label: "Earn-back — premium members",
      detail:
        "Premium members: $149, money back when you finish the first 8 weeks. Core members pay $249, no money-back.",
    },
    GUARANTEE_BADGE,
  ],
  // 4-Week Membership: TEST (retesting every 3 cycles is its measurement
  // under rule 12) + EARN-BACK (tenure earn: top-tier + Flagship owners,
  // 4 free weeks per 12 complete weeks). NO guarantee badge — no decided
  // shape (OWED).
  membership: [
    {
      ...TEST_BADGE,
      detail:
        "Retesting every 3 cycles — your numbers, tracked over time, on your own rhythm.",
    },
    {
      kind: "earn-back",
      label: "Earn-back — Train 12, Get 4 Free",
      detail:
        "Top-tier members who own the Flagship earn 4 free weeks for every 12 complete weeks they train.",
    },
  ],
};

export function badgesForPlan(planId: PlanId): PlanBadge[] {
  return PLAN_BADGES[planId];
}

/**
 * The guarantee copy for a plan page (plan §2.10, exactly as decided).
 * Returns null where no guarantee copy belongs: the free guide (nothing
 * was paid to refund) and the 4-Week Membership (no decided guarantee
 * shape — OWED; do not invent one).
 */
export function guaranteeCopyForPlan(planId: PlanId): string | null {
  switch (planId) {
    case "starter":
      return (
        "Finish all 18 sessions and retest on Day 42. If your numbers " +
        "didn't improve, email us for a full refund of the price you paid " +
        "— $37 on the first-month path, $149 on the standalone path."
      );
    case "flagship":
      return (
        "Finish the first 4-week block and retest on Day 42. If your " +
        "numbers didn't improve, email us for a full refund of the price " +
        "you paid — $147 for the block. The guarantee follows the version " +
        "you hold: after upgrading to the package, the refund is the " +
        "price paid for the package."
      );
    case "side-plan":
      return (
        "Finish the first 8 weeks and retest at the end. If your numbers " +
        "didn't improve, email us for a full refund of the $249."
      );
    case "guide":
    case "membership":
      return null;
  }
}
