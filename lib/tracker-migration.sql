-- "Your Numbers" tracker tables (Build 5c, plan §6.9 / tiers doc).
--
-- *** BLOCKED — DO NOT APPLY YET. ***
-- Creating these tables is a DATABASE CHANGE. Under Gavin's standing
-- safety rule (2026-11-29, extra cautious: never touch the database or
-- in-person data), this build defines the schema as a file ONLY. It
-- does not run it, does not create the tables, and does not touch any
-- live data. The tables are created only on Gavin's explicit approval,
-- by hand, with a dry run first. Until then every tracker API route
-- answers 503 TRACKER_NOT_READY and the account page shows the
-- "being set up" state — no fake data, no silent failure.
--
-- Schema source: tiers doc "Data + privacy (schema level)" + plan §7.5
-- (milestone_events). Every log table is keyed by `email` (one key, no
-- divergence — like milestone_events, retest_submissions, referrals)
-- and carries a `source` field (default 'web').
--
-- Apply (only on Gavin's approval, dry run first):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f lib/tracker-migration.sql

CREATE TABLE IF NOT EXISTS session_logs (
  id serial PRIMARY KEY,
  email text NOT NULL,
  logged_at timestamptz NOT NULL,
  program text NOT NULL,
  block_id text,
  cycle integer,
  session_label text,
  note text,
  energy integer CHECK (energy IS NULL OR (energy >= 1 AND energy <= 5)),
  rpe integer CHECK (rpe IS NULL OR (rpe >= 1 AND rpe <= 10)),
  source text NOT NULL DEFAULT 'web',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_session_logs_email_logged
  ON session_logs (email, logged_at);

CREATE TABLE IF NOT EXISTS set_logs (
  id serial PRIMARY KEY,
  session_id integer NOT NULL REFERENCES session_logs (id) ON DELETE CASCADE,
  exercise_id text NOT NULL,
  exercise text NOT NULL,
  set_no integer NOT NULL,
  reps integer,
  weight_lb numeric,
  prescribed_reps integer,
  prescribed_weight_lb numeric,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_set_logs_session
  ON set_logs (session_id);

CREATE TABLE IF NOT EXISTS body_weight_logs (
  id serial PRIMARY KEY,
  email text NOT NULL,
  weighed_at timestamptz NOT NULL,
  weight_lb numeric NOT NULL,
  note text,
  source text NOT NULL DEFAULT 'web',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_body_weight_logs_email_weighed
  ON body_weight_logs (email, weighed_at);

CREATE TABLE IF NOT EXISTS measurement_logs (
  id serial PRIMARY KEY,
  email text NOT NULL,
  measured_at timestamptz NOT NULL,
  measurement text NOT NULL,
  value numeric NOT NULL,
  unit text NOT NULL DEFAULT 'in',
  note text,
  source text NOT NULL DEFAULT 'web',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_measurement_logs_email_measured
  ON measurement_logs (email, measured_at);

CREATE TABLE IF NOT EXISTS macro_logs (
  id serial PRIMARY KEY,
  email text NOT NULL,
  log_date date NOT NULL,
  protein_g numeric,
  carbs_g numeric,
  fat_g numeric,
  calories_kcal numeric,
  source text NOT NULL DEFAULT 'web',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (email, log_date)
);
CREATE INDEX IF NOT EXISTS idx_macro_logs_email_date
  ON macro_logs (email, log_date);

-- One table, every milestone in it (plan §7.5). A milestone fires once
-- — first completion wins — enforced by the detection code reading
-- these rows before firing (idempotent), not by a unique index:
-- comeback fires up to 3x/year and consistency claims repeat per
-- 4-cycle set, so a blanket unique (email, milestone) would be wrong.
CREATE TABLE IF NOT EXISTS milestone_events (
  id serial PRIMARY KEY,
  email text NOT NULL,
  milestone text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_milestone_events_email_milestone
  ON milestone_events (email, milestone);

-- Planner templates (data, never code — tiers doc "The planner template").
-- Authored by the program author once per exercise, in the plan
-- authoring view. A template stores the PRESCRIBED session; the log
-- stores the ACTUAL. No template rows are seeded here — Gavin authors
-- the exercises, cues, and prescribed sets (his training judgment);
-- nothing is invented in this migration.
CREATE TABLE IF NOT EXISTS planner_templates (
  id serial PRIMARY KEY,
  program text NOT NULL,
  block_id text,
  cycle integer,
  session_label text NOT NULL,
  session_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_planner_templates_program_session
  ON planner_templates (program, COALESCE(block_id, ''), COALESCE(cycle, -1), session_label);

CREATE TABLE IF NOT EXISTS planner_template_exercises (
  id serial PRIMARY KEY,
  template_id integer NOT NULL REFERENCES planner_templates (id) ON DELETE CASCADE,
  exercise_id text NOT NULL,
  exercise text NOT NULL,
  cues text,
  sort_order integer NOT NULL DEFAULT 0,
  -- Prescribed sets as JSON: [{set_no, prescribed_reps,
  -- prescribed_weight_lb}] — prescribed_weight_lb may be a number,
  -- null, or the string "last" (last session's weight).
  prescribed_sets jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_planner_template_exercises_template
  ON planner_template_exercises (template_id, sort_order);
