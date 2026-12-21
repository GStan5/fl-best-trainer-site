// /api/tracker/templates — planner templates (Build 5c).
//
// GET ?program= — list templates (signed-in member). A template is
// the PRESCRIBED session: program, block, session label, and per
// exercise in order — the exercise, the cues/tips text, and the
// prescribed sets. No templates seeded — the program author authors
// them (his training judgment); nothing is invented here.
//
// POST — admin only. Upsert one template with its exercises
// (replaces the exercise list). This is the plan authoring view's
// backend; the admin UI that calls it is owed (B10 / Flagship
// content build). Admin check mirrors pages/api/admin/class-attendees.ts.
import type { NextApiRequest, NextApiResponse } from "next";
import {
  getSessionEmail,
  getTrackerSql,
  isAdminEmail,
  readTemplates,
  trackerTablesReady,
} from "../../../lib/tracker-server";
import type { PlannerTemplate } from "../../../lib/tracker";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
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

  if (req.method === "GET") {
    const program =
      typeof req.query.program === "string" && req.query.program.trim()
        ? req.query.program.trim()
        : undefined;
    const templates = await readTemplates(sql, program);
    return res.status(200).json({ templates });
  }

  if (req.method === "POST") {
    if (!(await isAdminEmail(sql, email))) {
      return res.status(403).json({ error: "Admin access required" });
    }
    const body = req.body ?? {};
    const program = typeof body.program === "string" && body.program.trim() ? body.program.trim() : null;
    const sessionLabel =
      typeof body.session_label === "string" && body.session_label.trim()
        ? body.session_label.trim()
        : null;
    const exercises: PlannerTemplate["exercises"] = Array.isArray(body.exercises) ? body.exercises : [];
    if (!program || !sessionLabel) {
      return res.status(400).json({ error: "program and session_label are required." });
    }
    if (exercises.length === 0) {
      return res.status(400).json({ error: "At least one exercise is required." });
    }
    for (const e of exercises) {
      if (!e.exercise_id || !e.exercise || !Array.isArray(e.prescribed_sets) || e.prescribed_sets.length === 0) {
        return res.status(400).json({
          error: "Every exercise needs an exercise_id, an exercise name, and at least one prescribed set.",
        });
      }
      for (const s of e.prescribed_sets) {
        if (!Number.isInteger(s.set_no) || typeof s.prescribed_reps !== "number" || s.prescribed_reps <= 0) {
          return res.status(400).json({ error: "Every prescribed set needs a set number and reps above 0." });
        }
        const w = s.prescribed_weight_lb;
        if (!(w === null || w === "last" || (typeof w === "number" && w >= 0))) {
          return res.status(400).json({
            error: "Prescribed weight must be a number, null, or \"last\" (last session's weight).",
          });
        }
      }
    }

    const tplRows = (await sql`
      INSERT INTO planner_templates (program, block_id, cycle, session_label, session_order)
      VALUES (
        ${program}, ${body.block_id ?? null}, ${body.cycle ?? null},
        ${sessionLabel}, ${body.session_order ?? 0}
      )
      ON CONFLICT (program, COALESCE(block_id, ''), COALESCE(cycle, -1), session_label)
      DO UPDATE SET session_order = EXCLUDED.session_order, updated_at = now()
      RETURNING id
    `) as unknown as Array<{ id: number }>;
    const templateId = tplRows[0].id;
    await sql`DELETE FROM planner_template_exercises WHERE template_id = ${templateId}`;
    for (let i = 0; i < exercises.length; i++) {
      const e = exercises[i];
      await sql`
        INSERT INTO planner_template_exercises
          (template_id, exercise_id, exercise, cues, sort_order, prescribed_sets)
        VALUES (
          ${templateId}, ${e.exercise_id}, ${e.exercise}, ${e.cues ?? null},
          ${i}, ${JSON.stringify(e.prescribed_sets)}::jsonb
        )
      `;
    }
    return res.status(200).json({ templateId, program, session_label: sessionLabel });
  }

  res.setHeader("Allow", "GET, POST");
  return res.status(405).json({ error: "Method not allowed" });
}
