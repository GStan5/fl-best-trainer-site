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

const SECRET_STEMS = ["password", "passwd", "token", "secret", "apikey", "credential", "cardnumber", "cvv", "authorization", "privatekey", "pwd", "bearer", "sessionid", "cookie", "accesskey", "ssn"];
function rejectSecrets(value, path = "payload", seen = new Set(), depth = 0) {
  if (value && typeof value === "object") {
    if (seen.has(value) || depth > 20) fail("invalid_payload", "payload is circular or too deeply nested");
    seen.add(value);
    for (const [k, v] of Object.entries(value)) {
      const normalized = k.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (SECRET_STEMS.some((stem) => normalized.includes(stem))) {
        fail("forbidden_payload_key", `${path}.${k} must never enter the event log`);
      }
      rejectSecrets(v, `${path}.${k}`, seen, depth + 1);
    }
    seen.delete(value);
  }
}
function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`;
  return JSON.stringify(v);
}
function fingerprint(event) {
  return canonical({ type: event.type, atIso: event.atIso, payload: event.payload });
}
function validatePayloadShape(type, payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    fail("invalid_payload", "payload must be a plain object");
  }
  const allowed = PERSISTENCE_CONFIG.payloadFields[type] ?? [];
  for (const k of Object.keys(payload)) {
    if (!allowed.includes(k)) fail("invalid_payload", `unexpected payload field ${k} for ${type}`);
    const v = payload[k];
    if (!(typeof v === "string" || (typeof v === "number" && Number.isFinite(v)))) {
      fail("invalid_payload", `payload.${k} must be a string or finite number`);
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
  if (event.type === "ownership_granted" && (typeof event.payload?.itemId !== "string" || !event.payload.itemId.trim())) {
    fail("invalid_payload", "ownership_granted needs non-empty itemId");
  }
  if (event.type === "membership_started" && (typeof event.payload?.tier !== "string" || !event.payload.tier.trim())) {
    fail("invalid_payload", "membership_started needs non-empty tier");
  }
  if (event.type === "progress_recorded" &&
      (typeof event.payload?.label !== "string" || !event.payload.label.trim() || typeof event.payload?.value !== "string" || !event.payload.value.trim())) {
    fail("invalid_payload", "progress_recorded needs string label and value");
  }
}

export function createStore({ profileId } = {}) {
  if (typeof profileId !== "string" || !profileId.trim()) fail("invalid_profile", "profileId required");
  profileId = profileId.trim();
  const accounts = new Map(); // accountId -> { version, events: [], byId: Map }

  function record(accountId) {
    if (typeof accountId === "string") accountId = accountId.trim();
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

    appendEvent(input = {}) {
      let { accountId, eventId, type, atIso, payload = {}, expectedVersion } = input ?? {};
      if (typeof accountId === "string") accountId = accountId.trim();
      if (typeof eventId === "string") eventId = eventId.trim();
      if (typeof accountId !== "string" || !accountId.trim()) fail("invalid_account", "accountId required");
      if (typeof eventId !== "string" || !eventId.trim()) fail("invalid_event", "eventId required");
      if (!PERSISTENCE_CONFIG.eventTypes.includes(type)) fail("unknown_event_type", type);
      requireZ(atIso);
      rejectSecrets(payload);
      validatePayloadShape(type, payload);
      const clean = { ...payload };
      if (typeof clean.itemId === "string") clean.itemId = clean.itemId.trim();
      if (typeof clean.tier === "string") clean.tier = clean.tier.trim();
      const event = { eventId, type, atIso, payload: clean };
      validateAmounts(event);
      const fp = fingerprint(event); // before any mutation

      let r = accounts.get(accountId);
      if (!r) {
        if (type !== "account_created") fail("unknown_account", accountId);
        if (expectedVersion !== undefined && expectedVersion !== 0) {
          fail("version_conflict", `expected ${expectedVersion}, current 0`);
        }
        r = { version: 0, events: [], byId: new Map() };
        accounts.set(accountId, r);
      }
      const prior = r.byId.get(eventId);
      if (prior) {
        if (prior.fingerprint !== fingerprint(event)) {
          fail("idempotency_conflict", "eventId reused with different content");
        }
        const { fingerprint: _f, ...receipt } = prior;
        return { ...receipt, duplicate: true };
      }
      const current = stateOf(accountId);
      if (current.deleted) fail("account_deleted", accountId);
      if (type === "account_created" && r.events.length) fail("account_exists", accountId);
      if (expectedVersion !== undefined && expectedVersion !== r.version) {
        fail("version_conflict", `expected ${expectedVersion}, current ${r.version}`);
      }
      if (type === "credit_applied" && payload.amountCents > current.creditBalanceCents) {
        fail("insufficient_credit", "credit cannot go negative");
      }
      if (type === "credit_issued" && !Number.isSafeInteger(current.creditBalanceCents + payload.amountCents)) {
        fail("invalid_amount", "credit balance would leave safe-integer range");
      }
      r.version += 1;
      const stored = { ...event, seq: r.version, profileId, accountId };
      r.events.push(stored);
      const receipt = { eventId, accountId, profileId, version: r.version, seq: r.version, duplicate: false };
      r.byId.set(eventId, { ...receipt, fingerprint: fp });
      return { ...receipt };
    },

    getState(accountId) {
      if (typeof accountId === "string") accountId = accountId.trim();
      const s = stateOf(accountId);
      if (s.deleted) return { accountId, profileId, deleted: true, ownership: [], membership: null, creditBalanceCents: 0, tenureWeeksBanked: 0, progress: [] };
      return structuredClone(s);
    },

    snapshot(accountId) {
      if (typeof accountId === "string") accountId = accountId.trim();
      const r = record(accountId);
      if (stateOf(accountId).deleted) {
        // Tombstone compaction: history does not survive deletion in a snapshot.
        const created = r.events.find((e) => e.type === "account_created");
        const deleted = r.events.find((e) => e.type === "account_deleted");
        const events = [created, deleted].filter(Boolean).map((e, i) => ({ ...structuredClone(e), seq: i + 1 }));
        return { schemaVersion: PERSISTENCE_CONFIG.schemaVersion, profileId, accountId, version: events.length, events };
      }
      return structuredClone({
        schemaVersion: PERSISTENCE_CONFIG.schemaVersion,
        profileId, accountId, version: r.version, events: r.events,
      });
    },

    restore(snapshot) {
      snapshot = snapshot && typeof snapshot === "object" ? structuredClone(snapshot) : snapshot;
      if (!snapshot || snapshot.schemaVersion !== PERSISTENCE_CONFIG.schemaVersion) {
        fail("unsupported_schema", "snapshot schemaVersion not supported");
      }
      if ((typeof snapshot.profileId === "string" ? snapshot.profileId.trim() : snapshot.profileId) !== profileId) fail("cross_profile", "snapshot belongs to another profile");
      if (typeof snapshot.accountId !== "string" || !snapshot.accountId.trim()) fail("invalid_snapshot", "accountId required");
      snapshot = { ...snapshot, accountId: snapshot.accountId.trim(), profileId: typeof snapshot.profileId === "string" ? snapshot.profileId.trim() : snapshot.profileId };
      if (!Array.isArray(snapshot.events) || !snapshot.events.length) fail("invalid_snapshot", "events must be a non-empty array");
      if (!Number.isSafeInteger(snapshot.version)) fail("invalid_snapshot", "version must be an integer");
      if (accounts.has(snapshot.accountId)) fail("account_exists", snapshot.accountId);
      const seen = new Set();
      snapshot.events.forEach((e, i) => {
        if (!e || typeof e !== "object" || Array.isArray(e)) fail("invalid_snapshot", "event must be an object");
        if (typeof e.eventId !== "string" || !e.eventId.trim()) fail("invalid_snapshot", "eventId must be non-empty string");
        e.eventId = e.eventId.trim();
        if (typeof e.accountId === "string") e.accountId = e.accountId.trim();
        if (typeof e.profileId === "string") e.profileId = e.profileId.trim();
        if (e.seq !== i + 1) fail("sequence_gap", `event seq ${e.seq} at position ${i + 1}`);
        if (seen.has(e.eventId)) fail("duplicate_event", e.eventId);
        seen.add(e.eventId);
        if (e.profileId !== profileId || e.accountId !== snapshot.accountId) {
          fail("cross_profile", "event profile/account mismatch");
        }
        if (!PERSISTENCE_CONFIG.eventTypes.includes(e.type)) fail("unknown_event_type", e.type);
        const allowed = ["seq", "eventId", "type", "atIso", "payload", "profileId", "accountId"];
        for (const k of Object.keys(e)) if (!allowed.includes(k)) fail("invalid_snapshot", `unexpected event field ${k}`);
        requireZ(e.atIso);
        rejectSecrets(e.payload);
        validatePayloadShape(e.type, e.payload);
        validateAmounts(e);
      });
      // Semantic replay: restore must enforce the same invariants as append.
      if (snapshot.events[0].type !== "account_created") fail("invalid_snapshot", "first event must be account_created");
      {
        let bal = 0; let deleted = false;
        snapshot.events.forEach((e, i) => {
          if (deleted) fail("invalid_snapshot", "events after account_deleted");
          if (e.type === "account_created" && i > 0) fail("invalid_snapshot", "duplicate account_created");
          if (e.type === "credit_issued") { bal += e.payload.amountCents; if (!Number.isSafeInteger(bal)) fail("invalid_amount", "balance unsafe"); }
          if (e.type === "credit_applied") { bal -= e.payload.amountCents; if (bal < 0) fail("insufficient_credit", "replay credit negative"); }
          if (e.type === "account_deleted") deleted = true;
        });
      }
      if (snapshot.version !== snapshot.events.length) fail("version_mismatch", "version != event count");
      // Replay must succeed and deletion tombstones survive restore.
      snapshot.events.reduce(reduce, emptyState(snapshot.accountId, profileId));
      const events = structuredClone(snapshot.events).map((e) => {
        if (typeof e.payload?.itemId === "string") e.payload.itemId = e.payload.itemId.trim();
        if (typeof e.payload?.tier === "string") e.payload.tier = e.payload.tier.trim();
        return e;
      });
      const r = { version: snapshot.version, events, byId: new Map() };
      for (const e of r.events) {
        r.byId.set(e.eventId, { eventId: e.eventId, accountId: e.accountId, profileId, version: e.seq, seq: e.seq, duplicate: false, fingerprint: fingerprint(e) });
      }
      accounts.set(snapshot.accountId, r);
      return { accountId: snapshot.accountId, version: r.version };
    },

    exportAccount(accountId) {
      if (typeof accountId === "string") accountId = accountId.trim();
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
const TRANSIENT = new Set(["version_conflict"]);
export function createOfflineQueue(store) {
  const pending = [];
  const dead = [];
  return {
    enqueue(event) {
      let copy;
      try { copy = structuredClone(event); } catch { fail("invalid_event", "queued event is not cloneable"); }
      pending.push(copy); return pending.length;
    },
    pendingCount() { return pending.length; },
    deadLetters() { return structuredClone(dead); },
    flush() {
      const receipts = [];
      let deadLettered = 0;
      while (pending.length) {
        try {
          receipts.push(store.appendEvent(pending[0]));
          pending.shift();
        } catch (e) {
          if (TRANSIENT.has(e.code) || !e.code) throw e; // transient: retain order, surface
          dead.push({ event: pending.shift(), code: e.code });
          deadLettered += 1;
        }
      }
      return { receipts, deadLettered };
    },
  };
}
