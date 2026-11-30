// POST /api/tracker/log-macros — log a day's macros (Build 5c).
// One row per member per day (unique on email + log_date); the member
// updates the day's totals through the day. No targets prescribed,
// never says what to eat. Calories blank = computed as
// protein*4 + carbs*4 + fat*9. Fires the first-7-macro-days status
// and the 4-week macro streak ("Macro Tracker") — labels only.
import type { NextApiRequest, NextApiResponse } from "next";
import {
  detectTrackingStatuses,
  getSessionEmail,
  getTrackerSql,
  normalizeTrackerEmail,
  readMemberLogs,
  resolveTierForEmail,
  sessionsWithFullFlag,
  trackerTablesReady,
  writeMilestoneEvents,
} from "../../../lib/tracker-server";
import {
  fullSessionDates,
  macroCalories,
  trackerScopeForTier,
} from "../../../lib/tracker";

/** A macro field: null when blank, a number when valid, undefined when invalid. */
function numOrNull(v: unknown): number | null | undefined {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "number" || v < 0 || v > 10000) return undefined;
  return v;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const sql = await getTrackerSql();
  if (!sql) {
    return res.status(503).json({ error: "TRACKER_NOT_READY", message: "The tracker database is not configured." });
  }
  const email = await getSessionEmail(req, res);
  if (!email) return res.status(401).json({ error: "Unauthorized" });
  const { ready, missing } = await trackerTablesReady(sql);
  if (!ready) {
    return res.status(503).json({
      error: "TRACKER_NOT_READY",
      message: `Your Numbers is being set up — the tracker tables are not created yet (missing: ${missing.join(", ")}).`,
    });
  }
  const { tier } = await resolveTierForEmail(sql, email);
  if (!trackerScopeForTier(tier).canLogInputs) {
    return res.status(403).json({
      error: "TRACKER_NOT_INCLUDED",
      message: "Macro logging is part of 4-Week Membership. The free tier does not include the tracker.",
    });
  }
  const body = req.body ?? {};
  const logDate =
    typeof body.log_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.log_date)
      ? body.log_date
      : new Date().toISOString().slice(0, 10);
  const protein = numOrNull(body.protein_g);
  const carbs = numOrNull(body.carbs_g);
  const fat = numOrNull(body.fat_g);
  const calories = numOrNull(body.calories_kcal);
  if (
    protein === undefined ||
    carbs === undefined ||
    fat === undefined ||
    calories === undefined
  ) {
    return res.status(400).json({ error: "Macro values must be numbers of 0 or more, or left blank." });
  }
  const caloriesOut = calories ?? macroCalories(protein, carbs, fat);

  const rows = (await sql`
    INSERT INTO macro_logs
      (email, log_date, protein_g, carbs_g, fat_g, calories_kcal, source)
    VALUES (
      ${normalizeTrackerEmail(email)}, ${logDate}, ${protein}, ${carbs}, ${fat},
      ${caloriesOut}, 'web'
    )
    ON CONFLICT (email, log_date) DO UPDATE SET
      protein_g = EXCLUDED.protein_g,
      carbs_g = EXCLUDED.carbs_g,
      fat_g = EXCLUDED.fat_g,
      calories_kcal = EXCLUDED.calories_kcal,
      updated_at = now()
    RETURNING id
  `) as unknown as Array<{ id: number }>;

  const logs = await readMemberLogs(sql, email);
  const judged = sessionsWithFullFlag(logs, new Map());
  const fullDates = fullSessionDates(
    judged.map((j) => ({ logged_at: j.session.logged_at, full: j.full }))
  );
  const fires = detectTrackingStatuses(
    email,
    logs.weights,
    logs.macros,
    fullDates,
    tier !== "free",
    logs.events
  ).filter((f) => f.milestone === "first-macro-week" || f.milestone === "macro-streak-4w");
  if (fires.length > 0) await writeMilestoneEvents(sql, email, fires);

  return res.status(200).json({
    id: rows[0]?.id ?? null,
    log_date: logDate,
    protein_g: protein,
    carbs_g: carbs,
    fat_g: fat,
    calories_kcal: caloriesOut,
    milestonesFired: fires,
  });
}
