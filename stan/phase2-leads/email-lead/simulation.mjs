// Email/lead simulation — in-memory only, preview only.
//
// Wraps arbitration + registry in stateful, idempotent events so the
// collision rules can be exercised over time: enqueue mail, upsert
// person facts, run arbitration at a stated time, and record magnet
// opt-ins / buyers / engagement against the registry. Nothing here
// sends email, touches a database or network, or is imported by the
// live site. Simulated sends are labelled simulated and live:false.
//
// Idempotency: every mutating call carries an eventId. Replaying the
// same eventId (even with a mutated payload) is a no-op returning the
// original outcome, so a retried run can never double-send. A call
// that throws consumes nothing: validation happens before mutation.

import { arbitrate } from "./arbitration.mjs";
import { validateEmailLeadConfig } from "./config.mjs";
import { fourNumbers, listMagnets } from "./registry.mjs";
import {
  fingerprint,
  optionalCount,
  requireEpochMs,
  requireId,
  strictKeys,
} from "./validation.mjs";

export function createEmailLeadSimulation(config) {
  const configErrors = validateEmailLeadConfig(config);
  if (configErrors.length > 0) {
    throw new TypeError(`invalid config: ${configErrors.join("; ")}`);
  }

  const persons = new Map(); // personId -> caller-asserted facts
  const queue = new Map(); // itemId -> queued item (deferred items stay)
  const sentLog = []; // simulated sends, also the arbitration history
  const decisionLog = [];
  const processedEvents = new Map(); // eventId -> {fingerprint, outcome}
  const magnetLedger = new Map(); // magnetId -> counters
  for (const magnet of config.leadMagnets.magnets) {
    magnetLedger.set(magnet.id, {
      optIns: 0,
      leads: 0,
      buyers: 0,
      opens: 0,
      clicks: 0,
      optInsByVariation: {},
    });
  }

  function replay(eventId, payload) {
    const prior = processedEvents.get(eventId);
    if (!prior) return null;
    return {
      ...structuredClone(prior.outcome),
      replayed: true,
      mutatedReplay: prior.fingerprint !== fingerprint(payload),
    };
  }

  function commit(eventId, payload, outcome) {
    processedEvents.set(eventId, {
      fingerprint: fingerprint(payload),
      outcome: structuredClone(outcome),
    });
    return structuredClone(outcome);
  }

  return {
    upsertPerson(event) {
      strictKeys(event, ["eventId", "person"], "event");
      const eventId = requireId(event.eventId, "event.eventId");
      const replayed = replay(eventId, event);
      if (replayed) return replayed;
      // Validate through arbitration's person shape by dry-running an
      // empty arbitration; a throw here consumes nothing.
      arbitrate(config, {
        now: 0,
        queue: [],
        persons: [event.person],
        history: [],
        allowlistPersonIds: null,
      });
      persons.set(event.person.personId, structuredClone(event.person));
      return commit(eventId, event, {
        ok: true,
        personId: event.person.personId,
        previewOnly: true,
        live: false,
      });
    },

    enqueue(event) {
      strictKeys(event, ["eventId", "item"], "event");
      const eventId = requireId(event.eventId, "event.eventId");
      const replayed = replay(eventId, event);
      if (replayed) return replayed;
      const person = persons.get(event.item?.personId);
      if (!person) {
        throw new TypeError(
          `enqueue: unknown personId "${event.item?.personId}" (upsert the person first)`,
        );
      }
      // Dry-run validates the item shape; nothing is consumed on throw.
      arbitrate(config, {
        now: 0,
        queue: [event.item],
        persons: [person],
        history: [],
        allowlistPersonIds: null,
      });
      if (queue.has(event.item.id)) {
        return commit(eventId, event, {
          ok: false,
          reasonCode: "duplicate-queue-item-id",
          itemId: event.item.id,
          previewOnly: true,
          live: false,
        });
      }
      queue.set(event.item.id, structuredClone(event.item));
      return commit(eventId, event, {
        ok: true,
        itemId: event.item.id,
        queueSize: queue.size,
        previewOnly: true,
        live: false,
      });
    },

    runArbitration(event) {
      strictKeys(event, ["eventId", "now", "allowlistPersonIds"], "event");
      const eventId = requireId(event.eventId, "event.eventId");
      const replayed = replay(eventId, event);
      if (replayed) return replayed;
      const now = requireEpochMs(event.now, "event.now");
      const result = arbitrate(config, {
        now,
        queue: [...queue.values()],
        persons: [...persons.values()],
        history: sentLog.map((s) => ({
          personId: s.personId,
          kind: s.kind,
          dedupeKey: s.dedupeKey,
          subjectId: s.subjectId,
          sentAt: s.sentAt,
        })),
        allowlistPersonIds: event.allowlistPersonIds ?? null,
      });
      // Apply outcomes: sends enter the simulated log, terminal skips
      // leave the queue, deferrals stay queued for a later run.
      for (const decision of result.decisions) {
        decisionLog.push({ ...decision, runEventId: eventId, decidedAt: now });
        if (decision.action === "send") {
          const item = queue.get(decision.itemId);
          sentLog.push({
            itemId: decision.itemId,
            personId: decision.personId,
            kind: decision.kind,
            campaignId: decision.campaignId,
            dedupeKey: decision.dedupeKey,
            subjectId: item?.subjectId ?? null,
            sentAt: now,
            simulated: true,
            live: false,
          });
          queue.delete(decision.itemId);
          // Sunset end-state: after the final winback step the person
          // is suppressed (a state, never a delete). A click cancelling
          // suppression is owed wiring and is not invented here.
          if (
            decision.kind === "winback" &&
            item?.isFinalWinbackStep === true &&
            config.sunset.suppressAfterFinalWinbackStep
          ) {
            const person = persons.get(decision.personId);
            if (person) {
              persons.set(decision.personId, {
                ...person,
                suppressed: true,
                suppressionReason: "winback-exhausted",
              });
            }
          }
        } else if (decision.terminal) {
          queue.delete(decision.itemId);
        }
      }
      return commit(eventId, event, {
        ...result,
        queueSizeAfter: queue.size,
        simulatedSendCount: sentLog.length,
      });
    },

    // Registry ledger events. Counts are simulation facts; metrics the
    // ledger cannot know (subscriber state, piece tracking) stay blank
    // in fourNumbersFor instead of becoming fake zeros.
    recordMagnetEvent(event) {
      strictKeys(
        event,
        ["eventId", "magnetId", "type", "variationId", "count"],
        "event",
      );
      const eventId = requireId(event.eventId, "event.eventId");
      const replayed = replay(eventId, event);
      if (replayed) return replayed;
      const magnetId = requireId(event.magnetId, "event.magnetId");
      const ledger = magnetLedger.get(magnetId);
      if (!ledger) throw new TypeError(`unknown magnetId "${magnetId}"`);
      const count = optionalCount(event.count ?? 1, "event.count");
      if (count === null || count < 1) {
        throw new TypeError("event.count must be a positive integer");
      }
      const type = requireId(event.type, "event.type");
      if (!["opt-in", "buyer", "open", "click"].includes(type)) {
        throw new TypeError(`unknown magnet event type "${type}"`);
      }
      if (type === "buyer" && ledger.buyers + count > ledger.leads) {
        throw new TypeError("buyer events cannot exceed recorded leads");
      }
      // Validate the variation before any mutation: a thrown call
      // consumes nothing.
      let variationId = null;
      if (event.variationId !== undefined && event.variationId !== null) {
        variationId = requireId(event.variationId, "event.variationId");
        const magnet = config.leadMagnets.magnets.find((m) => m.id === magnetId);
        const known = Object.values(magnet.variations)
          .flat()
          .some((v) => v.id === variationId);
        if (!known) {
          throw new TypeError(
            `variationId "${variationId}" is not registered for magnet "${magnetId}"`,
          );
        }
      }
      if (type === "opt-in") {
        ledger.optIns += count;
        ledger.leads += count;
        if (variationId !== null) {
          ledger.optInsByVariation[variationId] =
            (ledger.optInsByVariation[variationId] ?? 0) + count;
        }
      } else if (type === "buyer") {
        ledger.buyers += count;
      } else if (type === "open") {
        ledger.opens += count;
      } else {
        ledger.clicks += count;
      }
      return commit(eventId, event, {
        ok: true,
        magnetId,
        type,
        ledger: structuredClone(ledger),
        previewOnly: true,
        live: false,
      });
    },

    fourNumbersFor(magnetId) {
      const ledger = magnetLedger.get(magnetId);
      if (!ledger) throw new TypeError(`unknown magnetId "${magnetId}"`);
      return fourNumbers(config, magnetId, {
        optIns: ledger.optIns,
        leads: ledger.leads,
        buyers: ledger.buyers,
        emailEngagement: { opens: ledger.opens, clicks: ledger.clicks },
        // Subscriber state is not tracked by this ledger: blank, not 0.
        subscriberState: null,
      });
    },

    snapshot() {
      return {
        previewOnly: true,
        live: false,
        claimMade: false,
        persons: [...persons.values()].map((p) => structuredClone(p)),
        queuedItemIds: [...queue.keys()],
        sentLog: structuredClone(sentLog),
        decisionLog: structuredClone(decisionLog),
        magnets: listMagnets(config).magnets.map((m) => ({
          id: m.id,
          status: m.status,
          ledger: structuredClone(magnetLedger.get(m.id)),
        })),
      };
    },
  };
}
