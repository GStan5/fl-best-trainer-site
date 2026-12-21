// GET /api/tracker/export — one-tap CSV export of all log tables
// (Build 5c, plan §6.9 — the honest counterweight).
//
// Export is a data right, not a tier benefit: any account that has
// logs can export, at any tier, including after lapse. The data is
// the member's and leaves with them.
import type { NextApiRequest, NextApiResponse } from "next";
import { buildTrackerCsv } from "../../../lib/tracker";
import {
  getSessionEmail,
  getTrackerSql,
  readMemberLogs,
  trackerTablesReady,
} from "../../../lib/tracker-server";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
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
  const logs = await readMemberLogs(sql, email);
  const csv = buildTrackerCsv({
    sessions: logs.sessions,
    sets: logs.sets,
    weights: logs.weights,
    measurements: logs.measurements,
    macros: logs.macros,
  });
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    'attachment; filename="your-numbers-export.csv"'
  );
  return res.status(200).send(csv);
}
