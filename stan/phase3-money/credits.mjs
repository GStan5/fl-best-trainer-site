// Pure credit-ledger logic. No database, network, or provider imports.
// All amounts are integer minor units (e.g. cents) passed in by the caller;
// no price or amount is hardcoded here.
//
// Invariants proven by money-spine.test.mjs:
// - a credit is issued once (idempotent by source event id and credit id)
// - a credit is applied once (idempotent by application event id)
// - partial application rolls the remainder forward
// - credits never expire (expiresAt is always null; balance ignores dates)
// - credits never double-spend (allocations can never exceed an entry)
// - a refund becomes credit only; there is no cash path in this module

export function emptyLedger() {
  return { entries: [], applications: [] };
}

function requirePositiveInteger(value, field) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new RangeError(`${field} must be a positive integer, got ${value}`);
  }
}

function requireNonNegativeInteger(value, field) {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`${field} must be a non-negative integer, got ${value}`);
  }
}

function requireId(value, field) {
  if (typeof value !== "string" || value.length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
}

/**
 * Issue a credit once. Replaying the same source event, or reusing the same
 * credit id under a different event, is a duplicate and changes nothing.
 * @param {{entries: object[], applications: object[]}} state
 * @param {{eventId: string, creditId: string, kind: string, amountMinor: number}} input
 */
export function issueCredit(state, input) {
  requireId(input.eventId, "eventId");
  requireId(input.creditId, "creditId");
  requirePositiveInteger(input.amountMinor, "amountMinor");

  const duplicate = state.entries.some(
    (entry) =>
      entry.sourceEventId === input.eventId || entry.creditId === input.creditId,
  );
  if (duplicate) {
    return { state, issued: false, duplicate: true };
  }

  const entry = {
    creditId: input.creditId,
    sourceEventId: input.eventId,
    kind: input.kind,
    amountMinor: input.amountMinor,
    remainingMinor: input.amountMinor,
    expiresAt: null, // credits in this ledger never expire
  };
  return {
    state: { entries: [...state.entries, entry], applications: state.applications },
    issued: true,
    duplicate: false,
  };
}

/**
 * A refund is issued as credit and only as credit. The result names the
 * payout method explicitly so callers cannot mistake it for cash; this
 * module exposes no function that pays cash out.
 */
export function refundAsCredit(state, input) {
  const result = issueCredit(state, { ...input, kind: "refund" });
  return { ...result, payoutMethod: "credit", cashPaidMinor: 0 };
}

/**
 * Apply available credit to an amount due, oldest entry first.
 * Partial application leaves the remainder on the entries to roll forward.
 * Replaying the same application event returns the original application
 * unchanged, even if the replay carries a different amount due.
 */
export function applyCredit(state, input) {
  requireId(input.eventId, "eventId");
  requireNonNegativeInteger(input.amountDueMinor, "amountDueMinor");

  const existing = state.applications.find((app) => app.eventId === input.eventId);
  if (existing) {
    return {
      state,
      application: existing,
      duplicate: true,
      remainingBalanceMinor: creditBalance(state),
    };
  }

  let stillDue = input.amountDueMinor;
  const allocations = [];
  const entries = state.entries.map((entry) => {
    if (stillDue === 0 || entry.remainingMinor === 0) return entry;
    const take = Math.min(entry.remainingMinor, stillDue);
    stillDue -= take;
    allocations.push({ creditId: entry.creditId, amountMinor: take });
    return { ...entry, remainingMinor: entry.remainingMinor - take };
  });

  const application = {
    eventId: input.eventId,
    amountDueMinor: input.amountDueMinor,
    appliedMinor: input.amountDueMinor - stillDue,
    allocations,
  };
  const nextState = { entries, applications: [...state.applications, application] };
  return {
    state: nextState,
    application,
    duplicate: false,
    remainingBalanceMinor: creditBalance(nextState),
  };
}

export function creditBalance(state) {
  return state.entries.reduce((sum, entry) => sum + entry.remainingMinor, 0);
}

/**
 * Balance as of a date. The date is accepted to make the no-expiry rule
 * explicit and testable: it never changes the result.
 */
export function creditBalanceAt(state, _asOfDateIso) {
  return creditBalance(state);
}

/**
 * Structural invariant check: every entry's remainder is within bounds, no
 * entry is allocated beyond its amount, and total applied equals total
 * consumed. Returns a list of violations (empty when the ledger is sound).
 */
export function validateLedger(state) {
  const violations = [];
  const allocatedByCredit = new Map();
  for (const app of state.applications) {
    const allocationSum = app.allocations.reduce((s, a) => s + a.amountMinor, 0);
    if (allocationSum !== app.appliedMinor) {
      violations.push(`application ${app.eventId}: allocations do not sum to applied`);
    }
    if (app.appliedMinor > app.amountDueMinor) {
      violations.push(`application ${app.eventId}: applied exceeds amount due`);
    }
    for (const alloc of app.allocations) {
      allocatedByCredit.set(
        alloc.creditId,
        (allocatedByCredit.get(alloc.creditId) ?? 0) + alloc.amountMinor,
      );
    }
  }
  const seenCreditIds = new Set();
  const seenSourceEvents = new Set();
  for (const entry of state.entries) {
    if (seenCreditIds.has(entry.creditId)) {
      violations.push(`credit ${entry.creditId}: issued more than once`);
    }
    if (seenSourceEvents.has(entry.sourceEventId)) {
      violations.push(`event ${entry.sourceEventId}: issued more than once`);
    }
    seenCreditIds.add(entry.creditId);
    seenSourceEvents.add(entry.sourceEventId);
    if (entry.remainingMinor < 0 || entry.remainingMinor > entry.amountMinor) {
      violations.push(`credit ${entry.creditId}: remainder out of bounds`);
    }
    if (entry.expiresAt !== null) {
      violations.push(`credit ${entry.creditId}: must never expire`);
    }
    const allocated = allocatedByCredit.get(entry.creditId) ?? 0;
    if (allocated !== entry.amountMinor - entry.remainingMinor) {
      violations.push(`credit ${entry.creditId}: allocations do not match consumption`);
    }
    if (allocated > entry.amountMinor) {
      violations.push(`credit ${entry.creditId}: double-spent`);
    }
  }
  const seenApplicationEvents = new Set();
  for (const app of state.applications) {
    if (seenApplicationEvents.has(app.eventId)) {
      violations.push(`application ${app.eventId}: applied more than once`);
    }
    seenApplicationEvents.add(app.eventId);
  }
  return violations;
}
