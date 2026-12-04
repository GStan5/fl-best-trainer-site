// In-memory persistence simulation: append-only event log per account.
// This is a preview contract proof, NOT a database. A real adapter later
// implements the same contract against gated persistence; nothing here
// touches live data, the network, or the site.
//
// Contract:
// - Every record carries profile_id; cross-profile access fails closed.
// - Append is idempotent by eventId (replay returns the original receipt).
// - Optimistic concurrency: expectedVersion must match or append conflicts.
// - atIso is UTC Z-only (same contract as the grip vertical); a real
//   adapter converts offsets to UTC Z before append.
// - State is derived by replaying events; snapshots are JSON round-trippable.
// - Deletion is a tombstone: no resurrection, export reports deleted.
import { PERSISTENCE_CONFIG } from "./config.mjs";

const Z_ONLY = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/;

function fail(code, message) {
  const e = new Error(message);
  e.code = code;
  throw e;
}

function requireZ(atIso) {
  if (typeof atIso !== "string" || !Z_ONLY.test(atIso)) {
    fail("malformed_timestamp", "atIso must be UTC Z-only");
  }
  const d = new Date(atIso);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== atIso.slice(0, 10)) {
    fail("malformed_timestamp", "atIso is not a real UTC instant");
  }
}

function rejectSecrets(value, path = "payload") {
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (PERSISTENCE_CONFIG.forbiddenPayloadKeys.includes(k.toLowerCase())) {
        fail("forbidden_payload_key", `${path}.${k} must never enter the event log`);
      }
      rejectSecrets(v, `${path}.${k}`);
    }
  }
}

function emptyState(accountId, profileId) {
  return {
    accountId, profileId, deleted: false,
    ownership: [], membership: null,
    creditBalanceCents: 0, tenureWeeksBanked: 0, progress: [],
  };
}

function reduce(state, event) {
  const p = event.payload ?? {};
  switch (event.type) {
    case "account_created": break;
    case "ownership_granted":
      if (!state.ownership.includes(p.itemId)) state.ownership.push(p.itemId);
      break;
    case "membership_started": state.membership = { tier: p.tier, status: "active" }; break;
    case "membership_cancelled":
      // Access revokes; ownership survives (decided rule).
      if (state.membership) state.membership = { ...state.membership, status: "cancelled" };
      break;
    case "credit_issued": state.creditBalanceCents += p.amountCents; break;
    case "credit_applied": state.creditBalanceCents -= p.amountCents; break;
    case "tenure_week_banked": state.tenureWeeksBanked += 1; break;
    case "progress_recorded": state.progress.push(structuredClone(p)); break;
    case "account_deleted": state.deleted = true; break;
    default: fail("unknown_event_type", event.type);
  }
  return state;
}

function validateAmounts(event) {
  if (event.type === "credit_issued" || event.type === "credit_applied") {
    const a = event.payload?.amountCents;
    if (!Number.isSafeInteger(a) || a <= 0) {
      fail("invalid_amount", "amountCents must be a positive safe integer (credit, never cash)");
    }
  }
  if (event.type === "ownership_granted" && typeof event.payload?.itemId !== "string") {
    fail("invalid_payload", "ownership_granted needs itemId");
  }
}

export function createStore({ profileId } = {}) {
  if (typeof profileId !== "string" || !profileId) fail("invalid_profile", "profileId required");
  const accounts = new Map(); // accountId -> { version, events: [], byId: Map }

  function record(accountId) {
    const r = accounts.get(accountId);
    if (!r) fail("unknown_account", accountId);
    return r;
  }

  function stateOf(accountId) {
    const r = record(accountId);
    return r.events.reduce(reduce, emptyState(accountId, profileId));
  }

  return {
    profileId,

    appendEvent({ accountId, eventId, type, atIso, payload = {}, expectedVersion } = {}) {
      if (typeof accountId !== "string" || !accountId) fail("invalid_account", "accountId required");
      if (typeof eventId !== "string" || !eventId) fail("invalid_event", "eventId required");
      if (!PERSISTENCE_CONFIG.eventTypes.includes(type)) fail("unknown_event_type", type);
      requireZ(atIso);
      rejectSecrets(payload);
      const event = { eventId, type, atIso, payload: structuredClone(payload) };
      validateAmounts(event);

      let r = accounts.get(accountId);
      if (!r) {
        if (type !== "account_created") fail("unknown_account", accountId);
        r = { version: 0, events: [], byId: new Map() };
        accounts.set(accountId, r);
      }
      const prior = r.byId.get(eventId);
      if (prior) return { ...prior, duplicate: true }; // idempotent replay
      if (stateOf(accountId).deleted) fail("account_deleted", accountId);
      if (expectedVersion !== undefined && expectedVersion !== r.version) {
        fail("version_conflict", `expected ${expectedVersion}, current ${r.version}`);
      }
      if (type === "credit_applied" && payload.amountCents > stateOf(accountId).creditBalanceCents) {
        fail("insufficient_credit", "credit cannot go negative");
      }
      r.version += 1;
      const stored = { ...event, seq: r.version, profileId, accountId };
      r.events.push(stored);
      const receipt = { eventId, accountId, profileId, version: r.version, seq: r.version, duplicate: false };
      r.byId.set(eventId, receipt);
      return { ...receipt };
    },

    getState(accountId) {
      const s = stateOf(accountId);
      return structuredClone(s);
    },

    snapshot(accountId) {
      const r = record(accountId);
      return structuredClone({
        schemaVersion: PERSISTENCE_CONFIG.schemaVersion,
        profileId, accountId, version: r.version, events: r.events,
      });
    },

    restore(snapshot) {
      if (!snapshot || snapshot.schemaVersion !== PERSISTENCE_CONFIG.schemaVersion) {
        fail("unsupported_schema", "snapshot schemaVersion not supported");
      }
      if (snapshot.profileId !== profileId) fail("cross_profile", "snapshot belongs to another profile");
      if (accounts.has(snapshot.accountId)) fail("account_exists", snapshot.accountId);
      const seen = new Set();
      snapshot.events.forEach((e, i) => {
        if (e.seq !== i + 1) fail("sequence_gap", `event seq ${e.seq} at position ${i + 1}`);
        if (seen.has(e.eventId)) fail("duplicate_event", e.eventId);
        seen.add(e.eventId);
        if (e.profileId !== profileId || e.accountId !== snapshot.accountId) {
          fail("cross_profile", "event profile/account mismatch");
        }
        if (!PERSISTENCE_CONFIG.eventTypes.includes(e.type)) fail("unknown_event_type", e.type);
        requireZ(e.atIso);
        rejectSecrets(e.payload);
        validateAmounts(e);
      });
      if (snapshot.version !== snapshot.events.length) fail("version_mismatch", "version != event count");
      // Replay must succeed and deletion tombstones survive restore.
      snapshot.events.reduce(reduce, emptyState(snapshot.accountId, profileId));
      const r = { version: snapshot.version, events: structuredClone(snapshot.events), byId: new Map() };
      for (const e of r.events) {
        r.byId.set(e.eventId, { eventId: e.eventId, accountId: e.accountId, profileId, version: e.seq, seq: e.seq, duplicate: false });
      }
      accounts.set(snapshot.accountId, r);
      return { accountId: snapshot.accountId, version: r.version };
    },

    exportAccount(accountId) {
      const s = stateOf(accountId);
      if (s.deleted) return { accountId, profileId, deleted: true, state: null, events: null, omitted: ["events", "state"] };
      return {
        accountId, profileId, deleted: false,
        state: structuredClone(s),
        events: structuredClone(record(accountId).events),
        omitted: [],
      };
    },
  };
}

// Offline queue simulation: events queue locally, flush in order; a
// conflict surfaces to the caller, never silently dropped or reordered.
export function createOfflineQueue(store) {
  const pending = [];
  return {
    enqueue(event) { pending.push(structuredClone(event)); return pending.length; },
    pendingCount() { return pending.length; },
    flush() {
      const receipts = [];
      while (pending.length) {
        receipts.push(store.appendEvent(pending[0])); // throws on conflict, queue keeps the rest
        pending.shift();
      }
      return receipts;
    },
  };
}
