// Offer grid simulation — in-memory adapter over the pure resolver.
//
// Preview-only. No database, network, payment, email, or site imports;
// nothing in the live site imports this. Prices and the founding cap come
// from config.mjs only.
//
// The simulation owns the one piece of shared state the stateless
// resolver cannot: founding-spot allocation against the configured cap.
// Rules: at most `cap` spots ever allocate; one spot per person; a
// request whose founder eligibility is not caller-asserted true consumes
// nothing (eligibility criteria are open and never determined here);
// every request is idempotent by eventId — a replay, even a mutated one,
// is a no-op that returns the original outcome; a thrown call consumes
// nothing. Receipts and snapshots are copies, so callers cannot mutate
// held state.

import { requireValidOfferGridConfig } from "./config.mjs";
import { resolveOfferGrid } from "./resolver.mjs";

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requireId(label, value) {
  if (typeof value !== "string" || value.length === 0) {
    throw new TypeError(`${label} must be a non-empty string`);
  }
  return value;
}

export function createOfferSimulation(config) {
  requireValidOfferGridConfig(config);
  const cap = config.membership.founding.cap;

  const allocatedPersonIds = []; // in allocation order
  const allocatedSet = new Set();
  const outcomesByEventId = new Map();

  function snapshot() {
    return {
      previewOnly: true,
      foundingCap: cap,
      foundingSpotsTaken: allocatedPersonIds.length,
      foundingSpotsRemaining: cap - allocatedPersonIds.length,
      allocatedPersonIds: [...allocatedPersonIds],
    };
  }

  function requestFoundingSpot(event) {
    if (!isPlainObject(event)) {
      throw new TypeError("founding spot request must be an object");
    }
    for (const key of Object.keys(event)) {
      if (!["eventId", "personId", "founderEligible"].includes(key)) {
        throw new TypeError(`founding spot request has unknown key: ${key}`);
      }
    }
    const eventId = requireId("eventId", event.eventId);
    const personId = requireId("personId", event.personId);
    const founderEligible =
      event.founderEligible === undefined ? null : event.founderEligible;
    if (
      founderEligible !== null &&
      founderEligible !== true &&
      founderEligible !== false
    ) {
      throw new TypeError(
        "founderEligible must be true, false, or null (not determined)",
      );
    }

    const prior = outcomesByEventId.get(eventId);
    if (prior) {
      // Idempotent replay: original outcome, no state change, even if the
      // replayed payload was mutated.
      return { ...prior, replayed: true, snapshot: snapshot() };
    }

    let outcome;
    if (allocatedSet.has(personId)) {
      outcome = {
        eventId,
        personId,
        status: "already-allocated",
        allocated: true,
        gateReason: "one-founding-spot-per-person",
      };
    } else if (founderEligible === null) {
      outcome = {
        eventId,
        personId,
        status: "gated",
        allocated: false,
        gateReason: "founder-eligibility-open",
      };
    } else if (founderEligible === false) {
      outcome = {
        eventId,
        personId,
        status: "ineligible",
        allocated: false,
        gateReason: "founder-eligibility-asserted-false",
      };
    } else if (allocatedPersonIds.length >= cap) {
      outcome = {
        eventId,
        personId,
        status: "unavailable-cap-full",
        allocated: false,
        gateReason: "founding-cap-full",
      };
    } else {
      allocatedPersonIds.push(personId);
      allocatedSet.add(personId);
      outcome = {
        eventId,
        personId,
        status: "allocated",
        allocated: true,
        gateReason: null,
      };
    }
    outcomesByEventId.set(eventId, outcome);
    return { ...outcome, replayed: false, snapshot: snapshot() };
  }

  // Resolve the grid for one person using the simulation's own founding
  // count. A caller-supplied foundingSpotsTaken is rejected: the count
  // has exactly one source of truth here, so it cannot be understated to
  // slip past the cap.
  function resolveFor(facts, decisions) {
    if (facts !== undefined && !isPlainObject(facts)) {
      throw new TypeError("facts must be an object");
    }
    if (
      facts &&
      Object.prototype.hasOwnProperty.call(facts, "foundingSpotsTaken")
    ) {
      throw new TypeError(
        "facts.foundingSpotsTaken is owned by the simulation; do not supply it",
      );
    }
    return resolveOfferGrid(
      config,
      { ...(facts ?? {}), foundingSpotsTaken: allocatedPersonIds.length },
      decisions,
    );
  }

  return { requestFoundingSpot, resolveFor, snapshot };
}
