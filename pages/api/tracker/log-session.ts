// POST /api/tracker/log-session — log a completed session (Build 5c).
//
// The session view IS the log (tiers doc entry flow): the member opens
// today's session, confirms pre-filled sets (last session's weight)
// or edits them, taps "session done". A full session log IS the plan
// §7.5 activity signal — it fires Day 1 / Week 1 / 18 sessions and
// the comeback. Milestones fired by this log are returned with their
// Written Fix credit grants (interface records — W1 persists them;
// this route writes milestone_events only).
import type { NextApiRequest, NextApiResponse } from "next";
import {
  detectAllMilestones,
  getSessionEmail,
  getTrackerSql,
  normalizeTrackerEmail,
  readMemberLogs,
  readTemplates,
  resolveTierForEmail,
  sessionsWithFullFlag,
  trackerTablesReady,
  writeMilestoneEvents,
} from "../../../lib/tracker-server";
import { dayOf, fullSessionDates, isFullSession, trackerScopeForTier } from "../../../lib/tracker";
import { completionEventFor } from "../../../lib/completion";

interface SetBody {
  exercise_id: string;
  exercise: string;
  set_no?: number;
  reps: number | null;
  weight_lb: number | null;
  prescribed_reps?: number | null;
  prescribed_weight_lb?: number | null;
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
  if (!trackerScopeForTier(tier).canLog) {
    return res.status(403).json({
      error: "TRACKER_NOT_INCLUDED",
      message: "Session logging is part of 4-Week Membership. The free tier does not include the tracker.",
    });
  }

  const body = req.body ?? {};
  const program = typeof body.program === "string" && body.program.trim() ? body.program.trim() : null;
  const sets: SetBody[] = Array.isArray(body.sets) ? body.sets : [];
  if (!program) {
    return res.status(400).json({ error: "program is required" });
  }
  if (sets.length === 0) {
    return res.status(400).json({ error: "At least one set is required — a session with no sets is not a session." });
  }
  for (const s of sets) {
    if (!s.exercise_id || !s.exercise) {
      return res.status(400).json({ error: "Every set needs an exercise." });
    }
    if (s.reps !== null && (typeof s.reps !== "number" || s.reps <= 0)) {
      return res.status(400).json({ error: "Reps must be a number above 0, or left blank." });
    }
    if (s.weight_lb !== null && (typeof s.weight_lb !== "number" || s.weight_lb < 0)) {
      return res.status(400).json({ error: "Weight must be a number of 0 or more, or left blank." });
    }
  }
  const energy = body.energy ?? null;
  const rpe = body.rpe ?? null;
  if (energy !== null && (!Number.isInteger(energy) || energy < 1 || energy > 5)) {
    return res.status(400).json({ error: "Energy is 1–5." });
  }
  if (rpe !== null && (!Number.isInteger(rpe) || rpe < 1 || rpe > 10)) {
    return res.status(400).json({ error: "Effort is 1–10." });
  }
  const loggedAt =
    typeof body.logged_at === "string" && !Number.isNaN(Date.parse(body.logged_at))
      ? new Date(body.logged_at).toISOString()
      : new Date().toISOString();

  const norm = normalizeTrackerEmail(email);
  const sessionRows = (await sql`
    INSERT INTO session_logs
      (email, logged_at, program, block_id, cycle, session_label, note, energy, rpe, source)
    VALUES (
      ${norm}, ${loggedAt}, ${program},
      ${body.block_id ?? null}, ${body.cycle ?? null},
      ${body.session_label ?? null}, ${body.note ?? null},
      ${energy}, ${rpe}, 'web'
    )
    RETURNING id
  `) as unknown as Array<{ id: number }>;
  const sessionId = sessionRows[0].id;

  for (let i = 0; i < sets.length; i++) {
    const s = sets[i];
    await sql`
      INSERT INTO set_logs
        (session_id, exercise_id, exercise, set_no, reps, weight_lb, prescribed_reps, prescribed_weight_lb)
      VALUES (
        ${sessionId}, ${s.exercise_id}, ${s.exercise}, ${s.set_no ?? i + 1},
        ${s.reps}, ${s.weight_lb},
        ${s.prescribed_reps ?? null}, ${s.prescribed_weight_lb ?? null}
      )
    `;
  }

  // Was this session complete? (Template when one exists for it.)
  const templates = await readTemplates(sql, program);
  const template = templates.find(
    (t) =>
      t.session_label === (body.session_label ?? null) &&
      (t.block_id ?? null) === (body.block_id ?? null)
  );
  const full = isFullSession(
    sets.map((s) => ({ exercise_id: s.exercise_id, exercise: s.exercise, reps: s.reps, weight_lb: s.weight_lb })),
    template?.exercises
  );

  // Milestone detection over the fresh logs (idempotent — already-fired
  // milestones never refire).
  const logs = await readMemberLogs(sql, email);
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
  const fires = detectAllMilestones(email, logs, fullDates, tier !== "free");
  if (fires.length > 0) await writeMilestoneEvents(sql, email, fires);

  // The completion event (Build 10b): the "starter-finished"
  // milestone firing on this log is the trigger for the "You
  // finished Starter" email. This response FLAGS it only — no
  // email is sent here, and no send row is written here (the send
  // record is BLOCKED, lib/completion-migration.sql; the send
  // wiring is a later build, gated the same way). The milestone
  // fires once (first completion wins), so this flag is true
  // exactly once; the send path dedupes on (email, kind) on top.
  const completionEmail = completionEventFor({
    milestonesFired: fires.map((f) => f.milestone),
    fullSessionDates: fullDates,
    alreadySent: false,
  });

  return res.status(200).json({
    sessionId,
    logged_at: loggedAt,
    full,
    milestonesFired: fires,
    completionEmail,
    note: full
      ? undefined
      : "Logged, but not a complete session for milestones — every set needs reps and weight, and every exercise in the plan needs a logged set.",
  });
}
