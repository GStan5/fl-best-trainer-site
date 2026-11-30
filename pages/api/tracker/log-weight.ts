// POST /api/tracker/log-weight — log a weigh-in (Build 5c).
// One entry per weigh-in, whenever the member weighs in — no
// prescribed cadence, no target set by the system. Fires the
// first-weigh-in status and the 4-week weigh-in streak ("Steady
// Weigher") — labels only, never a bonus.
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
import { fullSessionDates, trackerScopeForTier } from "../../../lib/tracker";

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
      message: "Weight logging is part of 4-Week Membership. The free tier does not include the tracker.",
    });
  }
  const body = req.body ?? {};
  const weight = body.weight_lb;
  if (typeof weight !== "number" || weight <= 0 || weight > 1000) {
    return res.status(400).json({ error: "weight_lb must be a number above 0." });
  }
  const weighedAt =
    typeof body.weighed_at === "string" && !Number.isNaN(Date.parse(body.weighed_at))
      ? new Date(body.weighed_at).toISOString()
      : new Date().toISOString();

  await sql`
    INSERT INTO body_weight_logs (email, weighed_at, weight_lb, note, source)
    VALUES (${normalizeTrackerEmail(email)}, ${weighedAt}, ${weight}, ${body.note ?? null}, 'web')
  `;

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
  ).filter((f) => f.milestone === "first-weigh-in" || f.milestone === "weigh-in-streak-4w");
  if (fires.length > 0) await writeMilestoneEvents(sql, email, fires);

  return res.status(200).json({ weighed_at: weighedAt, weight_lb: weight, milestonesFired: fires });
}
