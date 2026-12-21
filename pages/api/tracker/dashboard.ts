// GET /api/tracker/dashboard — "Your Numbers" dashboard data (Build 5c).
//
// Returns the member's own numbers, gated by tier (plan §6.9 / tiers
// Q25): free sees nothing computed (the UI hides the section); core
// sees their raw logs + the this-week view; top sees the full
// analytics. A member always sees everything they wrote — the raw
// logs are returned at any tier, including after lapse.
//
// 503 TRACKER_NOT_READY until lib/tracker-migration.sql is applied
// (Gavin's approval). No fake data, no silent failure.
import type { NextApiRequest, NextApiResponse } from "next";
import {
  computePersonalRecords,
  computeThisWeek,
  computeWeeklyVolume,
  computeWeightTrend,
  dayOf,
  evaluateConsistency,
  fullSessionDates,
  lastWeightsByExercise,
  nextMilestone,
  STATUS_NAMES,
  trackerScopeForTier,
} from "../../../lib/tracker";
import {
  detectAllMilestones,
  getSessionEmail,
  getTrackerSql,
  readMemberLogs,
  readTemplates,
  resolveTierForEmail,
  sessionsWithFullFlag,
  trackerTablesReady,
  writeMilestoneEvents,
} from "../../../lib/tracker-server";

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
  const scope = trackerScopeForTier(tier);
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
  const holdsMembership = tier !== "free";
  const nowDay = dayOf(new Date().toISOString());

  // Milestones are detected on read as well as on write, so a member
  // who earned one before this route existed still gets it — first
  // completion wins, and already-fired ones never refire.
  const newFires = detectAllMilestones(email, logs, fullDates, holdsMembership);
  if (newFires.length > 0) await writeMilestoneEvents(sql, email, newFires);
  const allEvents = [
    ...logs.events,
    ...newFires.map((f) => ({
      email,
      milestone: f.milestone,
      created_at: `${f.earnedDate}T12:00:00.000Z`,
    })),
  ];

  const consistency =
    cycleAnchorMonday !== null
      ? evaluateConsistency(fullDates, cycleAnchorMonday, allEvents, nowDay)
      : null;

  const setsWithDates = judged.flatMap((j) =>
    j.sets.map((s) => ({
      exercise_id: s.exercise_id,
      exercise: s.exercise,
      reps: s.reps,
      weight_lb: s.weight_lb === null ? null : Number(s.weight_lb),
      sessionDate: dayOf(j.session.logged_at),
    }))
  );

  const statuses = allEvents
    .filter((e) => STATUS_NAMES[e.milestone])
    .map((e) => ({
      milestone: e.milestone,
      label: STATUS_NAMES[e.milestone],
      earnedDate: dayOf(e.created_at),
    }));

  return res.status(200).json({
    tier,
    scope,
    privacy: "Your numbers are yours. Only you see them.",
    thisWeek: scope.canSeeThisWeek ? computeThisWeek(fullDates, nowDay) : null,
    analytics: scope.canSeeAnalytics
      ? {
          weeklyVolume: computeWeeklyVolume(setsWithDates),
          personalRecords: computePersonalRecords(setsWithDates),
          weightTrend: computeWeightTrend(
            logs.weights.map((w) => ({
              date: dayOf(w.weighed_at),
              weight_lb: Number(w.weight_lb),
            }))
          ),
          retestHistory: logs.retests,
          statuses,
          nextMilestone: nextMilestone(fullDates),
          totalFullSessions: fullDates.length,
        }
      : null,
    // Raw logs — always the member's own, at any tier, including after lapse.
    recentSessions: judged
      .slice(-10)
      .reverse()
      .map((j) => ({
        id: j.session.id,
        logged_at: j.session.logged_at,
        program: j.session.program,
        session_label: j.session.session_label,
        note: j.session.note,
        energy: j.session.energy,
        rpe: j.session.rpe,
        full: j.full,
        sets: j.sets,
      })),
    recentWeights: logs.weights.slice(-10).reverse().map((w) => ({
      weighed_at: w.weighed_at,
      weight_lb: Number(w.weight_lb),
      note: w.note,
    })),
    recentMeasurements: logs.measurements.slice(-10).reverse().map((m) => ({
      measured_at: m.measured_at,
      measurement: m.measurement,
      value: Number(m.value),
      unit: m.unit,
    })),
    recentMacros: logs.macros.slice(-10).reverse().map((m) => ({
      log_date: m.log_date,
      protein_g: m.protein_g === null ? null : Number(m.protein_g),
      carbs_g: m.carbs_g === null ? null : Number(m.carbs_g),
      fat_g: m.fat_g === null ? null : Number(m.fat_g),
      calories_kcal: m.calories_kcal === null ? null : Number(m.calories_kcal),
    })),
    lastWeights: lastWeightsByExercise(setsWithDates),
    templates: templates.map((t) => ({
      id: t.id,
      program: t.program,
      block_id: t.block_id,
      session_label: t.session_label,
      exercises: t.exercises,
    })),
    consistency,
    milestonesFiredNow: newFires,
  });
}
