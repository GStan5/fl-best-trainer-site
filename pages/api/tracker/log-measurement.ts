// POST /api/tracker/log-measurement — log a body measurement (Build 5c).
// Optional at launch (tiers Q26 DECIDED — "the more data the better
// just keep it optional"): waist, hips, chest, upper arm, thigh.
// Date + value + unit, one row per measurement per date.
import type { NextApiRequest, NextApiResponse } from "next";
import {
  getSessionEmail,
  getTrackerSql,
  normalizeTrackerEmail,
  resolveTierForEmail,
  trackerTablesReady,
} from "../../../lib/tracker-server";
import { MEASUREMENTS, MEASUREMENT_UNITS, trackerScopeForTier } from "../../../lib/tracker";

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
      message: "Measurement logging is part of 4-Week Membership. The free tier does not include the tracker.",
    });
  }
  const body = req.body ?? {};
  if (!MEASUREMENTS.includes(body.measurement)) {
    return res.status(400).json({
      error: `measurement must be one of: ${MEASUREMENTS.join(", ")}.`,
    });
  }
  if (typeof body.value !== "number" || body.value <= 0 || body.value > 300) {
    return res.status(400).json({ error: "value must be a number above 0." });
  }
  const unit = body.unit ?? "in";
  if (!MEASUREMENT_UNITS.includes(unit)) {
    return res.status(400).json({ error: "unit must be 'in' or 'cm'." });
  }
  const measuredAt =
    typeof body.measured_at === "string" && !Number.isNaN(Date.parse(body.measured_at))
      ? new Date(body.measured_at).toISOString()
      : new Date().toISOString();

  await sql`
    INSERT INTO measurement_logs (email, measured_at, measurement, value, unit, note, source)
    VALUES (
      ${normalizeTrackerEmail(email)}, ${measuredAt}, ${body.measurement},
      ${body.value}, ${unit}, ${body.note ?? null}, 'web'
    )
  `;
  return res.status(200).json({
    measured_at: measuredAt,
    measurement: body.measurement,
    value: body.value,
    unit,
  });
}
