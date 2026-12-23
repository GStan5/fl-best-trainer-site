// Email-tracking config — PLAN-021 (Email Tracking Build-Out +
// Cold-Outreach Readiness), built 2026-12-22.
//
// Principle 25 (no hardcoding): every threshold, cap, floor, window
// and toggle the email lab runs on lives HERE, named and documented
// where it is tuned. Fine-tuning later is an edit to this file (or,
// where a value is also a purchase-system value, to that system's
// config) — never a hunt through code for a magic number.
//
// Sources are named per value: PLAN-021 §, PLAN-020 §, PLAN-002,
// PLAN-008, PLAN-015, or the Measurement Standard. A value whose
// source is a plan section is that plan's ruling, recorded once here.

export const EMAIL_TRACKING_CONFIG = {
  // --- ET-2: send log -------------------------------------------------
  // The fail-loud writer's flag (PLAN-021 §3 ET-2). Env name, read per
  // write: with the flag ON, a failed send-log write surfaces as an
  // error; OFF, it degrades to the historical swallowed-error
  // behaviour so a writer defect can never take sending down with it.
  sendlog_fail_loud_env: "EMAIL_SENDLOG_FAIL_LOUD",

  // --- ET-1: provider webhook ----------------------------------------
  // Svix signature timestamp tolerance, seconds. Svix's own default
  // window; a signed payload older than this is treated as a replay
  // and rejected.
  webhook_timestamp_tolerance_seconds: 300,
  // The Resend event types the join stores (PLAN-021 §2 T9: storage
  // minimised to event type, provider message ID, timestamp, and the
  // send-row key — no full-payload retention).
  provider_event_types: ["delivered", "bounced", "complained"] as const,

  // --- ET-9 / PLAN-020 §9.1: complaint circuit breaker ----------------
  // Resend's published caps, guarded on OUR domain sends: a trip at
  // the cap halts all marketing sends until a human read names the
  // cause; the early warning at half the caps halts for a read.
  breaker_complaint_cap_pct: 0.08,
  breaker_bounce_cap_pct: 4,
  breaker_early_warning_fraction: 0.5,
  // Per-send denominator floor for the bounce warning (PLAN-020
  // §9.1 item 9): under this many recipients the bounce read does not
  // fire on a single send — a young list's small sends don't cry
  // wolf. The complaint read fires on ANY single complaint under the
  // floor.
  breaker_min_cell_for_bounce_read: 200,
  // The rolling aggregate read window, days (PLAN-020 §9.1 item 9:
  // Resend's cap is account-level, so the aggregate is read too).
  breaker_rolling_window_days: 7,

  // --- ET-5b / ET-10: attribution -------------------------------------
  // PLAN-002's attribution rule is window + identity key. The window:
  // a purchase joins to a send of the same normalised address inside
  // this many days before the purchase; the most recent send in the
  // window wins. Outside it, the purchase records as unattributed —
  // never force-matched (PLAN-021 §3 ET-5b).
  attribution_window_days: 30,

  // --- ET-7 / PLAN-015: survey joins ----------------------------------
  // The anonymity floor (PLAN-021 §2 T6): an anonymous instrument's
  // responses join to a cohort batch only when the batch holds at
  // least this many recipients; a smaller batch is merged into a
  // larger cohort or its join withheld.
  survey_anonymous_batch_floor: 5,
  // Class-lane / partner reporting floor (PLAN-020 §10.4, PLAN-021
  // §2 T10): reads with a denominator under this are aggregate-only.
  aggregate_report_min_cell: 5,

  // --- ET-11b / PLAN-020 §§5.7 + 6.3: cold-lane verdicts ---------------
  // B2B arm (PLAN-020 §5.7): a source whose sample bounce rate
  // exceeds this fails as a source.
  cold_b2b_source_bounce_fail_pct: 2,
  // Consumer sample arm (PLAN-020 §6.3, parked behind D-LG3 — the
  // constants exist so the verdict code is written once): verified-
  // sample bounce above this kills the source; complaint rate above
  // this stops the sample mid-flight; cost per opt-in above this
  // multiple of the Meta test's cost per opt-in loses the channel.
  cold_consumer_sample_bounce_kill_pct: 5,
  cold_consumer_sample_complaint_stop_pct: 0.3,
  cold_consumer_cost_per_optin_lose_multiple: 3,
  // Warming / volume (PLAN-020 §5.4): per-mailbox daily cap range.
  cold_mailbox_daily_cap_min: 30,
  cold_mailbox_daily_cap_max: 40,

  // --- ET-13: disclosure + retention -----------------------------------
  // How long the joined email-measurement records (opens, clicks,
  // delivery events) are kept before deletion or aggregation —
  // aligned with the learning system's 24-month retention shape
  // (PLAN-015), and stated publicly in the privacy policy's email
  // measurement section. Access is internal-only (Gavin + Grim).
  email_measurement_retention_months: 24,

  // --- ET-5: third-party carry fence (PLAN-002 §3.4) -------------------
  // Keys that never leave first-party records in any third-party
  // payload, and the source pattern for condition-specific magnets
  // (a token resolving to a condition guide is withheld from
  // third-party payloads — Measurement Standard §3, PLAN-002 §3.4).
  third_party_forbidden_keys: ["magnet_id"] as const,
  third_party_condition_source_pattern: "^niche-(bone|knee|hip|joint|back|balance|grip)",
} as const;

export type ProviderEventType =
  (typeof EMAIL_TRACKING_CONFIG.provider_event_types)[number];

// Piece classes (PLAN-021 §2 T3): the class decides the tracking a
// piece may carry. Marketing pieces carry the pixel + per-link
// redirect + send log; transactional and safety pieces carry the
// send log ONLY — no pixel ever rides them.
export type PieceClass = "marketing" | "transactional" | "safety";
