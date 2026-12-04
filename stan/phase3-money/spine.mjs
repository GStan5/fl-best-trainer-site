// Unified pure event processor for the money/ownership spine.
// No database, network, or provider imports: this is the logic a webhook or
// checkout adapter would call, proven here without either.
//
// One global processed-event set guards every event type, so a webhook
// replay or duplicate submission (same event id, whatever payload the
// replay carries) can never double-issue credit, double-apply credit,
// double-shift a charge date, or double-grant access.

import {
  applyCredit,
  emptyLedger,
  issueCredit,
  refundAsCredit,
} from "./credits.mjs";
import {
  advanceChargeDate,
  initialTenureState,
  processTenureEvent,
} from "./tenure.mjs";
import { emptyAccessState, processAccessEvent } from "./ownership.mjs";

export function initialMoneySpineState(nextChargeDateIso) {
  return {
    ledger: emptyLedger(),
    tenure: initialTenureState(nextChargeDateIso),
    access: emptyAccessState(),
    processedEventIds: [],
  };
}

/**
 * Process one money event.
 * @param {object} state from initialMoneySpineState / a previous result
 * @param {{tenure: import("./tenure.mjs").TenureConfig}} config
 * @param {object} event one of:
 *   credit_issued {creditId, kind, amountMinor}
 *   refund_issued {creditId, amountMinor}        (credit only, never cash)
 *   credit_applied {amountDueMinor}
 *   complete_weeks_recorded {completeWeeks}
 *   charge_date_advanced {weeks}
 *   item_purchased {itemId}
 *   membership_started | membership_renewed |
 *   membership_lapsed | membership_cancelled
 *   — every event carries a unique eventId
 */
export function processMoneyEvent(state, config, event) {
  if (typeof event.eventId !== "string" || event.eventId.length === 0) {
    throw new TypeError("eventId must be a non-empty string");
  }
  if (state.processedEventIds.includes(event.eventId)) {
    return { state, duplicate: true };
  }

  let { ledger, tenure, access } = state;
  switch (event.type) {
    case "credit_issued":
      ledger = issueCredit(ledger, {
        eventId: event.eventId,
        creditId: event.creditId,
        kind: event.kind,
        amountMinor: event.amountMinor,
      }).state;
      break;
    case "refund_issued":
      // Refund-as-credit only; no cash leaves through this spine.
      ledger = refundAsCredit(ledger, {
        eventId: event.eventId,
        creditId: event.creditId,
        amountMinor: event.amountMinor,
      }).state;
      break;
    case "credit_applied":
      ledger = applyCredit(ledger, {
        eventId: event.eventId,
        amountDueMinor: event.amountDueMinor,
      }).state;
      break;
    case "complete_weeks_recorded":
      tenure = processTenureEvent(tenure, config.tenure, {
        eventId: event.eventId,
        completeWeeks: event.completeWeeks,
      }).state;
      break;
    case "charge_date_advanced":
      tenure = advanceChargeDate(tenure, {
        eventId: event.eventId,
        weeks: event.weeks,
      }).state;
      break;
    case "item_purchased":
    case "membership_started":
    case "membership_renewed":
    case "membership_lapsed":
    case "membership_cancelled":
      access = processAccessEvent(access, event).state;
      break;
    default:
      throw new TypeError(`unknown money event type: ${JSON.stringify(event)}`);
  }

  return {
    state: {
      ledger,
      tenure,
      access,
      processedEventIds: [...state.processedEventIds, event.eventId],
    },
    duplicate: false,
  };
}

/** Fold a batch of events in order; duplicates inside the batch are no-ops. */
export function processMoneyEvents(state, config, events) {
  let current = state;
  for (const event of events) {
    current = processMoneyEvent(current, config, event).state;
  }
  return current;
}
