import assert from "node:assert/strict";
import test from "node:test";

import { createSupportCapacitySimulation } from "./simulation.mjs";

function journey() {
  return [
    { type: "open_case", eventId: "e1", caseId: "k1", memberId: "member-1", category: "access", openedOn: "2026-01-05" },
    { type: "resolve_case", eventId: "e2", caseId: "k1", resolvedOn: "2026-01-06" },
    { type: "issue_credit", eventId: "e3", creditId: "c1", memberId: "member-1", kind: "written_fix", source: "free", issuedOn: "2026-01-01" },
    { type: "submit_credit", eventId: "e4", creditId: "c1", submittedOn: "2026-01-05" },
    { type: "assign_work", eventId: "e5", creditId: "c1", builderId: "sam", checkerId: "lee" },
    { type: "complete_work", eventId: "e6", creditId: "c1", checkedBy: "lee", completedOn: "2026-01-07" },
  ];
}

test("end-to-end: access case routed+resolved, free Written Fix queued, checked, completed", () => {
  const sim = createSupportCapacitySimulation();
  const receipts = sim.runJourney(journey());
  assert.deepEqual(receipts.map((r) => r.status), [
    "case_routed",
    "case_resolved",
    "credit_issued",
    "queued",
    "assigned",
    "completed",
  ]);
  assert.equal(sim.capacityReport({ onDate: "2026-01-05" }).used.freeCap, 1);
  assert.equal(sim.supportReport("2026-01-12").byCategory.access.resolved, 1);
});

test("whole-journey replay is a no-op, including mutated replay", () => {
  const sim = createSupportCapacitySimulation();
  sim.runJourney(journey());
  const replay = sim.runJourney(journey());
  assert.ok(replay.every((r) => r.status === "duplicate_event"));
  const mutated = journey();
  mutated[4] = { ...mutated[4], builderId: "lee", checkerId: "lee" };
  assert.equal(sim.runJourney(mutated)[4].status, "duplicate_event");
  assert.equal(sim.snapshotCredit("c1").status, "completed");
  assert.equal(sim.capacityReport({ onDate: "2026-01-05" }).used.total, 1);
});

test("unknown event type throws; no contact-shaped event exists", () => {
  const sim = createSupportCapacitySimulation();
  assert.throws(() => sim.runJourney([{ type: "send_reply", eventId: "x" }]), TypeError);
  assert.throws(() => sim.runJourney([{ type: "book_call", eventId: "x" }]), TypeError);
});
