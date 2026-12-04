import assert from "node:assert/strict";
import test from "node:test";

import { OFFER_GRID_CONFIG } from "./config.mjs";
import { createOfferSimulation } from "./simulation.mjs";

const C = OFFER_GRID_CONFIG;
const CAP = C.membership.founding.cap;
const request = (sim, n, founderEligible = true) =>
  sim.requestFoundingSpot({
    eventId: `evt-${n}`,
    personId: `person-${n}`,
    founderEligible,
  });

test("founding allocation stops exactly at the configured cap", () => {
  const sim = createOfferSimulation(C);
  for (let n = 0; n < CAP; n += 1) {
    assert.equal(request(sim, n).status, "allocated");
  }
  const over = request(sim, CAP);
  assert.equal(over.status, "unavailable-cap-full");
  assert.equal(over.allocated, false);
  const snap = sim.snapshot();
  assert.equal(snap.foundingCap, 20);
  assert.equal(snap.foundingSpotsTaken, CAP);
  assert.equal(snap.foundingSpotsRemaining, 0);
  assert.equal(snap.allocatedPersonIds.length, CAP);
});

test("gated or ineligible requests consume no spot", () => {
  const sim = createOfferSimulation(C);
  assert.equal(request(sim, "open", null).status, "gated");
  assert.equal(request(sim, "no", false).status, "ineligible");
  assert.equal(sim.snapshot().foundingSpotsTaken, 0);
  // The next eligible request still gets the first spot.
  assert.equal(request(sim, "yes", true).status, "allocated");
  assert.equal(sim.snapshot().foundingSpotsTaken, 1);
});

test("one founding spot per person, however many requests", () => {
  const sim = createOfferSimulation(C);
  assert.equal(request(sim, 1).status, "allocated");
  const again = sim.requestFoundingSpot({
    eventId: "evt-again",
    personId: "person-1",
    founderEligible: true,
  });
  assert.equal(again.status, "already-allocated");
  assert.equal(sim.snapshot().foundingSpotsTaken, 1);
});

test("replay by eventId is a no-op, even mutated", () => {
  const sim = createOfferSimulation(C);
  const first = request(sim, 1);
  assert.equal(first.replayed, false);
  const replay = sim.requestFoundingSpot({
    eventId: "evt-1",
    personId: "someone-else",
    founderEligible: false,
  });
  assert.equal(replay.replayed, true);
  assert.equal(replay.status, "allocated");
  assert.equal(replay.personId, "person-1");
  assert.equal(sim.snapshot().foundingSpotsTaken, 1);
  assert.deepEqual(sim.snapshot().allocatedPersonIds, ["person-1"]);
});

test("a thrown request consumes nothing and its eventId stays usable", () => {
  const sim = createOfferSimulation(C);
  assert.throws(
    () =>
      sim.requestFoundingSpot({
        eventId: "evt-bad",
        personId: "person-bad",
        founderEligible: "yes",
      }),
    /founderEligible/,
  );
  assert.equal(sim.snapshot().foundingSpotsTaken, 0);
  const retry = sim.requestFoundingSpot({
    eventId: "evt-bad",
    personId: "person-bad",
    founderEligible: true,
  });
  assert.equal(retry.status, "allocated");
});

test("requests reject smuggled fields and missing ids", () => {
  const sim = createOfferSimulation(C);
  assert.throws(
    () =>
      sim.requestFoundingSpot({
        eventId: "e1",
        personId: "p1",
        founderEligible: true,
        capOverride: 999,
      }),
    /unknown key/,
  );
  assert.throws(
    () => sim.requestFoundingSpot({ personId: "p1", founderEligible: true }),
    /eventId/,
  );
  assert.throws(
    () => sim.requestFoundingSpot({ eventId: "e1", founderEligible: true }),
    /personId/,
  );
  assert.equal(sim.snapshot().foundingSpotsTaken, 0);
});

test("resolveFor uses the simulation count as the single source of truth", () => {
  const sim = createOfferSimulation(C);
  for (let n = 0; n < CAP; n += 1) request(sim, n);
  const r = sim.resolveFor({ founderEligible: true });
  const founding = r.membership.find(
    (row) => row.id === "membership-founding-cycle",
  );
  assert.equal(founding.status, "unavailable-cap-full");
  assert.equal(founding.priceMinor, null);
  assert.throws(
    () => sim.resolveFor({ founderEligible: true, foundingSpotsTaken: 0 }),
    /owned by the simulation/,
  );
});

test("resolveFor before cap fills prices founding for asserted eligible", () => {
  const sim = createOfferSimulation(C);
  request(sim, 1);
  const r = sim.resolveFor({ founderEligible: true });
  const founding = r.membership.find(
    (row) => row.id === "membership-founding-cycle",
  );
  assert.equal(founding.status, "eligible");
  assert.equal(founding.priceMinor, 9200);
  assert.equal(founding.spotsTaken, 1);
  assert.equal(founding.spotsRemaining, CAP - 1);
});

test("snapshots and receipts are copies; caller mutation cannot leak in", () => {
  const sim = createOfferSimulation(C);
  const receipt = request(sim, 1);
  receipt.snapshot.allocatedPersonIds.push("intruder");
  receipt.status = "hacked";
  const snap = sim.snapshot();
  snap.allocatedPersonIds.length = 0;
  assert.deepEqual(sim.snapshot().allocatedPersonIds, ["person-1"]);
  const replay = request(sim, 1);
  assert.equal(replay.status, "allocated");
});

test("whole-journey replay allocates each spot exactly once", () => {
  const sim = createOfferSimulation(C);
  const journey = Array.from({ length: CAP + 5 }, (_, n) => ({
    eventId: `j-${n}`,
    personId: `j-person-${n}`,
    founderEligible: true,
  }));
  for (const event of journey) sim.requestFoundingSpot(event);
  const before = sim.snapshot();
  for (const event of journey) {
    assert.equal(sim.requestFoundingSpot(event).replayed, true);
  }
  assert.deepEqual(sim.snapshot(), before);
  assert.equal(before.foundingSpotsTaken, CAP);
});
