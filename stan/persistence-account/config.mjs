// Persistence/account preview simulation config. All tunables live here.
// No real database, network, provider, or site imports anywhere in this slice.
export const PERSISTENCE_CONFIG = Object.freeze({
  schemaVersion: 1,
  // Allowlist: unknown event types fail closed, never silently stored.
  eventTypes: Object.freeze([
    "account_created",
    "ownership_granted",
    "membership_started",
    "membership_cancelled",
    "credit_issued",
    "credit_applied",
    "tenure_week_banked",
    "progress_recorded",
    "account_deleted",
  ]),
  // Keys that must never enter the event log (credentials live in the
  // provider/credential seam, never in account events).
  // Per-event-type payload field allowlist: arbitrary extra fields (where
  // secrets/PII hide) fail closed. This is the primary secret defense.
  payloadFields: Object.freeze({
    account_created: Object.freeze([]),
    ownership_granted: Object.freeze(["itemId"]),
    membership_started: Object.freeze(["tier"]),
    membership_cancelled: Object.freeze([]),
    credit_issued: Object.freeze(["amountCents"]),
    credit_applied: Object.freeze(["amountCents"]),
    tenure_week_banked: Object.freeze([]),
    progress_recorded: Object.freeze(["label", "value"]),
    account_deleted: Object.freeze([]),
  }),
  // Content/prices/copy are later seams (development phase): null, never invented.
  seams: Object.freeze({
    signInProvider: null,
    planContent: null,
    encouragementCopy: null,
    supportCopy: null,
  }),
});
