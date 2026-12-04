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
  const vm = accountViewModel(s.getState("a1"), { sync: "offline", pendingCount: 2 });
  assert.equal(vm.screens.length, 4);
  assert.equal(vm.seams.signInProvider, null);
  const overview = Object.fromEntries(vm.screens[0].rows);
  assert.equal(overview["Owned forever"], "flagship");
  assert.equal(overview["Membership access"], "Not active");
});
