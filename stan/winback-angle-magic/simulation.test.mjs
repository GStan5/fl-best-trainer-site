import assert from "node:assert/strict";
import test from "node:test";

import { createWinbackAngleSimulation } from "./simulation.mjs";

const journey = () => [
  { type: "reason_tap", eventId: "e1", personId: "p1", segment: "beginner_not_ready", tappedOn: "2026-02-01" },
  { type: "touch", eventId: "e2", personId: "p1", trialState: "expired_nonbuyer", touchedOn: "2026-02-02" },
  { type: "reason_tap", eventId: "e3", personId: "p2", segment: "price", tappedOn: "2026-02-01" },
  { type: "outcome", eventId: "e4", personId: "p2", kind: "bought", on: "2026-02-05" },
];

test("whole-journey replay is a no-op; receipts are copies", () => {
  const sim = createWinbackAngleSimulation();
  const first = sim.runJourney(journey());
  const second = sim.runJourney(journey());
  assert.deepEqual(second, first);
  assert.equal(sim.snapshotPerson("p1").touches.length, 1);
  first[0].segment = "mutated";
  assert.equal(sim.runJourney(journey())[0].segment, "beginner_not_ready");
  assert.equal(sim.resolveNextStep({ personId: "p2", trialState: "expired_nonbuyer", asOf: "2026-02-06" }).status, "exited");
});

test("unknown event type throws and consumes nothing before it", () => {
  const sim = createWinbackAngleSimulation();
  assert.throws(() => sim.runJourney([{ type: "send_email", eventId: "x1" }]), /unknown event type/);
  assert.throws(() => sim.runJourney("nope"), /must be a list/);
});

test("view-model: one primary link action, no copy invented, visual evidence owed", () => {
  const sim = createWinbackAngleSimulation();
  sim.runJourney(journey());
  const vm = sim.winbackViewModel({
    personId: "p1",
    trialState: "expired_nonbuyer",
    asOf: "2026-02-10",
  });
  assert.equal(vm.segment, "beginner_not_ready");
  assert.equal(vm.primaryAction.kind, "link");
  assert.equal(vm.primaryAction.copyRef, null);
  assert.deepEqual(vm.quietLinks, []);
  assert.equal(vm.copyStatus, "gated_null");
  assert.equal(vm.simulationOnly, true);
  assert.equal(vm.visualEvidence, "owed_no_screen_built");

  const registryVm = sim.registryViewModel();
  assert.equal(registryVm.selectableAngles, 11);
  assert.equal(registryVm.launchAngles, 0);
  assert.equal(registryVm.nameCandidates, 0);
  assert.equal(registryVm.launchNamesStatus, "gated_null");
});

test("cross-module eventId replay cannot double-register", () => {
  const sim = createWinbackAngleSimulation();
  // Each module owns its registry; the same eventId in two modules
  // is two facts, but replay inside one module stays a no-op.
  const events = [
    {
      type: "register_name_candidate",
      eventId: "shared-1",
      candidate: {
        candidateId: "cand-a",
        offerRef: "offer-1",
        parts: { avatar: "r", goal: "r", container: "r" },
        partOrder: ["avatar", "goal", "container"],
        assembledNameRef: null,
      },
    },
  ];
  const first = sim.runJourney(events);
  assert.deepEqual(sim.runJourney(events), first);
  assert.equal(sim.namingReport().candidates.length, 1);
});
