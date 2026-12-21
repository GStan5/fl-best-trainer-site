// Server helpers for the "Your Numbers" tracker API routes (Build 5c).
//
// Lazy imports throughout: lib/database THROWS at import time when
// DATABASE_URL is unset (the worktree has no .env.local), and
// pages/api/auth/[...nextauth] imports lib/database statically — so
// both are imported dynamically inside handlers, never at module
// scope. Routes answer 401 (no session) / 503 (no DATABASE_URL or
// tracker tables not yet created) cleanly in any environment.
//
// SAFETY: these helpers only READ the live database (information_schema
// checks, purchase_emails, the tracker tables) and WRITE tracker rows
// for the signed-in member only. They never touch in-person/class
// data, never migrate, never delete. The tracker tables themselves
// do not exist until Gavin approves lib/tracker-migration.sql —
// trackerTablesReady() is the gate every route checks first.

import type { NextApiRequest, NextApiResponse } from "next";
import {
  addMonths,
  creditGrantForMilestone,
  detectComeback,
  detectSessionMilestones,
  detectTrackingStatuses,
  evaluateConsistency,
  fullSessionDates,
  isFullSession,
  mondayOf,
  dayOf,
  resolveTrackerTier,
  type BodyWeightLogRow,
  type MacroLogRow,
  type MeasurementLogRow,
  type MilestoneEventRow,
  type MilestoneFire,
  type PlannerTemplate,
  type SessionLogRow,
  type SetLogRow,
  type TrackerTier,
} from "./tracker";

export type SqlTag = (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Promise<Record<string, unknown>[]>;

/** Lazily load the shared neon client; null when DATABASE_URL is unset. */
export async function getTrackerSql(): Promise<SqlTag | null> {
  if (!process.env.DATABASE_URL) return null;
  const { default: sql } = await import("./database");
  return sql as unknown as SqlTag;
}

/** The signed-in member's email, or null. Mirrors the admin-route
 *  pattern (getServerSession + authOptions), imported lazily — the
 *  auth module imports lib/database statically, so callers must check
 *  getTrackerSql() (DATABASE_URL set) before calling this. */
export async function getSessionEmail(
  req: NextApiRequest,
  res: NextApiResponse
): Promise<string | null> {
  const { getServerSession } = await import("next-auth");
  const { authOptions } = await import("../pages/api/auth/[...nextauth]");
  const session = await getServerSession(req, res, authOptions);
  return session?.user?.email ?? null;
}

/** Admin check — mirrors pages/api/admin/class-attendees.ts exactly:
 *  a session email, then a users.is_admin lookup. */
export async function isAdminEmail(
  sql: SqlTag,
  email: string
): Promise<boolean> {
  const rows = (await sql`
    SELECT is_admin FROM users WHERE email = ${email} LIMIT 1
  `) as unknown as Array<{ is_admin: boolean }>;
  return rows.length > 0 && rows[0].is_admin === true;
}

/** The six tables the tracker needs (migration file). Read-only check
 *  against information_schema — no DDL, no writes. */
export const TRACKER_TABLES = [
  "session_logs",
  "set_logs",
  "body_weight_logs",
  "measurement_logs",
  "macro_logs",
  "milestone_events",
] as const;

export async function trackerTablesReady(
  sql: SqlTag
): Promise<{ ready: boolean; missing: string[] }> {
  const rows = (await sql`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = ANY(${[...TRACKER_TABLES]}::text[])
  `) as unknown as Array<{ table_name: string }>;
  const present = new Set(rows.map((r) => r.table_name));
  const missing = TRACKER_TABLES.filter((t) => !present.has(t));
  return { ready: missing.length === 0, missing };
}

export function normalizeTrackerEmail(email: string): string {
  return email.trim().toLowerCase();
}

const TOP_TIER_PRODUCTS = ["monthly-147", "monthly-197"];
const CORE_TIER_PRODUCTS = ["monthly-97"];

/** Tier + cycle anchor from `purchase_emails` (status 'sent') — the
 *  same query shape lib/newsletter.ts uses. The anchor is the Monday
 *  of the member's earliest membership purchase: the first 4-week
 *  cycle starts there, and consistency cycles are consecutive 4-week
 *  blocks from it. Null anchor when the member holds no membership
 *  (free tier — the consistency judge has nothing to judge). */
export async function resolveTierForEmail(
  sql: SqlTag,
  email: string
): Promise<{ tier: TrackerTier; cycleAnchorMonday: string | null }> {
  const rows = (await sql`
    SELECT product, created_at FROM purchase_emails
    WHERE lower(email) = ${normalizeTrackerEmail(email)} AND status = 'sent'
  `) as unknown as Array<{ product: string; created_at: string }>;
  const products = rows.map((r) => r.product);
  const tier = resolveTrackerTier(products);
  const membershipRows = rows
    .filter(
      (r) =>
        TOP_TIER_PRODUCTS.includes(r.product) ||
        CORE_TIER_PRODUCTS.includes(r.product)
    )
    .sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  const cycleAnchorMonday =
    membershipRows.length > 0
      ? mondayOf(dayOf(membershipRows[0].created_at))
      : null;
  return { tier, cycleAnchorMonday };
}

/** Owned products for a member, from `purchase_emails` (status
 *  'sent') — the same query shape as resolveTierForEmail (B10b:
 *  the completion choice set derives Flagship ownership from
 *  these rows — see lib/completion.ts deriveFlagshipBuyer). */
export async function readOwnedProducts(
  sql: SqlTag,
  email: string
): Promise<Array<{ product: string; created_at: string }>> {
  const rows = (await sql`
    SELECT product, created_at FROM purchase_emails
    WHERE lower(email) = ${normalizeTrackerEmail(email)} AND status = 'sent'
    ORDER BY created_at ASC
  `) as unknown as Array<{ product: string; created_at: string }>;
  return rows;
}

export interface MemberLogs {
  sessions: SessionLogRow[];
  sets: SetLogRow[];
  weights: BodyWeightLogRow[];
  measurements: MeasurementLogRow[];
  macros: MacroLogRow[];
  events: MilestoneEventRow[];
  /** Retest submissions (Build 18 table) — empty when the table does
   *  not exist yet; the tracker displays retest history only. */
  retests: Array<{
    submitted_at: string;
    chair_stands: number | null;
    carry_seconds: number | null;
    single_leg_stand_seconds: number | null;
  }>;
}

function toSessionRow(r: Record<string, unknown>): SessionLogRow {
  return r as unknown as SessionLogRow;
}
function toSetRow(r: Record<string, unknown>): SetLogRow {
  return r as unknown as SetLogRow;
}

/** Read every tracker row for one member, scoped by email (row-level
 *  by email — only the member sees their logs). */
export async function readMemberLogs(
  sql: SqlTag,
  email: string
): Promise<MemberLogs> {
  const norm = normalizeTrackerEmail(email);
  const [sessionsRaw, setsRaw, weightsRaw, measurementsRaw, macrosRaw, eventsRaw] =
    await Promise.all([
      sql`SELECT * FROM session_logs WHERE lower(email) = ${norm} ORDER BY logged_at ASC`,
      sql`SELECT s.* FROM set_logs s JOIN session_logs sl ON sl.id = s.session_id WHERE lower(sl.email) = ${norm} ORDER BY s.session_id ASC, s.set_no ASC`,
      sql`SELECT * FROM body_weight_logs WHERE lower(email) = ${norm} ORDER BY weighed_at ASC`,
      sql`SELECT * FROM measurement_logs WHERE lower(email) = ${norm} ORDER BY measured_at ASC`,
      sql`SELECT * FROM macro_logs WHERE lower(email) = ${norm} ORDER BY log_date ASC`,
      sql`SELECT * FROM milestone_events WHERE lower(email) = ${norm} ORDER BY created_at ASC`,
    ]);
  let retests: MemberLogs["retests"] = [];
  try {
    const rows = (await sql`
      SELECT submitted_at, chair_stands, carry_seconds, single_leg_stand_seconds
      FROM retest_submissions WHERE lower(email) = ${norm} ORDER BY submitted_at ASC
    `) as unknown as MemberLogs["retests"];
    retests = rows;
  } catch {
    // Build 18 table does not exist yet — retest history is empty.
    retests = [];
  }
  return {
    sessions: (sessionsRaw as Record<string, unknown>[]).map(toSessionRow),
    sets: (setsRaw as Record<string, unknown>[]).map(toSetRow),
    weights: weightsRaw as unknown as BodyWeightLogRow[],
    measurements: measurementsRaw as unknown as MeasurementLogRow[],
    macros: macrosRaw as unknown as MacroLogRow[],
    events: eventsRaw as unknown as MilestoneEventRow[],
    retests,
  };
}

/** Full sessions for a member: each session with its sets, judged by
 *  the full-session rule against its template (when one exists). */
export function sessionsWithFullFlag(
  logs: MemberLogs,
  templatesByKey: Map<string, PlannerTemplate>
): Array<{ session: SessionLogRow; sets: SetLogRow[]; full: boolean }> {
  const setsBySession = new Map<number, SetLogRow[]>();
  for (const s of logs.sets) {
    setsBySession.set(s.session_id, [...(setsBySession.get(s.session_id) ?? []), s]);
  }
  return logs.sessions.map((session) => {
    const sets = setsBySession.get(session.id) ?? [];
    const key = `${session.program}|${session.block_id ?? ""}|${session.session_label ?? ""}`;
    const template = templatesByKey.get(key);
    const full = isFullSession(
      sets.map((s) => ({
        exercise_id: s.exercise_id,
        exercise: s.exercise,
        reps: s.reps,
        weight_lb: s.weight_lb === null ? null : Number(s.weight_lb),
      })),
      template?.exercises
    );
    return { session, sets, full };
  });
}

/** Read planner templates for a program (empty when the table does
 *  not exist yet — no template authored is a normal state). */
export async function readTemplates(
  sql: SqlTag,
  program?: string
): Promise<PlannerTemplate[]> {
  let rows: Record<string, unknown>[];
  try {
    rows = program
      ? await sql`SELECT * FROM planner_templates WHERE program = ${program} ORDER BY session_order ASC`
      : await sql`SELECT * FROM planner_templates ORDER BY program ASC, session_order ASC`;
  } catch {
    return [];
  }
  const templates: PlannerTemplate[] = [];
  for (const r of rows as unknown as Array<Record<string, unknown>>) {
    const exRows = (await sql`
      SELECT * FROM planner_template_exercises
      WHERE template_id = ${r.id as number} ORDER BY sort_order ASC
    `) as unknown as Array<Record<string, unknown>>;
    templates.push({
      id: r.id as number,
      program: r.program as string,
      block_id: (r.block_id as string | null) ?? null,
      cycle: (r.cycle as number | null) ?? null,
      session_label: r.session_label as string,
      session_order: r.session_order as number,
      exercises: exRows.map((e) => ({
        exercise_id: e.exercise_id as string,
        exercise: e.exercise as string,
        cues: (e.cues as string | null) ?? null,
        prescribed_sets: (e.prescribed_sets as PlannerTemplate["exercises"][number]["prescribed_sets"]) ?? [],
      })),
    });
  }
  return templates;
}

/** Run every milestone detector over the member's logs and return
 *  only the firings that have not happened yet. Credit grants are
 *  returned as interface records — the caller writes the
 *  milestone_events rows; W1 persists the credit grants. */
export function detectAllMilestones(
  email: string,
  logs: MemberLogs,
  fullDates: string[],
  holdsMembership: boolean
): MilestoneFire[] {
  return [
    ...detectSessionMilestones(email, fullDates, logs.events),
    ...detectTrackingStatuses(
      email,
      logs.weights,
      logs.macros,
      fullDates,
      holdsMembership,
      logs.events
    ),
    ...detectComeback(email, fullDates, logs.events),
  ];
}

/** Write newly fired milestone events (idempotent — the caller passes
 *  the fires that detection already filtered against existing rows). */
export async function writeMilestoneEvents(
  sql: SqlTag,
  email: string,
  fires: MilestoneFire[]
): Promise<void> {
  for (const f of fires) {
    await sql`
      INSERT INTO milestone_events (email, milestone, created_at)
      VALUES (${normalizeTrackerEmail(email)}, ${f.milestone}, ${`${f.earnedDate}T12:00:00.000Z`})
    `;
  }
}

/** The consistency-award credit grant, computed at CLAIM time — the
 *  submit clock runs from the claim date (points doc). */
export function consistencyClaimGrant(email: string, claimDate: string) {
  return creditGrantForMilestone(email, "consistency", `${claimDate}T12:00:00.000Z`);
}

export { addMonths, detectTrackingStatuses };
