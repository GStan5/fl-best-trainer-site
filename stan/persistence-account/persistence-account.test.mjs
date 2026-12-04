import test from "node:test";
import assert from "node:assert/strict";
import { createStore, createOfflineQueue } from "./store.mjs";
import { accountViewModel } from "./account.mjs";

const T = "2027-01-05T12:00:00Z";
function seeded() {
  const s = createStore({ profileId: "profile-1" });
  s.appendEvent({ accountId: "a1", eventId: "e1", type: "account_created", atIso: T });
  return s;
}

test("append + replay derives state; ownership survives membership cancel", () => {
  const s = seeded();
  s.appendEvent({ accountId: "a1", eventId: "e2", type: "ownership_granted", atIso: T, payload: { itemId: "flagship" } });
  s.appendEvent({ accountId: "a1", eventId: "e3", type: "membership_started", atIso: T, payload: { tier: "top" } });
  s.appendEvent({ accountId: "a1", eventId: "e4", type: "membership_cancelled", atIso: T });
  const st = s.getState("a1");
  assert.deepEqual(st.ownership, ["flagship"]);
  assert.equal(st.membership.status, "cancelled");
});

test("idempotent replay returns original receipt, no double credit", () => {
  const s = seeded();
  const ev = { accountId: "a1", eventId: "c1", type: "credit_issued", atIso: T, payload: { amountCents: 19600 } };
  const r1 = s.appendEvent(ev);
  const r2 = s.appendEvent(ev);
  assert.equal(r2.duplicate, true);
  assert.equal(r2.version, r1.version);
  assert.equal(s.getState("a1").creditBalanceCents, 19600);
});

test("optimistic concurrency conflict fails closed", () => {
  const s = seeded();
  assert.throws(
    () => s.appendEvent({ accountId: "a1", eventId: "x", type: "tenure_week_banked", atIso: T, expectedVersion: 99 }),
    (e) => e.code === "version_conflict",
  );
  assert.equal(s.getState("a1").tenureWeeksBanked, 0);
});

test("credit cannot go negative; amounts are safe integers", () => {
  const s = seeded();
  assert.throws(
    () => s.appendEvent({ accountId: "a1", eventId: "c", type: "credit_applied", atIso: T, payload: { amountCents: 1 } }),
    (e) => e.code === "insufficient_credit",
  );
  assert.throws(
    () => s.appendEvent({ accountId: "a1", eventId: "c2", type: "credit_issued", atIso: T, payload: { amountCents: 1.5 } }),
    (e) => e.code === "invalid_amount",
  );
});

test("unknown event type, secret keys, offset timestamps rejected", () => {
  const s = seeded();
  assert.throws(() => s.appendEvent({ accountId: "a1", eventId: "u", type: "nope", atIso: T }), (e) => e.code === "unknown_event_type");
  assert.throws(
    () => s.appendEvent({ accountId: "a1", eventId: "u2", type: "progress_recorded", atIso: T, payload: { nested: { password: "x" } } }),
    (e) => e.code === "forbidden_payload_key",
  );
  assert.throws(
    () => s.appendEvent({ accountId: "a1", eventId: "u3", type: "tenure_week_banked", atIso: "2027-01-05T12:00:00+02:00" }),
    (e) => e.code === "malformed_timestamp",
  );
});

test("snapshot JSON round-trip restores identical state; cross-profile rejected", () => {
  const s = seeded();
  s.appendEvent({ accountId: "a1", eventId: "e2", type: "credit_issued", atIso: T, payload: { amountCents: 500 } });
  const snap = JSON.parse(JSON.stringify(s.snapshot("a1")));
  const s2 = createStore({ profileId: "profile-1" });
  s2.restore(snap);
  assert.deepEqual(s2.getState("a1"), s.getState("a1"));
  const other = createStore({ profileId: "profile-2" });
  assert.throws(() => other.restore(snap), (e) => e.code === "cross_profile");
});

test("tampered snapshot (sequence gap / duplicate id) rejected", () => {
  const s = seeded();
  s.appendEvent({ accountId: "a1", eventId: "e2", type: "tenure_week_banked", atIso: T });
  const snap = s.snapshot("a1");
  snap.events[1].seq = 7;
  assert.throws(() => createStore({ profileId: "profile-1" }).restore(snap), (e) => e.code === "sequence_gap");
  const snap2 = s.snapshot("a1");
  snap2.events[1].eventId = "e1";
  assert.throws(() => createStore({ profileId: "profile-1" }).restore(snap2), (e) => e.code === "duplicate_event");
});

test("deletion tombstone: appends denied, export reports deleted, restore stays deleted", () => {
  const s = seeded();
  s.appendEvent({ accountId: "a1", eventId: "d1", type: "account_deleted", atIso: T });
  assert.throws(
    () => s.appendEvent({ accountId: "a1", eventId: "e9", type: "tenure_week_banked", atIso: T }),
    (e) => e.code === "account_deleted",
  );
  const ex = s.exportAccount("a1");
  assert.equal(ex.deleted, true);
  assert.equal(ex.events, null);
  const s2 = createStore({ profileId: "profile-1" });
  s2.restore(JSON.parse(JSON.stringify(s.snapshot("a1"))));
  assert.equal(s2.getState("a1").deleted, true);
});

test("offline queue flushes in order; conflict surfaces, rest retained", () => {
  const s = seeded();
  const q = createOfflineQueue(s);
  q.enqueue({ accountId: "a1", eventId: "q1", type: "tenure_week_banked", atIso: T });
  q.enqueue({ accountId: "a1", eventId: "q2", type: "tenure_week_banked", atIso: T, expectedVersion: 99 });
  q.enqueue({ accountId: "a1", eventId: "q3", type: "tenure_week_banked", atIso: T });
  assert.throws(() => q.flush(), (e) => e.code === "version_conflict");
  assert.equal(q.pendingCount(), 2);
  assert.equal(s.getState("a1").tenureWeeksBanked, 1);
});

test("account view-model separates ownership/access, seams null", () => {
  const s = seeded();
  s.appendEvent({ accountId: "a1", eventId: "e2", type: "ownership_granted", atIso: T, payload: { itemId: "flagship" } });
  const vm = accountViewModel(s.getState("a1"), { pendingCount: 2 });
  assert.equal(vm.screens.length, 4);
  assert.equal(vm.seams.signInProvider, null);
  const overview = Object.fromEntries(vm.screens[0].rows);
  assert.equal(overview["Owned forever"], "flagship");
  assert.equal(overview["Membership access"], "Not active");
});

test("checker regressions: restore semantics, secret variants, fingerprint, queue dead-letter", () => {
  const s = seeded();
  const base = s.snapshot("a1");
  const mk = (events) => ({ schemaVersion: 1, profileId: "profile-1", accountId: "a1", version: events.length,
    events: events.map((e, i) => ({ seq: i + 1, profileId: "profile-1", accountId: "a1", atIso: T, payload: {}, ...e })) });
  assert.throws(() => createStore({ profileId: "profile-1" }).restore(mk([
    { eventId: "e1", type: "account_created" },
    { eventId: "e2", type: "credit_applied", payload: { amountCents: 500 } }])), (e) => e.code === "insufficient_credit");
  assert.throws(() => createStore({ profileId: "profile-1" }).restore(mk([
    { eventId: "e1", type: "account_created" }, { eventId: "e2", type: "account_deleted" },
    { eventId: "e3", type: "credit_issued", payload: { amountCents: 1 } }])), (e) => e.code === "invalid_snapshot");
  assert.throws(() => createStore({ profileId: "profile-1" }).restore({ ...base, events: null }), (e) => e.code === "invalid_snapshot");
  for (const k of ["passwordHash", "access_token", "apiKey", "client_secret", "authorization", "cvv"]) {
    assert.throws(() => s.appendEvent({ accountId: "a1", eventId: "k" + k, type: "progress_recorded", atIso: T,
      payload: { label: "x", value: "1", [k]: "y" } }), (e) => e.code === "forbidden_payload_key", k);
  }
  s.appendEvent({ accountId: "a1", eventId: "c1", type: "credit_issued", atIso: T, payload: { amountCents: 500 } });
  assert.throws(() => s.appendEvent({ accountId: "a1", eventId: "c1", type: "account_deleted", atIso: T }),
    (e) => e.code === "idempotency_conflict");
  assert.throws(() => s.appendEvent({ accountId: "a1", eventId: "m1", type: "membership_started", atIso: T, payload: {} }),
    (e) => e.code === "invalid_payload");
  const q = createOfflineQueue(s);
  q.enqueue({ accountId: "a1", eventId: "d1", type: "account_deleted", atIso: T });
  q.enqueue({ accountId: "a1", eventId: "w1", type: "tenure_week_banked", atIso: T });
  const out = q.flush();
  assert.equal(out.deadLettered, 1);
  assert.equal(q.pendingCount(), 0);
  assert.equal(s.getState("a1").creditBalanceCents, 0); // deleted state minimal
});

test("re-audit regressions: allowlist, atomicity, canonical fingerprint, queue malformed", () => {
  const s = seeded();
  assert.throws(() => s.appendEvent({ accountId: "a1", eventId: "x1", type: "credit_issued", atIso: T,
    payload: { amountCents: 500, x: 10n } }), (e) => e.code === "invalid_payload");
  assert.equal(s.getState("a1").creditBalanceCents, 0);
  assert.throws(() => s.appendEvent({ accountId: "a1", eventId: "x2", type: "progress_recorded", atIso: T,
    payload: { label: "x", value: "1", pwd: "hunter2" } }), (e) => e.code === "forbidden_payload_key");
  s.appendEvent({ accountId: "a1", eventId: "c9", type: "progress_recorded", atIso: T, payload: { label: "a", value: "1" } });
  const dup = s.appendEvent({ accountId: "a1", eventId: "c9", type: "progress_recorded", atIso: T, payload: { value: "1", label: "a" } });
  assert.equal(dup.duplicate, true);
  const q = createOfflineQueue(s);
  q.enqueue(null);
  q.enqueue({ accountId: "a1", eventId: "w9", type: "tenure_week_banked", atIso: T });
  const out = q.flush();
  assert.equal(out.deadLettered, 1);
  assert.equal(q.flush().deadLettered, 0);
  assert.equal(s.getState("a1").tenureWeeksBanked, 1);
  s.appendEvent({ accountId: "a1", eventId: "d9", type: "account_deleted", atIso: T });
  assert.deepEqual(s.snapshot("a1").events.map((e) => e.type), ["account_created", "account_deleted"]);
});

test("final checker regressions: phantom account, circular payload, restore trim", () => {
  const s = createStore({ profileId: "profile-1" });
  assert.throws(() => s.appendEvent({ accountId: "ghost", eventId: "g1", type: "account_created", atIso: T, expectedVersion: 99 }),
    (e) => e.code === "version_conflict");
  assert.throws(() => s.getState("ghost"), (e) => e.code === "unknown_account");
  const s2 = seeded();
  const circ = { label: "x", value: "1" }; circ.self = circ;
  assert.throws(() => s2.appendEvent({ accountId: "a1", eventId: "circ", type: "progress_recorded", atIso: T, payload: circ }),
    (e) => e.code === "invalid_payload");
  const q = createOfflineQueue(s2);
  q.enqueue({ accountId: "a1", eventId: "circ2", type: "progress_recorded", atIso: T, payload: circ });
  q.enqueue({ accountId: "a1", eventId: "w10", type: "tenure_week_banked", atIso: T });
  assert.equal(q.flush().deadLettered, 1);
  assert.equal(s2.getState("a1").tenureWeeksBanked, 1);
  assert.throws(() => accountViewModel({}), (e) => e.code === "invalid_state");
});

test("id canonicalization + nested view-model validation", () => {
  const s = createStore({ profileId: " profile-1 " });
  s.appendEvent({ accountId: " a1 ", eventId: " e1 ", type: "account_created", atIso: T });
  s.appendEvent({ accountId: "a1", eventId: " c1 ", type: "credit_issued", atIso: T, payload: { amountCents: 100 } });
  const dup = s.appendEvent({ accountId: "a1", eventId: "c1", type: "credit_issued", atIso: T, payload: { amountCents: 100 } });
  assert.equal(dup.duplicate, true);
  assert.equal(s.getState("a1").creditBalanceCents, 100);
  const snap = s.snapshot("a1"); snap.accountId = "   ";
  assert.throws(() => createStore({ profileId: "profile-1" }).restore(snap), (e) => e.code === "invalid_snapshot");
  assert.throws(() => accountViewModel({ ownership: [{}], membership: null, creditBalanceCents: -5, tenureWeeksBanked: -1, progress: [null] }),
    (e) => e.code === "invalid_state");
});

test("read APIs canonicalize accountId; blank progress rejected in view-model", () => {
  const s = createStore({ profileId: "profile-1" });
  s.appendEvent({ accountId: " a1 ", eventId: "e1", type: "account_created", atIso: T });
  assert.equal(s.getState(" a1 ").accountId, "a1");
  assert.equal(s.snapshot(" a1 ").accountId, "a1");
  assert.equal(s.exportAccount(" a1 ").accountId, "a1");
  assert.throws(() => accountViewModel({ ownership: [], membership: null, creditBalanceCents: 0, tenureWeeksBanked: 0, progress: [{ label: " ", value: " " }] }),
    (e) => e.code === "invalid_state");
});
