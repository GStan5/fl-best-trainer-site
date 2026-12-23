// Email-tracking schema — PLAN-021 §3. Additive only, same safe
// shape as the rest of the codebase: CREATE TABLE IF NOT EXISTS and
// ALTER … ADD COLUMN IF NOT EXISTS, run by ensureEmailTrackingTables
// wherever the email paths already call ensureNewsletterTables.
// Nothing here drops, renames, or rewrites an existing column, and
// production is never a build target — these statements run against
// whatever database the calling route is already connected to.

import type { SqlTag } from "../newsletter";

export async function ensureEmailTrackingTables(sql: SqlTag): Promise<void> {
  // ET-2 — send identity completion on the existing send log:
  // piece ID, provider message ID, variation + slot + assignment,
  // and the test-parameter snapshot reference (Measurement Standard
  // §§3–4). PLAN-008 §1's missing unique constraint is NOT added
  // here: the send log's writers are mid-retrofit in this same
  // build, and a uniqueness change rides S-AE1's schema pass with
  // the class lane's rows designed in — one schema change, two
  // plans served, no half-applied constraint.
  await sql`
    ALTER TABLE email_sends ADD COLUMN IF NOT EXISTS piece_id text
  `;
  await sql`
    ALTER TABLE email_sends ADD COLUMN IF NOT EXISTS provider_message_id text
  `;
  await sql`
    ALTER TABLE email_sends ADD COLUMN IF NOT EXISTS variation_id text
  `;
  await sql`
    ALTER TABLE email_sends ADD COLUMN IF NOT EXISTS slot_id text
  `;
  await sql`
    ALTER TABLE email_sends ADD COLUMN IF NOT EXISTS assignment text
  `;
  await sql`
    ALTER TABLE email_sends ADD COLUMN IF NOT EXISTS test_snapshot_ref text
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS email_sends_provider_message_idx
    ON email_sends (provider_message_id)
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS email_sends_piece_idx
    ON email_sends (piece_id, sent_at)
  `;

  // ET-1 — provider events, joined or quarantined. Storage minimised
  // per §2 T9: event type, provider message ID, timestamps, the
  // send-row key when one exists. The (message, type) uniqueness is
  // the idempotency key against duplicate / out-of-order delivery.
  await sql`
    CREATE TABLE IF NOT EXISTS email_provider_events (
      id serial primary key,
      provider_message_id text not null,
      event_type text not null,
      occurred_at timestamptz,
      send_id integer,
      state text not null default 'quarantined',
      received_at timestamptz default now(),
      UNIQUE (provider_message_id, event_type)
    )
  `;

  // ET-9 — the one suppression registry. One row per (address,
  // scope); suppression is a state, never a delete (active flag).
  // Scopes: 'marketing' | 'learning' | 'all_sends' (complaint/legal
  // only — the only scope that can stop transactional/safety mail).
  await sql`
    CREATE TABLE IF NOT EXISTS suppression_registry (
      id serial primary key,
      email text not null,
      scope text not null,
      source text,
      active boolean not null default true,
      created_at timestamptz default now(),
      UNIQUE (email, scope)
    )
  `;

  // ET-4 — the full consent record (PLAN-020 §10.2): the exact offer
  // text she responded to and what she was told she would receive
  // are part of the record, not metadata. Attribution without a
  // producible consent record is treated as unconsented.
  await sql`
    CREATE TABLE IF NOT EXISTS consent_records (
      id serial primary key,
      email text not null,
      captured_at timestamptz default now(),
      source text,
      piece_id text,
      partner_id text,
      post_id text,
      utm_source text,
      utm_medium text,
      utm_campaign text,
      offer_text text,
      told_receive text,
      confirmation_state text not null default 'confirmed'
    )
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS consent_records_email_idx
    ON consent_records (email, captured_at)
  `;

  // ET-4 — the EDDM route record for Arm 2's mail arm: written
  // BEFORE each drop (route ID, drop date, piece count, cost).
  await sql`
    CREATE TABLE IF NOT EXISTS eddm_route_records (
      id serial primary key,
      route_id text not null,
      drop_date date,
      piece_count integer,
      print_postage_cost_cents integer,
      created_at timestamptz default now()
    )
  `;

  // ET-5b — purchase attributions. An unattributed settlement is a
  // row with attributed = false and the reason — never force-matched,
  // never silently dropped.
  await sql`
    CREATE TABLE IF NOT EXISTS purchase_attributions (
      id serial primary key,
      purchase_ref text not null,
      product text,
      email text not null,
      send_id integer,
      piece_id text,
      attributed boolean not null default false,
      reason text,
      created_at timestamptz default now(),
      UNIQUE (purchase_ref)
    )
  `;

  // ET-6 — Smart Button stage rows (the build-half fixture shape;
  // PLAN-019's SB slices land the production claim record and this
  // table's join is re-proven against it — PLAN-021 §3 ET-6).
  await sql`
    CREATE TABLE IF NOT EXISTS button_outcome_rows (
      id serial primary key,
      job_id text not null,
      variant_id text not null,
      stage text not null,
      email text,
      created_at timestamptz default now()
    )
  `;

  // ET-7 — survey responses. For anonymous instruments the send_id
  // column stays NULL by construction and the batch columns carry
  // the join (validateSurveyJoin in core.ts is the guard).
  await sql`
    CREATE TABLE IF NOT EXISTS survey_responses (
      id serial primary key,
      instrument_id text not null,
      send_id integer,
      batch_id text,
      batch_size integer,
      answers jsonb not null default '{}'::jsonb,
      created_at timestamptz default now()
    )
  `;

  // ET-11b — cold-lane firing records, imported from the cold tool
  // into our own store so verdicts never live only in a vendor
  // dashboard. (source, sequence, recipient, status) is the natural
  // key for idempotent re-import.
  await sql`
    CREATE TABLE IF NOT EXISTS cold_firing_records (
      id serial primary key,
      source_id text not null,
      sequence_version text not null,
      recipient text not null,
      status text not null,
      partner_id text,
      occurred_at timestamptz,
      imported_at timestamptz default now(),
      UNIQUE (source_id, sequence_version, recipient, status)
    )
  `;
}
