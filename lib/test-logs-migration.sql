-- Generic test log for the tracking programs family (implementation
-- plan Part 2 row 29 — tracking-programs-design-DRAFT.md §8/§9).
--
-- *** BLOCKED — DO NOT APPLY YET. ***
-- Creating this table is a DATABASE CHANGE. Under Gavin's standing
-- safety rule (2026-11-29, extra cautious: never touch the database or
-- in-person data), this build defines the schema as a file ONLY. It
-- does not run it, does not create the table, and does not touch any
-- live data. The table is created only on Gavin's explicit approval,
-- by hand, with a dry run first. Until then no test log can be written
-- — which is correct: the grip program's test exists in code
-- (lib/tracking-programs.ts), but no member can log a test until the
-- table exists, and nothing is promised until then.
--
-- Schema source: the family design §9 — one generic `test_logs` table
-- (program, test, value, unit, tested_at), plus the `measure` column
-- the build needs (which hand/leg/side the number belongs to — the
-- balance test logs two rows per test, left and right, and the weaker
-- leg is the headline) and the `method` column (which test option was
-- used — dynamometer vs carry-hold numbers never mix, so the log
-- records the option and a method change is visible in the trend).
-- Every log table in this system is keyed by `email` (one key, no
-- divergence — like milestone_events, retest_submissions, referrals)
-- and carries a `source` field (default 'web').
--
-- What this table holds, per row:
--   program  — grip | balance | walking | flexibility (the family;
--               the check-in needs NO table — it reads the existing
--               body_weight_logs + measurement_logs, lib/checkin.ts)
--   test     — which test option: dynamometer | carry-hold | dead-hang
--               (grip) | single-leg-stance (balance) | step-test |
--               six-minute-walk (walking) | sit-and-reach |
--               back-scratch (flexibility)
--   measure  — right | left | dominant | non-dominant | reach-left |
--               reach-right | scratch — null when the test has a
--               single number
--   value    — the number (kg | seconds | steps | metres | in)
--   unit     — kg | seconds | steps | metres | in
--   method   — free-text method note (e.g. the dynamometer model, or
--               "pair_lb:25" for a carry hold — the pair weight the
--               hold was done with, so the trend can tell a heavier
--               hold from a longer one)
--   tested_at — when the test was done (not when it was typed in)
--
-- Apply (only on Gavin's approval, dry run first):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f lib/test-logs-migration.sql
-- Verify by reading back: one INSERT + SELECT round-trip on a test
-- email, then delete the test row. No other table is created by this
-- file. The tracker tables (lib/tracker-migration.sql) are a separate
-- blocked change and are NOT applied by this file.

CREATE TABLE IF NOT EXISTS test_logs (
  id serial PRIMARY KEY,
  email text NOT NULL,
  program text NOT NULL,
  test text NOT NULL,
  measure text,
  value numeric NOT NULL,
  unit text NOT NULL,
  method text,
  tested_at timestamptz NOT NULL,
  note text,
  source text NOT NULL DEFAULT 'web',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_test_logs_email_program_tested
  ON test_logs (email, program, tested_at);
CREATE INDEX IF NOT EXISTS idx_test_logs_program_tested
  ON test_logs (program, tested_at);
