// In-memory adapter wiring support routing + capacity queue into typed
// journeys. Whole-journey replay is a no-op (eventId idempotency, mutated
// and cross-method replays included). Receipts are copies.

import { SUPPORT_CAPACITY_CONFIG } from "./config.mjs";
import { createCapacityQueue } from "./queue.mjs";
import { createSupportDesk } from "./support.mjs";
import { requireId, requireObject } from "./validation.mjs";

export function createSupportCapacitySimulation(config = SUPPORT_CAPACITY_CONFIG) {
  const desk = createSupportDesk(config);
  const queue = createCapacityQueue(config);

  const handlers = {
    open_case: (e) => desk.openCase(e),
    resolve_case: (e) => desk.resolveCase(e),
    issue_credit: (e) => queue.issueCredit(e),
    submit_credit: (e) => queue.submitCredit(e),
    promote_waitlist: (e) => queue.promoteWaitlist(e),
    withdraw_submission: (e) => queue.withdrawSubmission(e),
    assign_work: (e) => queue.assignWork(e),
    complete_work: (e) => queue.completeWork(e),
    expire_credits: (e) => queue.expireCredits(e),
  };

  function runJourney(events) {
    if (!Array.isArray(events)) throw new TypeError("events must be a list");
    const receipts = [];
    for (const event of events) {
      requireObject(event, "event");
      const type = requireId(event.type, "event.type");
      const handler = handlers[type];
      if (!handler) throw new TypeError(`unknown event type: ${type}`);
      receipts.push(handler(event));
    }
    return receipts;
  }

  return {
    runJourney,
    supportReport: desk.supportReport,
    snapshotCase: desk.snapshotCase,
    capacityReport: queue.capacityReport,
    snapshotCredit: queue.snapshotCredit,
  };
}
