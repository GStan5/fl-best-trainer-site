// POST /api/tracker/claim-consistency — claim the consistency award
// (Build 5c + points doc — the ONLY award that must be claimed).
//
// 1 free Written Fix per 4th consistent cycle, cumulative, claimed
// with one tap in the account, 28-day claim window from the cycle
// close. A cycle is consistent when all 4 Mon–Sun weeks ending
// inside it had >= 3 full session logs. One claim per 4-cycle set,
// ever; a lapsed award cannot be re-claimed.
//
// The credit grant is returned as an interface record — Build W1
// persists it as a `written_fix_credits` row. The submit clock runs
// from CLAIM (6 months), not from earn. This route writes only the
// `milestone_events` claim row.
import type { NextApiRequest, NextApiResponse } from "next";
import { dayOf, evaluateConsistency, fullSessionDates } from "../../../lib/tracker";
import {
  consistencyClaimGrant,
  getSessionEmail,
  getTrackerSql,
  normalizeTrackerEmail,
  readMemberLogs,
  resolveTierForEmail,
  sessionsWithFullFlag,
  trackerTablesReady,
} from "../../../lib/tracker-server";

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
  const { tier, cycleAnchorMonday } = await resolveTierForEmail(sql, email);
  if (tier === "free" || cycleAnchorMonday === null) {
    return res.status(409).json({
      error: "NO_CONSISTENCY_AWARD",
      message: "The consistency award is earned by 4-Week Membership members — a cycle is 4 weeks of membership.",
    });
  }
  const logs = await readMemberLogs(sql, email);
  const judged = sessionsWithFullFlag(logs, new Map());
  const fullDates = fullSessionDates(
    judged.map((j) => ({ logged_at: j.session.logged_at, full: j.full }))
  );
  const nowDay = dayOf(new Date().toISOString());
  const status = evaluateConsistency(fullDates, cycleAnchorMonday, logs.events, nowDay);
  if (!status.pendingClaim) {
    return res.status(409).json({
      error: "NO_CONSISTENCY_AWARD",
      message:
        status.lapsedSets > 0
          ? "Your claim window has passed for this one — a new cycle is a fresh chance at the next free Written Fix."
          : status.earnedSets === 0
            ? `No free Written Fix earned yet — ${status.consistentCycles.length} consistent cycle${status.consistentCycles.length === 1 ? "" : "s"} so far, 4 earns one.`
            : "This award was already claimed.",
      earnedSets: status.earnedSets,
      claimedSets: status.claimedSets,
      lapsedSets: status.lapsedSets,
    });
  }

  await sql`
    INSERT INTO milestone_events (email, milestone, created_at)
    VALUES (${normalizeTrackerEmail(email)}, 'consistency-award-claimed', now())
  `;
  const grant = consistencyClaimGrant(email, nowDay);
  return res.status(200).json({
    claimed: true,
    setNumber: status.pendingClaim.setNumber,
    creditGrant: grant,
    message:
      "Claimed — your free Written Fix is in your account. Use it within 6 months at form-check submission.",
  });
}
