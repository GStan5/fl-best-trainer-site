// GET /api/tracker/banked-weeks — the "Train 12, Get 4 Free"
// banked-weeks counter (implementation plan Part 1 rows 4–7, 12, 14;
// evaluation U2–U5, C4; design §2.1/§3.2).
//
// Returns the member's own banked weeks, computed from their logs
// at render ($0, no new table) by the pure functions in
// lib/tracker.ts — the same log data the dashboard route uses.
// Visible to ANY tier: branch A banks from day one, whatever the
// tier, and the counter shows to anyone banking (evaluation U2).
//
// 503 TRACKER_NOT_READY until lib/tracker-migration.sql is applied
// (Gavin's approval) — same gate as the dashboard route. No fake
// data, no silent failure. Read-only: this route never writes.
import type { NextApiRequest, NextApiResponse } from "next";
import {
  addDays,
  annualHorizonLine,
  bankedStreakLine,
  bankedWeeksCounterLine,
  buildProgressReveal,
  computeBankedWeeks,
  computeNextUp,
  dayOf,
  displayStreakWeeks,
  computeBankedStreak,
  earnShareLine,
  firstMonthValueLine,
  fullSessionDates,
  mondayOf,
  nextRungLine,
  progressRevealLines,
  purchaseMomentLine,
  STARTER_SESSION_COUNT,
  TENURE_CYCLE_LINE,
  TENURE_LAND_LINE,
  TENURE_PLAIN_RULES,
  tenureBankingProgram,
  tenureLabels,
  weekKey,
} from "../../../lib/tracker";
import {
  FLAGSHIP_BLOCK_PRODUCT,
  FLAGSHIP_PACKAGE_PRODUCT,
  FLAGSHIP_PROGRAM_ONLY_PRODUCT,
  STARTER_PLAN_PRODUCT,
} from "../../../lib/completion";
import {
  getSessionEmail,
  getTrackerSql,
  readMemberLogs,
  readOwnedProducts,
  readTemplates,
  resolveTierForEmail,
  sessionsWithFullFlag,
  trackerTablesReady,
} from "../../../lib/tracker-server";

const FLAGSHIP_PRODUCTS = [
  FLAGSHIP_PACKAGE_PRODUCT,
  FLAGSHIP_PROGRAM_ONLY_PRODUCT,
  FLAGSHIP_BLOCK_PRODUCT,
];

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const sql = await getTrackerSql();
  if (!sql) {
    return res.status(503).json({
      error: "TRACKER_NOT_READY",
      message: "The tracker database is not configured.",
    });
  }
  const email = await getSessionEmail(req, res);
  if (!email) return res.status(401).json({ error: "Unauthorized" });
  const { ready, missing } = await trackerTablesReady(sql);
  if (!ready) {
    return res.status(503).json({
      error: "TRACKER_NOT_READY",
      message:
        `Your Numbers is being set up — the tracker tables are not created yet (missing: ${missing.join(", ")}). ` +
        "No data has been lost; nothing is logged until the tables exist.",
    });
  }

  const { tier, cycleAnchorMonday } = await resolveTierForEmail(sql, email);
  const owned = await readOwnedProducts(sql, email);
  const products = new Set(owned.map((r) => r.product));
  const ownsFlagship = FLAGSHIP_PRODUCTS.some((p) => products.has(p));
  const flagshipRow = owned
    .filter((r) => FLAGSHIP_PRODUCTS.includes(r.product))
    .sort((a, b) => (a.created_at < b.created_at ? -1 : 1))[0];
  const flagshipOwnedSinceDay = flagshipRow
    ? dayOf(flagshipRow.created_at)
    : null;
  const ownsStarter = products.has(STARTER_PLAN_PRODUCT);
  const canCollect = tier === "top" && ownsFlagship;

  const logs = await readMemberLogs(sql, email);
  const templates = await readTemplates(sql);
  const templatesByKey = new Map(
    templates.map((t) => [
      `${t.program}|${t.block_id ?? ""}|${t.session_label}`,
      t,
    ])
  );
  const judged = sessionsWithFullFlag(logs, templatesByKey);
  const fullDates = fullSessionDates(
    judged.map((j) => ({ logged_at: j.session.logged_at, full: j.full }))
  );
  const nowDay = dayOf(new Date().toISOString());

  const templatesByProgram = new Map<string, string[]>();
  for (const t of templates) {
    const labels = templatesByProgram.get(t.program) ?? [];
    if (!labels.includes(t.session_label)) labels.push(t.session_label);
    templatesByProgram.set(t.program, labels);
  }

  const banked = computeBankedWeeks({
    sessions: judged.map((j) => ({
      program: j.session.program,
      logged_at: j.session.logged_at,
      full: j.full,
      session_label: j.session.session_label,
    })),
    weightDays: logs.weights.map((w) => dayOf(w.weighed_at)),
    templatesByProgram,
    flagshipOwnedSinceDay,
    nowDay,
  });

  // The program the member is training now: Flagship if owned,
  // else Starter, else the guide (the funnel's order).
  const loggedPrograms = new Set(
    judged.map((j) => tenureBankingProgram(j.session.program)).filter((p): p is string => p !== null)
  );
  const currentProgram = ownsFlagship
    ? "flagship"
    : ownsStarter || loggedPrograms.has("starter")
      ? "starter"
      : "guide";

  const thisMonday = mondayOf(nowDay);
  const thisWeekFullLabels = judged
    .filter(
      (j) =>
        j.full &&
        tenureBankingProgram(j.session.program) === currentProgram &&
        weekKey(dayOf(j.session.logged_at)) === thisMonday &&
        j.session.session_label !== null
    )
    .map((j) => j.session.session_label as string);
  const hasWeighInThisWeek = logs.weights.some(
    (w) => weekKey(dayOf(w.weighed_at)) === thisMonday
  );

  const nextUp = computeNextUp({
    currentProgram,
    templateLabels: templatesByProgram.get(currentProgram) ?? [],
    thisWeekFullLabels,
    bankedWeeks: banked.bankedWeeks,
    fullDates,
    hasWeighInThisWeek,
    nowDay,
  });

  const setsWithDates = judged.flatMap((j) =>
    j.sets.map((s) => ({
      exercise_id: s.exercise_id,
      exercise: s.exercise,
      reps: s.reps,
      weight_lb: s.weight_lb === null ? null : Number(s.weight_lb),
      sessionDate: dayOf(j.session.logged_at),
    }))
  );
  const reveal = buildProgressReveal({
    sets: setsWithDates,
    weights: logs.weights.map((w) => ({
      date: dayOf(w.weighed_at),
      weight_lb: Number(w.weight_lb),
    })),
    fullDates,
    bankedWeeks: banked.bankedWeeks,
    nowDay,
  });

  const isFirstCycle =
    cycleAnchorMonday !== null && nowDay < addDays(cycleAnchorMonday, 28);

  // The rendered copy lives in lib/tracker.ts (one source for the
  // words); the route ships the strings so the account component
  // stays dumb. Null lines are omitted by the component, never
  // rendered as placeholders.
  const streak = displayStreakWeeks(
    computeBankedStreak(banked.bankedWeekMondays, nowDay)
  );
  const lines = {
    counter: bankedWeeksCounterLine(banked, canCollect),
    nextRung: nextRungLine(banked),
    nextUp: nextUp.line,
    annualHorizon: annualHorizonLine(banked),
    streak: bankedStreakLine(banked.bankedWeekMondays, nowDay),
    purchaseMoment: purchaseMomentLine(banked, canCollect),
    firstMonthValue: firstMonthValueLine(banked, isFirstCycle, tier),
    reveal: progressRevealLines(reveal),
    share: earnShareLine(banked.bankedWeeks),
    cycle: TENURE_CYCLE_LINE,
    land: TENURE_LAND_LINE,
    plainRules: TENURE_PLAIN_RULES,
  };

  return res.status(200).json({
    tier,
    canCollect,
    ownsFlagship,
    currentProgram,
    isFirstCycle,
    completedStarter: fullDates.length >= STARTER_SESSION_COUNT,
    totalFullSessions: fullDates.length,
    banked,
    nextUp,
    reveal,
    streak,
    labels: tenureLabels(banked.bankedWeeks, fullDates.length),
    lines,
  });
}
