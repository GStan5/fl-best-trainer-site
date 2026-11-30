// GET /api/completion/choice-set — the Starter-completer choice set
// (Build 10b, plan §2.10 / grid doc §2.3 state 4b).
//
// Read-only: it derives the choice set from the tracker's full
// session dates (B5c — the 18th full log is the completion) and the
// member's owned products (purchase_emails), and prices it with
// lib/flagship.ts. It writes nothing — no milestone events, no
// email-send rows. The completion email send record is BLOCKED
// (lib/completion-migration.sql); the send wiring is a later build.
//
// Returns the choice set only for a Starter completer (18 full
// session logs). Anyone else gets completed: false and no options —
// no pitch before the 18th full log.
//
// 503 TRACKER_NOT_READY until lib/tracker-migration.sql is applied
// (Gavin's approval). No fake data, no silent failure.
import type { NextApiRequest, NextApiResponse } from "next";
import { fullSessionDates, dayOf } from "../../../lib/tracker";
import {
  getSessionEmail,
  getTrackerSql,
  readMemberLogs,
  readOwnedProducts,
  readTemplates,
  sessionsWithFullFlag,
  trackerTablesReady,
} from "../../../lib/tracker-server";
import {
  choiceSetForBuyer,
  deadlineLineFor,
  deriveFlagshipBuyer,
} from "../../../lib/completion";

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

  const logs = await readMemberLogs(sql, email);
  const owned = await readOwnedProducts(sql, email);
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
  const buyer = deriveFlagshipBuyer({ owned, fullSessionDates: fullDates });
  const set = choiceSetForBuyer(buyer, nowDay);

  return res.status(200).json({
    completed: set.completed,
    completionDate: set.completionDate,
    lockEndsDay: set.lockEndsDay,
    deadlineLine: deadlineLineFor(set),
    options: set.options,
    gated: set.gated,
    guaranteeLine: set.guaranteeLine,
  });
}
