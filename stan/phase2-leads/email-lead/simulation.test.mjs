import assert from "node:assert/strict";
import test from "node:test";

import { EMAIL_LEAD_CONFIG } from "./config.mjs";
import { createEmailLeadSimulation } from "./simulation.mjs";

const C = EMAIL_LEAD_CONFIG;
const DAY = C.time.dayMs;
const T0 = DAY * 20000;
const VERIFIED = {
  ...C,
  deliverabilityGate: { ...C.deliverabilityGate, status: "verified" },
};

const person = (overrides = {}) => ({
  personId: "person-1",
  marketingConsent: "granted",
  deliveryConsent: "granted",
  unsubscribed: false,
  suppressed: false,
  boughtAnything: false,
  boughtBeyondPitchTarget: false,
  silentDays: 0,
  ownedSubjectIds: [],
  ...overrides,
});

const item = (overrides = {}) => ({
  id: "item-1",
  personId: "person-1",
  kind: "sequence",
  campaignId: "sequence-step-1",
  dueAt: T0,
  copyApproved: true,
  cta: { type: "link", hrefRef: "cta-ref-1" },
  ...overrides,
});

function seeded(config = VERIFIED) {
  const sim = createEmailLeadSimulation(config);
  sim.upsertPerson({ eventId: "person-1-upsert", person: person() });
  return sim;
}

test("deferred mail stays queued and sends on a later run, not dropped", () => {
  const sim = seeded();
  sim.enqueue({ eventId: "e1", item: item({ id: "seq" }) });
  sim.enqueue({
    eventId: "e2",
    item: item({ id: "weekly", kind: "weekly", campaignId: "weekly-1" }),
  });
  const first = sim.runArbitration({
    eventId: "run-1",
    now: T0,
    allowlistPersonIds: ["person-1"],
  });
  assert.equal(first.queueSizeAfter, 1);
  const second = sim.runArbitration({
    eventId: "run-2",
    now: T0 + DAY,
    allowlistPersonIds: ["person-1"],
  });
  const weekly = second.decisions.find((d) => d.itemId === "weekly");
  assert.equal(weekly.action, "send");
  assert.equal(second.queueSizeAfter, 0);
  assert.equal(second.simulatedSendCount, 2);
  for (const sent of sim.snapshot().sentLog) {
    assert.equal(sent.simulated, true);
    assert.equal(sent.live, false);
  }
});

test("run replay is idempotent: no duplicate send, original outcome returned", () => {
  const sim = seeded();
  sim.enqueue({ eventId: "e1", item: item() });
  const first = sim.runArbitration({
    eventId: "run-1",
    now: T0,
    allowlistPersonIds: ["person-1"],
  });
  const replay = sim.runArbitration({
    eventId: "run-1",
    now: T0,
    allowlistPersonIds: ["person-1"],
  });
  assert.equal(replay.replayed, true);
  assert.equal(replay.mutatedReplay, false);
  assert.deepEqual(replay.decisions, first.decisions);
  assert.equal(sim.snapshot().sentLog.length, 1);
});

test("mutated replay is a no-op returning the original outcome", () => {
  const sim = seeded();
  sim.enqueue({ eventId: "e1", item: item() });
  sim.runArbitration({
    eventId: "run-1",
    now: T0,
    allowlistPersonIds: ["person-1"],
  });
  const mutated = sim.runArbitration({
    eventId: "run-1",
    now: T0 + 30 * DAY,
    allowlistPersonIds: [],
  });
  assert.equal(mutated.replayed, true);
  assert.equal(mutated.mutatedReplay, true);
  assert.equal(sim.snapshot().sentLog.length, 1);
});

test("enqueue replay and duplicate item id never queue twice", () => {
  const sim = seeded();
  sim.enqueue({ eventId: "e1", item: item() });
  const replay = sim.enqueue({ eventId: "e1", item: item() });
  assert.equal(replay.replayed, true);
  const duplicate = sim.enqueue({ eventId: "e2", item: item() });
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.reasonCode, "duplicate-queue-item-id");
  assert.deepEqual(sim.snapshot().queuedItemIds, ["item-1"]);
});

test("a thrown call consumes nothing and its eventId stays usable", () => {
  const sim = seeded();
  assert.throws(
    () => sim.enqueue({ eventId: "e1", item: item({ kind: "broadcast" }) }),
    /unknown kind/,
  );
  const retry = sim.enqueue({ eventId: "e1", item: item() });
  assert.equal(retry.ok, true);
  assert.throws(
    () =>
      sim.enqueue({
        eventId: "e2",
        item: item({ id: "x", personId: "ghost" }),
      }),
    /unknown personId/,
  );
});

test("terminal skips leave the queue; send-gate blackout does not resurrect", () => {
  const sim = seeded();
  sim.enqueue({ eventId: "e1", item: item() });
  const gated = sim.runArbitration({
    eventId: "run-1",
    now: T0,
    allowlistPersonIds: [],
  });
  assert.equal(gated.decisions[0].reasonCode, "skipped-not-allowlisted");
  assert.equal(gated.queueSizeAfter, 0);
  const later = sim.runArbitration({
    eventId: "run-2",
    now: T0 + DAY,
    allowlistPersonIds: ["person-1"],
  });
  assert.equal(later.decisions.length, 0);
  assert.equal(sim.snapshot().sentLog.length, 0);
});

test("final winback step suppresses the person for later runs", () => {
  const sim = createEmailLeadSimulation(VERIFIED);
  sim.upsertPerson({
    eventId: "p1",
    person: person({ silentDays: C.sunset.silentDays + 10 }),
  });
  sim.enqueue({
    eventId: "e1",
    item: item({
      id: "winback-3",
      kind: "winback",
      campaignId: "winback-step-3",
      isFinalWinbackStep: true,
    }),
  });
  sim.enqueue({
    eventId: "e2",
    item: item({
      id: "weekly",
      kind: "weekly",
      campaignId: "weekly-1",
      dueAt: T0 + 2 * DAY,
    }),
  });
  sim.runArbitration({
    eventId: "run-1",
    now: T0,
    allowlistPersonIds: ["person-1"],
  });
  const after = sim.snapshot().persons[0];
  assert.equal(after.suppressed, true);
  assert.equal(after.suppressionReason, "winback-exhausted");
  const later = sim.runArbitration({
    eventId: "run-2",
    now: T0 + 2 * DAY,
    allowlistPersonIds: ["person-1"],
  });
  assert.equal(later.decisions[0].reasonCode, "suppressed");
});

test("person fact updates apply to later runs (bought skip)", () => {
  const sim = seeded();
  sim.enqueue({
    eventId: "e1",
    item: item({
      campaignId: "sequence-step-3-pitch",
      skipIfBoughtAnything: true,
      onSkipAdvanceTo: "sequence-step-4-check-in",
      dueAt: T0 + DAY,
    }),
  });
  sim.upsertPerson({
    eventId: "p2",
    person: person({ boughtAnything: true }),
  });
  const result = sim.runArbitration({
    eventId: "run-1",
    now: T0 + DAY,
    allowlistPersonIds: ["person-1"],
  });
  assert.equal(result.decisions[0].reasonCode, "skipped-already-bought");
  assert.equal(result.decisions[0].advanceTo, "sequence-step-4-check-in");
});

test("magnet ledger records opt-ins by variation and buyers idempotently", () => {
  const sim = seeded();
  sim.recordMagnetEvent({
    eventId: "m1",
    magnetId: "free-7-day-guide",
    type: "opt-in",
    variationId: "guide-headline-a",
    count: 120,
  });
  const replay = sim.recordMagnetEvent({
    eventId: "m1",
    magnetId: "free-7-day-guide",
    type: "opt-in",
    variationId: "guide-headline-a",
    count: 120,
  });
  assert.equal(replay.replayed, true);
  sim.recordMagnetEvent({
    eventId: "m2",
    magnetId: "free-7-day-guide",
    type: "buyer",
    count: 12,
  });
  sim.recordMagnetEvent({
    eventId: "m3",
    magnetId: "free-7-day-guide",
    type: "click",
    count: 30,
  });
  const numbers = sim.fourNumbersFor("free-7-day-guide");
  assert.equal(numbers.optIns, 120);
  assert.equal(numbers.leadToBuyer.rate, 0.1);
  assert.equal(numbers.judgement, "judgeable-by-lead-to-buyer-rate");
  assert.equal(numbers.emailEngagement.clicks, 30);
  // Subscriber state is not tracked by the ledger: blank, not zero.
  assert.equal(numbers.subscriberState, null);
  const ledger = sim.snapshot().magnets[0].ledger;
  assert.equal(ledger.optInsByVariation["guide-headline-a"], 120);
});

test("magnet ledger rejects buyers beyond leads and unknown magnets", () => {
  const sim = seeded();
  assert.throws(
    () =>
      sim.recordMagnetEvent({
        eventId: "m1",
        magnetId: "free-7-day-guide",
        type: "buyer",
        count: 1,
      }),
    /cannot exceed/,
  );
  assert.throws(
    () =>
      sim.recordMagnetEvent({
        eventId: "m2",
        magnetId: "nope",
        type: "opt-in",
      }),
    /unknown magnetId/,
  );
  // Thrown events consume nothing: m1 can be reused correctly.
  const ok = sim.recordMagnetEvent({
    eventId: "m1",
    magnetId: "free-7-day-guide",
    type: "opt-in",
    count: 5,
  });
  assert.equal(ok.ok, true);
});

test("shipped config simulation: marketing gated blank, delivery still sends", () => {
  const sim = seeded(C);
  sim.enqueue({ eventId: "e1", item: item({ id: "seq" }) });
  sim.enqueue({
    eventId: "e2",
    item: item({
      id: "delivery",
      kind: "transactional-delivery",
      campaignId: "guide-delivery",
    }),
  });
  const result = sim.runArbitration({
    eventId: "run-1",
    now: T0,
    allowlistPersonIds: ["person-1"],
  });
  const byId = Object.fromEntries(result.decisions.map((d) => [d.itemId, d]));
  assert.equal(byId.seq.reasonCode, "deliverability-gate-blank-gated");
  assert.equal(byId.delivery.action, "send");
  assert.equal(result.queueSizeAfter, 1);
});

test("magnet ledger rejects unregistered variation ids", () => {
  const sim = seeded();
  assert.throws(
    () =>
      sim.recordMagnetEvent({
        eventId: "m1",
        magnetId: "free-7-day-guide",
        type: "opt-in",
        variationId: "invented-variation",
        count: 1,
      }),
    /not registered/,
  );
  assert.equal(sim.fourNumbersFor("free-7-day-guide").optIns, 0);
});
