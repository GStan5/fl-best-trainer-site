// Stan checkout / webhook / access simulation — pure logic.
//
// Preview-only. No database, network, payment-provider, email, or site
// imports; nothing in the live site imports this, and no real provider,
// payment, or send happens here. One instance serves exactly one
// profileId (config-bound): checkout requests and provider events for any
// other profile are rejected before any lookup, so a payment can never
// grant access across profiles.
//
// Checkout sessions are created from resolver inputs: the price arrives
// via the resolver input or via config (priceMode), never from a literal
// in this module. A gated resolver result (open decision, amount null)
// creates a gated session that cannot be paid; a gated config item cannot
// be opened by a resolver input claiming a price.
//
// Provider events arrive as a signed raw body plus signature. Signature
// verification is an injected seam: the caller supplies verifySignature,
// and an event is processed only when that verifier returns exactly true
// for the raw body. This module never fakes a verified signature, never
// stores the raw body or signature, and a rejected/unverified event does
// not consume its event id, so a correctly signed redelivery can land.
//
// Idempotency: processed event ids are global across event types; a
// replay (even with a mutated payload, if validly signed) returns the
// original outcome and changes no domain state. Out-of-order events are
// handled by per-entity ordering watermarks plus terminal state guards
// (paid sessions and canceled subscriptions cannot be resurrected by
// late events), and events referencing entities not seen yet are
// deferred without consuming their id, so provider redelivery after the
// missing entity lands can still process them. A subscription cancel for
// an unknown subscription is tombstoned, so a late "created" cannot
// resurrect it.
//
// Access: ownership and membership are distinct. Owned items survive
// membership lapse/cancel/dunning/dispute/refund-flag. Membership access
// exists only while the subscription is active (during dunning it
// resolves per config, gated/null while that policy is open). Paid access
// is never granted before a matching payment succeeds: a subscription
// asserted active by the provider without a succeeded payment stays
// incomplete. Refunds issue credit only — there is no cash path — and
// credit is reserved at checkout creation, consumed only on payment
// success, and released on expiry/cancel, so abandoned checkouts never
// eat credit and two open sessions cannot spend the same credit twice.
//
// Every attempt — processed, duplicate, rejected, deferred, stale, or
// anomalous — appends an audit entry (ids, amounts, outcome, reason; no
// raw body, no signature, no personal data). Snapshots are frozen clones:
// mutating a returned object cannot reach internal state.

import { requireValidCheckoutWebhookConfig } from "./config.mjs";

const CHECKOUT_KEYS = new Set(["checkoutRequestId", "profileId", "itemId", "resolver"]);
const RESOLVER_KEYS = new Set([
  "status",
  "eligible",
  "amountMinor",
  "currency",
  "gateReason",
  "routeId",
]);
const SEED_KEYS = new Set(["initialCreditBalanceMinor", "ownedItemIds", "membership"]);
const SEED_MEMBERSHIP_KEYS = new Set(["itemId", "subscriptionId", "status", "priceMinor", "currency"]);
const ENVELOPE_KEYS = new Set(["rawBody", "signature"]);
const EVENT_KEYS = new Set(["eventId", "type", "profileId", "occurredAt", "data"]);
const EVENT_DATA_KEYS = {
  payment_succeeded: new Set(["sessionId", "subscriptionId", "invoiceId", "paymentId", "amountMinor", "currency"]),
  payment_failed: new Set(["sessionId", "subscriptionId", "invoiceId", "paymentId", "amountMinor", "currency", "failureCode"]),
  refund_issued: new Set(["paymentId", "refundId", "amountMinor", "currency"]),
  subscription_created: new Set(["subscriptionId", "sessionId", "status"]),
  subscription_updated: new Set(["subscriptionId", "status", "cancelAtPeriodEnd", "tierItemId"]),
  subscription_canceled: new Set(["subscriptionId", "reason"]),
  dispute_opened: new Set(["paymentId", "disputeId", "amountMinor", "currency"]),
};
const SUBSCRIPTION_STATUSES = new Set(["incomplete", "active", "past_due"]);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function rejectUnknown(label, obj, allowed) {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      // Unknown keys are rejected, never ignored: no price, eligibility,
      // payout-method, or verified-flag override can be smuggled in.
      throw new TypeError(`${label} has unknown key: ${key}`);
    }
  }
}

function isId(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 200;
}

function requireId(value, field) {
  if (!isId(value)) throw new TypeError(`${field} must be a non-empty string`);
  return value;
}

function optionalId(value, field) {
  if (value === undefined || value === null) return null;
  return requireId(value, field);
}

function requireAmount(value, field, { allowZero = false } = {}) {
  if (!Number.isSafeInteger(value) || value < 0 || (!allowZero && value === 0)) {
    throw new TypeError(
      `${field} must be a ${allowZero ? "non-negative" : "positive"} safe integer (minor units)`,
    );
  }
  return value;
}

function frozenClone(value) {
  const clone = structuredClone(value);
  const freeze = (node) => {
    if (node !== null && typeof node === "object") {
      for (const child of Object.values(node)) freeze(child);
      Object.freeze(node);
    }
    return node;
  };
  return freeze(clone);
}

export function createCheckoutWebhookSimulation(config, seed = {}) {
  requireValidCheckoutWebhookConfig(config);
  if (!isPlainObject(seed)) throw new TypeError("seed must be an object");
  rejectUnknown("seed", seed, SEED_KEYS);

  const profileId = config.profileId;
  const items = new Map(Object.entries(structuredClone(config.items)));

  const sessions = new Map();
  const checkoutRequests = new Map();
  const payments = new Map();
  const subscriptions = new Map();
  const canceledSubscriptionTombstones = new Set();
  const processedEvents = new Map();
  const audit = [];
  const flags = [];
  const ownedItemIds = new Set();
  const refundedItemIds = new Set();
  let membership = { itemId: null, subscriptionId: null, sessionId: null, status: "none" };
  let creditBalanceMinor = 0;
  let creditReservedMinor = 0;
  const creditEntries = [];
  let auditSeq = 0;
  let sessionSeq = 0;

  function appendAudit(entry) {
    auditSeq += 1;
    audit.push({
      seq: auditSeq,
      profileId,
      eventId: null,
      sessionId: null,
      subscriptionId: null,
      paymentId: null,
      amountMinor: null,
      currency: null,
      reason: null,
      signatureVerified: null,
      ...entry,
    });
  }

  function addFlag(code, detail) {
    flags.push({ code, ...detail });
  }

  // --- seed (caller-asserted existing state; an adapter would load it) ---
  if (seed.initialCreditBalanceMinor !== undefined) {
    creditBalanceMinor = requireAmount(seed.initialCreditBalanceMinor, "seed.initialCreditBalanceMinor", {
      allowZero: true,
    });
    if (creditBalanceMinor > 0) {
      creditEntries.push({
        creditId: "seed-credit",
        sourceEventId: null,
        kind: "seed",
        amountMinor: creditBalanceMinor,
        expiresAt: null,
      });
    }
  }
  if (seed.ownedItemIds !== undefined) {
    if (!Array.isArray(seed.ownedItemIds)) throw new TypeError("seed.ownedItemIds must be an array");
    for (const itemId of seed.ownedItemIds) {
      requireId(itemId, "seed.ownedItemIds[]");
      const item = items.get(itemId);
      if (!item || item.grants !== "ownership") {
        throw new TypeError(`seed.ownedItemIds contains unknown ownership item: ${itemId}`);
      }
      if (
        item.exclusiveGroup !== null &&
        [...ownedItemIds].some((owned) => items.get(owned).exclusiveGroup === item.exclusiveGroup)
      ) {
        throw new TypeError(`seed.ownedItemIds contains two variants of exclusive group: ${item.exclusiveGroup}`);
      }
      ownedItemIds.add(itemId);
    }
  }
  if (seed.membership !== undefined && seed.membership !== null) {
    if (!isPlainObject(seed.membership)) throw new TypeError("seed.membership must be an object or null");
    rejectUnknown("seed.membership", seed.membership, SEED_MEMBERSHIP_KEYS);
    const item = items.get(seed.membership.itemId);
    if (!item || item.grants !== "membership") {
      throw new TypeError("seed.membership.itemId must be a known membership item");
    }
    if (!["active", "past_due", "incomplete"].includes(seed.membership.status)) {
      throw new TypeError('seed.membership.status must be "active", "past_due", or "incomplete"');
    }
    const subscriptionId = requireId(seed.membership.subscriptionId, "seed.membership.subscriptionId");
    const priceMinor = requireAmount(seed.membership.priceMinor, "seed.membership.priceMinor");
    const currency = requireId(seed.membership.currency, "seed.membership.currency");
    subscriptions.set(subscriptionId, {
      subscriptionId,
      itemId: seed.membership.itemId,
      sessionId: null,
      status: seed.membership.status,
      cancelAtPeriodEnd: false,
      dunningAttempts: 0,
      nextRetryAt: null,
      priceMinor,
      currency,
      lastEventAt: null,
      lastPaymentSucceededAt: null,
      lastPaymentFailedAt: null,
    });
    membership = {
      itemId: seed.membership.itemId,
      subscriptionId,
      sessionId: null,
      status: seed.membership.status,
    };
  }

  function sessionSnapshot(session) {
    return frozenClone(session);
  }

  function availableCreditMinor() {
    return creditBalanceMinor - creditReservedMinor;
  }

  function releaseReservation(session) {
    if (session.creditReservedMinor > 0) {
      creditReservedMinor -= session.creditReservedMinor;
      session.creditReservedMinor = 0;
    }
  }

  function syncMembershipFromSubscription(sub) {
    if (membership.subscriptionId === sub.subscriptionId) {
      membership = { ...membership, itemId: sub.itemId, status: sub.status };
    }
  }

  // --- checkout session creation from resolver inputs ---
  function createCheckoutSession(input) {
    if (!isPlainObject(input)) throw new TypeError("checkout input must be an object");
    rejectUnknown("checkout input", input, CHECKOUT_KEYS);
    const checkoutRequestId = requireId(input.checkoutRequestId, "checkoutRequestId");
    const itemId = requireId(input.itemId, "itemId");

    // Profile isolation first, before any lookup or replay: a request for
    // another profile learns nothing about this profile's sessions.
    if (input.profileId !== profileId) {
      appendAudit({ kind: "checkout", outcome: "rejected-profile-mismatch", reason: "profile-mismatch" });
      throw new TypeError("checkout profileId does not match this simulation profile");
    }
    if (!isPlainObject(input.resolver)) throw new TypeError("resolver must be an object");
    rejectUnknown("resolver", input.resolver, RESOLVER_KEYS);
    const resolver = input.resolver;
    if (!["eligible", "gated", "ineligible"].includes(resolver.status)) {
      throw new TypeError('resolver.status must be "eligible", "gated", or "ineligible"');
    }
    if (resolver.eligible !== true && resolver.eligible !== false && resolver.eligible !== null) {
      throw new TypeError("resolver.eligible must be true, false, or null");
    }
    const routeId = optionalId(resolver.routeId, "resolver.routeId");
    const resolverCurrency = optionalId(resolver.currency, "resolver.currency");
    const resolverGateReason = optionalId(resolver.gateReason, "resolver.gateReason");
    if (resolver.status === "eligible") {
      if (resolver.eligible !== true) throw new TypeError("eligible resolver status requires eligible: true");
      requireAmount(resolver.amountMinor, "resolver.amountMinor");
    } else {
      // Gated/ineligible resolver results carry no price. A price riding
      // along with a gated result is a leak, never a session amount.
      if (resolver.amountMinor !== null && resolver.amountMinor !== undefined) {
        throw new TypeError("gated/ineligible resolver result must carry amountMinor: null");
      }
      if (resolver.status === "gated" && resolver.eligible !== null) {
        throw new TypeError("gated resolver status requires eligible: null");
      }
      if (resolver.status === "ineligible" && resolver.eligible !== false) {
        throw new TypeError("ineligible resolver status requires eligible: false");
      }
    }

    // Idempotency: a replayed request id returns the original outcome,
    // whatever payload the replay carries. A thrown validation above
    // consumes nothing, so a corrected retry can still land.
    const prior = checkoutRequests.get(checkoutRequestId);
    if (prior) {
      appendAudit({
        kind: "checkout",
        outcome: "duplicate-request",
        sessionId: prior.sessionId,
        reason: "checkout-request-replay",
      });
      const outcome = structuredClone(prior.outcome);
      if (prior.sessionId && sessions.has(prior.sessionId)) {
        // Original outcome, current session state: a replay after payment
        // must not present a stale "open" session as payable.
        outcome.session = structuredClone(sessions.get(prior.sessionId));
      }
      return frozenClone({ ...outcome, duplicateRequest: true });
    }

    const item = items.get(itemId);
    if (!item) throw new TypeError(`unknown itemId: ${itemId}`);

    const storeOutcome = (outcome, session = null) => {
      checkoutRequests.set(checkoutRequestId, {
        sessionId: session ? session.sessionId : null,
        outcome: structuredClone(outcome),
      });
      return frozenClone({ ...outcome, duplicateRequest: false });
    };

    const gatedSession = (gateReason) => {
      sessionSeq += 1;
      const session = {
        sessionId: `sess_${sessionSeq}`,
        checkoutRequestId,
        profileId,
        itemId,
        kind: item.kind,
        grants: item.grants,
        routeId,
        status: "gated",
        priceMinor: null,
        creditReservedMinor: 0,
        amountDueMinor: null,
        currency: null,
        gateReason,
        paymentAttempts: 0,
        previewOnly: true,
        live: false,
        claimMade: false,
      };
      sessions.set(session.sessionId, session);
      appendAudit({ kind: "checkout", outcome: "gated", sessionId: session.sessionId, reason: gateReason });
      return storeOutcome(
        { status: "gated", session: sessionSnapshot(session), gateReason },
        session,
      );
    };

    // Never sell what is already owned / already a member, and never
    // invent switch pricing while proration / package composition is open.
    if (
      item.grants === "ownership" &&
      [...ownedItemIds].some(
        (owned) =>
          owned === itemId ||
          (item.exclusiveGroup !== null && items.get(owned).exclusiveGroup === item.exclusiveGroup),
      )
    ) {
      appendAudit({ kind: "checkout", outcome: "already-owned", reason: "already-owned" });
      return storeOutcome({ status: "already-owned", session: null, gateReason: "already-owned" });
    }
    if (
      item.grants === "membership" &&
      ["active", "past_due", "incomplete", "dunning_exhausted"].includes(membership.status)
    ) {
      const reason =
        membership.status === "dunning_exhausted"
          ? "dunning-exhausted-resolve-first"
          : membership.itemId === itemId
            ? "already-member"
            : "member-switch-proration-open";
      appendAudit({ kind: "checkout", outcome: "gated", reason });
      return storeOutcome({ status: "gated", session: null, gateReason: reason });
    }
    // Eligibility questions the resolver owns (flagship-owner package
    // composition, founding cap, eager window) arrive as gated resolver
    // results and gate the session below; this layer re-checks only the
    // state it owns: ownership, membership, and open sessions.
    const openSession = [...sessions.values()].find(
      (s) =>
        (s.status === "open" || s.status === "payment_failed_retryable") &&
        (s.itemId === itemId ||
          (item.exclusiveGroup !== null &&
            items.get(s.itemId).exclusiveGroup === item.exclusiveGroup)),
    );
    if (openSession) {
      appendAudit({
        kind: "checkout",
        outcome: "gated",
        sessionId: openSession.sessionId,
        reason: "open-checkout-exists",
      });
      return storeOutcome({
        status: "gated",
        session: sessionSnapshot(openSession),
        gateReason: "open-checkout-exists",
      });
    }

    if (item.priceMode === "gated") return gatedSession(item.gateReason);
    if (resolver.status === "gated") return gatedSession(resolverGateReason ?? "resolver-gated");
    if (resolver.status === "ineligible") {
      appendAudit({ kind: "checkout", outcome: "ineligible", reason: resolverGateReason });
      return storeOutcome({ status: "ineligible", session: null, gateReason: resolverGateReason });
    }

    let priceMinor;
    if (item.priceMode === "config") {
      if (resolver.amountMinor !== item.priceMinor) {
        appendAudit({ kind: "checkout", outcome: "rejected-price-mismatch", reason: "resolver-amount-differs-from-config-price" });
        throw new TypeError("resolver amount does not match the configured item price");
      }
      priceMinor = item.priceMinor;
    } else {
      priceMinor = resolver.amountMinor;
    }

    const currency = config.currency ?? resolverCurrency;
    if (config.currency !== null && resolverCurrency !== null && resolverCurrency !== config.currency) {
      appendAudit({ kind: "checkout", outcome: "rejected-currency-mismatch", reason: "resolver-currency-differs-from-config" });
      throw new TypeError("resolver currency does not match the configured currency");
    }
    if (currency === null) return gatedSession("currency-not-configured");

    const creditPolicy = config.creditAutoApply[item.kind];
    if (creditPolicy === null && availableCreditMinor() > 0) {
      // Applying or skipping the customer's credit would silently decide
      // an open policy; gate instead.
      return gatedSession("credit-auto-apply-policy-open");
    }
    const creditReserved = creditPolicy === true ? Math.min(availableCreditMinor(), priceMinor) : 0;

    sessionSeq += 1;
    const session = {
      sessionId: `sess_${sessionSeq}`,
      checkoutRequestId,
      profileId,
      itemId,
      kind: item.kind,
      grants: item.grants,
      routeId,
      status: "open",
      priceMinor,
      creditReservedMinor: creditReserved,
      amountDueMinor: priceMinor - creditReserved,
      currency,
      gateReason: null,
      paymentAttempts: 0,
      previewOnly: true,
      live: false,
      claimMade: false,
    };
    sessions.set(session.sessionId, session);
    creditReservedMinor += creditReserved;
    appendAudit({
      kind: "checkout",
      outcome: "session-open",
      sessionId: session.sessionId,
      amountMinor: session.amountDueMinor,
      currency,
    });
    return storeOutcome({ status: "open", session: sessionSnapshot(session), gateReason: null }, session);
  }

  function expireCheckoutSession(input) {
    if (!isPlainObject(input)) throw new TypeError("expire input must be an object");
    rejectUnknown("expire input", input, new Set(["eventId", "profileId", "sessionId"]));
    const eventId = requireId(input.eventId, "eventId");
    const sessionId = requireId(input.sessionId, "sessionId");
    if (input.profileId !== profileId) {
      appendAudit({ kind: "checkout-expire", outcome: "rejected-profile-mismatch", eventId, reason: "profile-mismatch" });
      throw new TypeError("expire profileId does not match this simulation profile");
    }
    if (processedEvents.has(eventId)) {
      appendAudit({ kind: "checkout-expire", outcome: "duplicate", eventId, sessionId });
      return frozenClone({ status: "duplicate", eventId, duplicate: true });
    }
    const session = sessions.get(sessionId);
    if (!session) throw new TypeError(`unknown sessionId: ${sessionId}`);
    processedEvents.set(eventId, { status: "processed", type: "checkout_expired" });
    if (session.status === "open" || session.status === "payment_failed_retryable") {
      releaseReservation(session);
      session.status = "expired";
      if (membership.sessionId === sessionId && membership.status === "incomplete") {
        // An unpaid, expired checkout must not block a fresh membership
        // checkout forever.
        membership = { itemId: null, subscriptionId: null, sessionId: null, status: "none" };
      }
      appendAudit({ kind: "checkout-expire", outcome: "expired", eventId, sessionId });
      return frozenClone({ status: "expired", eventId, duplicate: false, session: sessionSnapshot(session) });
    }
    appendAudit({ kind: "checkout-expire", outcome: "no-op-terminal", eventId, sessionId, reason: session.status });
    return frozenClone({ status: "no-op-terminal", eventId, duplicate: false, session: sessionSnapshot(session) });
  }

  // --- provider event intake ---
  function intakeOutcome(status, event, extra = {}) {
    return frozenClone({
      status,
      eventId: event ? event.eventId : null,
      type: event ? event.type : null,
      signatureVerified: extra.signatureVerified ?? null,
      duplicate: status === "duplicate",
      reason: extra.reason ?? null,
      detail: extra.detail ?? null,
      previewOnly: true,
      live: false,
      claimMade: false,
    });
  }

  function consume(event, status) {
    processedEvents.set(event.eventId, { status, type: event.type });
  }

  function anomaly(event, reason, auditFields = {}, detail = null) {
    consume(event, "anomaly");
    addFlag(reason, { eventId: event.eventId, ...auditFields });
    appendAudit({
      kind: "provider-event",
      outcome: "anomaly",
      eventId: event.eventId,
      reason,
      signatureVerified: true,
      ...auditFields,
    });
    return intakeOutcome("anomaly", event, { signatureVerified: true, reason, detail });
  }

  function deferred(event, reason, auditFields = {}) {
    // Not consumed: provider redelivery after the missing entity lands
    // must still be able to process this event.
    appendAudit({
      kind: "provider-event",
      outcome: "deferred-unknown-entity",
      eventId: event.eventId,
      reason,
      signatureVerified: true,
      ...auditFields,
    });
    return intakeOutcome("deferred-unknown-entity", event, { signatureVerified: true, reason });
  }

  function stale(event, reason, auditFields = {}) {
    consume(event, "stale-ignored");
    appendAudit({
      kind: "provider-event",
      outcome: "stale-ignored",
      eventId: event.eventId,
      reason,
      signatureVerified: true,
      ...auditFields,
    });
    return intakeOutcome("stale-ignored", event, { signatureVerified: true, reason });
  }

  function processed(event, outcome, auditFields = {}, detail = null) {
    consume(event, "processed");
    appendAudit({
      kind: "provider-event",
      outcome,
      eventId: event.eventId,
      signatureVerified: true,
      ...auditFields,
    });
    return intakeOutcome("processed", event, { signatureVerified: true, detail });
  }

  function grantMembershipFromSession(session, subscriptionId, occurredAt) {
    // Bind to the subscription named by the payment, else the one already
    // linked to this session by a created event, else none — never to a
    // previous (possibly canceled) subscription left in membership state.
    const linked =
      subscriptionId ??
      [...subscriptions.values()].find((s) => s.sessionId === session.sessionId)?.subscriptionId ??
      null;
    subscriptionId = linked;
    membership = {
      itemId: session.itemId,
      subscriptionId: linked,
      sessionId: session.sessionId,
      status: "active",
    };
    if (subscriptionId) {
      const existing = subscriptions.get(subscriptionId);
      if (existing) {
        existing.status = "active";
        existing.sessionId = session.sessionId;
        existing.lastPaymentSucceededAt = occurredAt;
        existing.dunningAttempts = 0;
        existing.nextRetryAt = null;
      } else {
        subscriptions.set(subscriptionId, {
          subscriptionId,
          itemId: session.itemId,
          sessionId: session.sessionId,
          status: "active",
          cancelAtPeriodEnd: false,
          dunningAttempts: 0,
          nextRetryAt: null,
          priceMinor: session.priceMinor,
          currency: session.currency,
          lastEventAt: occurredAt,
          lastPaymentSucceededAt: occurredAt,
          lastPaymentFailedAt: null,
        });
      }
    }
  }

  function handlePaymentSucceeded(event) {
    const data = event.data;
    const sessionId = optionalId(data.sessionId, "data.sessionId");
    const subscriptionId = optionalId(data.subscriptionId, "data.subscriptionId");
    const invoiceId = optionalId(data.invoiceId, "data.invoiceId");
    const paymentId = requireId(data.paymentId, "data.paymentId");
    const amountMinor = requireAmount(data.amountMinor, "data.amountMinor", { allowZero: true });
    const currency = requireId(data.currency, "data.currency");
    const fields = { sessionId, subscriptionId, paymentId, amountMinor, currency };

    const priorPayment = payments.get(paymentId);
    if (priorPayment && priorPayment.status === "succeeded") {
      return anomaly(event, "duplicate-payment", fields);
    }
    if (
      invoiceId !== null &&
      [...payments.values()].some((p) => p.invoiceId === invoiceId && p.status === "succeeded")
    ) {
      // One invoice, one successful payment: a second success for the
      // same invoice must not re-apply credit or re-grant access.
      return anomaly(event, "duplicate-invoice-payment", fields);
    }

    if (sessionId !== null) {
      const session = sessions.get(sessionId);
      if (!session) return deferred(event, "unknown-session", fields);
      if (session.status === "paid") return anomaly(event, "session-already-paid", fields);
      if (session.status === "gated") return anomaly(event, "payment-for-gated-session", fields);
      if (session.status === "expired") return anomaly(event, "payment-for-expired-session", fields);
      if (session.status === "paid_no_access_flagged") {
        return anomaly(event, "session-already-paid", fields);
      }
      if (amountMinor !== session.amountDueMinor || currency !== session.currency) {
        // Wrong amount/currency is not a purchase: no access, no credit
        // consumption, session stays open for a correct payment.
        return anomaly(event, "payment-amount-mismatch", fields);
      }
      const linkedSub = [...subscriptions.values()].find((sub) => sub.sessionId === sessionId);
      if (
        subscriptionId !== null &&
        linkedSub &&
        linkedSub.subscriptionId !== subscriptionId
      ) {
        return anomaly(event, "payment-subscription-mismatch", fields);
      }
      if (
        subscriptionId !== null &&
        session.grants === "membership" &&
        canceledSubscriptionTombstones.has(subscriptionId)
      ) {
        releaseReservation(session);
        session.status = "paid_no_access_flagged";
        payments.set(paymentId, {
          paymentId, sessionId, subscriptionId, invoiceId, amountMinor, currency,
          status: "succeeded", refundedMinor: 0, disputed: false, disputeIds: [],
          itemId: session.itemId, occurredAt: event.occurredAt,
        });
        return anomaly(event, "payment-for-canceled-subscription", fields);
      }
      // Consume the reserved credit exactly once, on success only.
      creditBalanceMinor -= session.creditReservedMinor;
      creditReservedMinor -= session.creditReservedMinor;
      const creditAppliedMinor = session.creditReservedMinor;
      session.creditReservedMinor = 0;
      session.status = "paid";
      payments.set(paymentId, {
        paymentId, sessionId, subscriptionId, invoiceId, amountMinor, currency,
        status: "succeeded", refundedMinor: 0, disputed: false, disputeIds: [],
        itemId: session.itemId, occurredAt: event.occurredAt,
      });
      let accessGranted = null;
      if (session.grants === "ownership") {
        ownedItemIds.add(session.itemId);
        accessGranted = "ownership";
      } else {
        grantMembershipFromSession(session, subscriptionId, event.occurredAt);
        accessGranted = "membership";
      }
      return processed(event, "payment-succeeded", fields, { accessGranted, creditAppliedMinor });
    }

    if (subscriptionId === null) {
      throw new TypeError("payment_succeeded requires sessionId or subscriptionId");
    }
    if (canceledSubscriptionTombstones.has(subscriptionId)) {
      return anomaly(event, "payment-for-canceled-subscription", fields);
    }
    const sub = subscriptions.get(subscriptionId);
    if (!sub) return deferred(event, "unknown-subscription", fields);
    if (sub.status === "canceled") return anomaly(event, "payment-for-canceled-subscription", fields);
    if (sub.sessionId !== null && sub.lastPaymentSucceededAt === null) {
      // First payment must land through its checkout session (amount and
      // credit reservation live there); a subscription-only payment for a
      // never-paid subscription cannot activate it around the session.
      return anomaly(event, "payment-without-checkout-session", fields);
    }
    if (currency !== sub.currency) return anomaly(event, "payment-amount-mismatch", fields);
    if (sub.lastPaymentSucceededAt !== null && event.occurredAt < sub.lastPaymentSucceededAt) {
      return stale(event, "payment-older-than-last-success", fields);
    }
    // Renewal credit auto-apply seam: credit is applied only when the
    // provider amount is exactly the credit-discounted due. If the
    // provider charged full price, the credit stays for the next cycle —
    // never double-counted, never lost.
    const creditPolicy = config.creditAutoApply.subscription;
    const creditToApply =
      creditPolicy === true ? Math.min(availableCreditMinor(), sub.priceMinor) : 0;
    let creditAppliedMinor = 0;
    if (amountMinor === sub.priceMinor - creditToApply) {
      creditAppliedMinor = creditToApply;
    } else if (amountMinor === sub.priceMinor && creditToApply > 0) {
      creditAppliedMinor = 0;
    } else if (creditPolicy === null && amountMinor === sub.priceMinor) {
      creditAppliedMinor = 0;
    } else {
      return anomaly(event, "payment-amount-mismatch", fields);
    }
    creditBalanceMinor -= creditAppliedMinor;
    payments.set(paymentId, {
      paymentId, sessionId: null, subscriptionId, invoiceId, amountMinor, currency,
      status: "succeeded", refundedMinor: 0, disputed: false, disputeIds: [],
      itemId: sub.itemId, occurredAt: event.occurredAt,
    });
    sub.status = "active";
    sub.dunningAttempts = 0;
    sub.nextRetryAt = null;
    sub.lastPaymentSucceededAt = event.occurredAt;
    sub.lastEventAt = Math.max(sub.lastEventAt ?? event.occurredAt, event.occurredAt);
    syncMembershipFromSubscription(sub);
    if (membership.subscriptionId === subscriptionId) membership = { ...membership, status: "active" };
    return processed(event, "payment-succeeded", fields, {
      accessGranted: "membership",
      creditAppliedMinor,
      creditPolicyOpen: creditPolicy === null,
    });
  }

  function handlePaymentFailed(event) {
    const data = event.data;
    const sessionId = optionalId(data.sessionId, "data.sessionId");
    const subscriptionId = optionalId(data.subscriptionId, "data.subscriptionId");
    const invoiceId = optionalId(data.invoiceId, "data.invoiceId");
    const paymentId = requireId(data.paymentId, "data.paymentId");
    const amountMinor = requireAmount(data.amountMinor, "data.amountMinor", { allowZero: true });
    const currency = requireId(data.currency, "data.currency");
    optionalId(data.failureCode, "data.failureCode");
    const fields = { sessionId, subscriptionId, paymentId, amountMinor, currency };

    const priorPayment = payments.get(paymentId);
    if (priorPayment && priorPayment.status === "succeeded") {
      // A late failure can never revoke a succeeded payment.
      return stale(event, "failure-after-success", fields);
    }
    if (priorPayment && priorPayment.status === "failed") {
      return anomaly(event, "duplicate-payment-failure", fields);
    }

    if (sessionId !== null) {
      const session = sessions.get(sessionId);
      if (!session) return deferred(event, "unknown-session", fields);
      if (session.status === "paid" || session.status === "paid_no_access_flagged") {
        return stale(event, "failure-after-success", fields);
      }
      if (["gated", "expired", "canceled_by_subscription"].includes(session.status)) {
        return anomaly(event, `payment-failed-for-${session.status}-session`, fields);
      }
      if (amountMinor !== session.amountDueMinor || currency !== session.currency) {
        return anomaly(event, "payment-amount-mismatch", fields);
      }
      session.status = "payment_failed_retryable";
      session.paymentAttempts += 1;
      payments.set(paymentId, {
        paymentId, sessionId, subscriptionId, invoiceId, amountMinor, currency,
        status: "failed", refundedMinor: 0, disputed: false, disputeIds: [],
        itemId: session.itemId, occurredAt: event.occurredAt,
      });
      // Reservation is held while the session is retryable; expiry
      // releases it. No access is granted on failure.
      return processed(event, "payment-failed", fields, { accessGranted: null, dunning: false });
    }

    if (subscriptionId === null) {
      throw new TypeError("payment_failed requires sessionId or subscriptionId");
    }
    if (canceledSubscriptionTombstones.has(subscriptionId)) {
      return stale(event, "failure-for-canceled-subscription", fields);
    }
    const sub = subscriptions.get(subscriptionId);
    if (!sub) return deferred(event, "unknown-subscription", fields);
    if (sub.status === "canceled") return stale(event, "failure-for-canceled-subscription", fields);
    if (sub.sessionId !== null && sub.lastPaymentSucceededAt === null) {
      return anomaly(event, "first-payment-failure-without-session", fields);
    }
    if (currency !== sub.currency) return anomaly(event, "payment-amount-mismatch", fields);
    if (sub.lastPaymentSucceededAt !== null && event.occurredAt < sub.lastPaymentSucceededAt) {
      return stale(event, "failure-older-than-last-success", fields);
    }
    payments.set(paymentId, {
      paymentId, sessionId: null, subscriptionId, invoiceId, amountMinor, currency,
      status: "failed", refundedMinor: 0, disputed: false, disputeIds: [],
      itemId: sub.itemId, occurredAt: event.occurredAt,
    });
    sub.dunningAttempts += 1;
    sub.lastPaymentFailedAt = event.occurredAt;
    const maxAttempts = config.dunning.maxRetryAttempts;
    const exhausted = maxAttempts !== null && sub.dunningAttempts >= maxAttempts;
    sub.status = exhausted ? "dunning_exhausted" : "past_due";
    sub.nextRetryAt =
      !exhausted && config.dunning.retryInterval !== null
        ? event.occurredAt + config.dunning.retryInterval
        : null;
    sub.lastEventAt = Math.max(sub.lastEventAt ?? event.occurredAt, event.occurredAt);
    syncMembershipFromSubscription(sub);
    return processed(event, "payment-failed", fields, {
      accessGranted: null,
      dunning: true,
      dunningAttempts: sub.dunningAttempts,
      dunningExhausted: exhausted,
      nextRetryAt: sub.nextRetryAt,
    });
  }

  function handleRefund(event) {
    const data = event.data;
    const paymentId = requireId(data.paymentId, "data.paymentId");
    const refundId = requireId(data.refundId, "data.refundId");
    const amountMinor = requireAmount(data.amountMinor, "data.amountMinor");
    const currency = requireId(data.currency, "data.currency");
    const fields = { paymentId, amountMinor, currency };
    const payment = payments.get(paymentId);
    if (!payment) return deferred(event, "unknown-payment", fields);
    if (payment.status !== "succeeded") return anomaly(event, "refund-for-unsucceeded-payment", fields);
    if (creditEntries.some((entry) => entry.creditId === refundId)) {
      return anomaly(event, "duplicate-refund", fields);
    }
    if (currency !== payment.currency) return anomaly(event, "refund-currency-mismatch", fields);
    if (amountMinor > payment.amountMinor - payment.refundedMinor) {
      return anomaly(event, "refund-exceeds-payment", fields);
    }
    if (!Number.isSafeInteger(creditBalanceMinor + amountMinor)) {
      return anomaly(event, "refund-overflow", fields);
    }
    payment.refundedMinor += amountMinor;
    creditBalanceMinor += amountMinor;
    creditEntries.push({
      creditId: refundId,
      sourceEventId: event.eventId,
      kind: "refund",
      amountMinor,
      expiresAt: null, // refund credit never expires
    });
    if (payment.itemId) refundedItemIds.add(payment.itemId);
    // Refund-as-credit only: cashPaidMinor is always zero, ownership is
    // unchanged while refundOwnershipPolicy is open, and the refund is
    // flagged for review in the snapshot.
    addFlag("refund-issued-as-credit", { eventId: event.eventId, paymentId, amountMinor });
    if (payment.disputed) {
      addFlag("refund-while-dispute-open", { eventId: event.eventId, paymentId, amountMinor });
    }
    return processed(event, "refund-issued-as-credit", { ...fields, reason: "refund-as-credit" }, {
      payoutMethod: "credit",
      cashPaidMinor: 0,
      creditIssuedMinor: amountMinor,
      ownershipRevoked: false,
      refundOwnershipPolicy: config.refundOwnershipPolicy,
      disputeOpen: payment.disputed,
    });
  }

  function handleSubscriptionCreated(event) {
    const data = event.data;
    const subscriptionId = requireId(data.subscriptionId, "data.subscriptionId");
    const sessionId = requireId(data.sessionId, "data.sessionId");
    if (!SUBSCRIPTION_STATUSES.has(data.status)) {
      throw new TypeError('subscription_created data.status must be "incomplete", "active", or "past_due"');
    }
    const fields = { sessionId, subscriptionId };
    if (canceledSubscriptionTombstones.has(subscriptionId)) {
      return stale(event, "created-after-cancel-tombstone", fields);
    }
    const session = sessions.get(sessionId);
    if (!session) return deferred(event, "unknown-session", fields);
    if (session.grants !== "membership") return anomaly(event, "subscription-for-non-membership-session", fields);
    const existing = subscriptions.get(subscriptionId);
    if (existing) {
      if (existing.sessionId === sessionId || existing.sessionId === null) {
        return anomaly(event, "duplicate-subscription-created", fields);
      }
      return anomaly(event, "subscription-id-reused-for-other-session", fields);
    }
    if (
      ["gated", "expired", "canceled_by_subscription", "paid_no_access_flagged"].includes(session.status)
    ) {
      return anomaly(event, `subscription-for-${session.status}-session`, fields);
    }
    const sessionLinked = [...subscriptions.values()].find((sub) => sub.sessionId === sessionId);
    if (sessionLinked) return anomaly(event, "duplicate-subscription-created", fields);
    // Paid access is never granted before payment succeeds, whatever
    // status the provider asserts: unpaid means incomplete.
    const paid = session.status === "paid";
    const status = paid ? "active" : "incomplete";
    subscriptions.set(subscriptionId, {
      subscriptionId,
      itemId: session.itemId,
      sessionId,
      status,
      cancelAtPeriodEnd: false,
      dunningAttempts: 0,
      nextRetryAt: null,
      priceMinor: session.priceMinor,
      currency: session.currency,
      lastEventAt: event.occurredAt,
      // The payment's own occurredAt, not this event's: a late "created"
      // must not poison the ordering watermark for renewal events.
      lastPaymentSucceededAt: paid
        ? ([...payments.values()].find(
            (p) => p.sessionId === sessionId && p.status === "succeeded",
          )?.occurredAt ?? null)
        : null,
      lastPaymentFailedAt: null,
    });
    if (membership.sessionId === sessionId || membership.status === "none" || membership.status === "canceled") {
      membership = { itemId: session.itemId, subscriptionId, sessionId, status };
    }
    return processed(event, "subscription-created", fields, {
      accessGranted: paid ? "membership" : null,
      assertedStatus: data.status,
      effectiveStatus: status,
    });
  }

  function handleSubscriptionUpdated(event) {
    const data = event.data;
    const subscriptionId = requireId(data.subscriptionId, "data.subscriptionId");
    if (!SUBSCRIPTION_STATUSES.has(data.status)) {
      throw new TypeError('subscription_updated data.status must be "incomplete", "active", or "past_due"');
    }
    if (data.cancelAtPeriodEnd !== true && data.cancelAtPeriodEnd !== false) {
      throw new TypeError("data.cancelAtPeriodEnd must be true or false");
    }
    const tierItemId = optionalId(data.tierItemId, "data.tierItemId");
    const fields = { subscriptionId };
    if (canceledSubscriptionTombstones.has(subscriptionId)) {
      return stale(event, "update-after-cancel-tombstone", fields);
    }
    const sub = subscriptions.get(subscriptionId);
    if (!sub) return deferred(event, "unknown-subscription", fields);
    if (sub.status === "canceled") return stale(event, "update-after-cancel", fields);
    if (sub.lastEventAt !== null && event.occurredAt < sub.lastEventAt) {
      return stale(event, "update-older-than-last-subscription-event", fields);
    }
    let tierChangeGated = false;
    if (tierItemId !== null && tierItemId !== sub.itemId) {
      // Tier switch / proration is not decided here: keep the current
      // tier, flag it, and apply only the non-price fields.
      tierChangeGated = true;
      addFlag("tier-change-gated-proration-open", { eventId: event.eventId, subscriptionId });
    }
    sub.cancelAtPeriodEnd = data.cancelAtPeriodEnd;
    let effectiveStatus = sub.status;
    if (data.status === "past_due" && sub.status === "active") {
      sub.status = "past_due";
      effectiveStatus = "past_due";
    } else if (data.status === "active" && sub.status !== "active") {
      // Reactivation requires a succeeded payment on record, not an
      // asserted status alone.
      if (
        sub.lastPaymentSucceededAt !== null &&
        sub.status !== "dunning_exhausted" &&
        (sub.lastPaymentFailedAt === null ||
          sub.lastPaymentSucceededAt > sub.lastPaymentFailedAt)
      ) {
        sub.status = "active";
        effectiveStatus = "active";
      } else {
        addFlag("activation-without-payment-held", { eventId: event.eventId, subscriptionId });
      }
    } else if (data.status === "incomplete" && sub.status === "active") {
      addFlag("incomplete-update-after-activation-held", { eventId: event.eventId, subscriptionId });
    }
    sub.lastEventAt = event.occurredAt;
    syncMembershipFromSubscription(sub);
    return processed(event, "subscription-updated", fields, {
      assertedStatus: data.status,
      effectiveStatus,
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
      tierChangeGated,
    });
  }

  function handleSubscriptionCanceled(event) {
    const data = event.data;
    const subscriptionId = requireId(data.subscriptionId, "data.subscriptionId");
    optionalId(data.reason, "data.reason");
    const fields = { subscriptionId };
    const sub = subscriptions.get(subscriptionId);
    if (!sub) {
      // Tombstone the terminal fact: a late "created" for this id can
      // never resurrect it. Consumed, not deferred.
      canceledSubscriptionTombstones.add(subscriptionId);
      return processed(event, "subscription-canceled-tombstoned", fields, { accessRevoked: null });
    }
    if (sub.status === "canceled") return stale(event, "already-canceled", fields);
    sub.status = "canceled";
    sub.cancelAtPeriodEnd = false;
    sub.nextRetryAt = null;
    sub.lastEventAt = Math.max(sub.lastEventAt ?? event.occurredAt, event.occurredAt);
    canceledSubscriptionTombstones.add(subscriptionId);
    if (sub.sessionId) {
      const session = sessions.get(sub.sessionId);
      if (session && (session.status === "open" || session.status === "payment_failed_retryable")) {
        releaseReservation(session);
        session.status = "canceled_by_subscription";
      }
    }
    const wasCurrent = membership.subscriptionId === subscriptionId;
    if (wasCurrent) membership = { ...membership, status: "canceled" };
    // Ownership is untouched: cancel revokes membership access only.
    return processed(event, "subscription-canceled", fields, {
      accessRevoked: wasCurrent ? "membership" : null,
    });
  }

  function handleDispute(event) {
    const data = event.data;
    const paymentId = requireId(data.paymentId, "data.paymentId");
    const disputeId = requireId(data.disputeId, "data.disputeId");
    const amountMinor = requireAmount(data.amountMinor, "data.amountMinor");
    const currency = requireId(data.currency, "data.currency");
    const fields = { paymentId, amountMinor, currency };
    const payment = payments.get(paymentId);
    if (!payment) return deferred(event, "unknown-payment", fields);
    if (payment.disputeIds.includes(disputeId)) return anomaly(event, "duplicate-dispute", fields);
    payment.disputed = true;
    payment.disputeIds.push(disputeId);
    if (amountMinor > payment.amountMinor || currency !== payment.currency) {
      addFlag("dispute-amount-or-currency-mismatch", { eventId: event.eventId, paymentId });
    }
    // Flag only while disputeAccessPolicy is open: access is unchanged,
    // no cash moves, and the dispute is visible in the snapshot.
    addFlag("dispute-opened", { eventId: event.eventId, paymentId, amountMinor });
    return processed(event, "dispute-flagged", fields, {
      accessChanged: false,
      disputeAccessPolicy: config.disputeAccessPolicy,
      cashPaidMinor: 0,
    });
  }

  function receiveProviderEvent(envelope, deps = {}) {
    if (!isPlainObject(envelope)) throw new TypeError("envelope must be an object");
    rejectUnknown("envelope", envelope, ENVELOPE_KEYS);
    if (!isPlainObject(deps)) throw new TypeError("deps must be an object");
    rejectUnknown("deps", deps, new Set(["verifySignature"]));
    const { rawBody, signature } = envelope;

    // Signature seam first, over the raw body, before parsing or any
    // idempotency shortcut: an unverified replay is still unverified.
    let verified = false;
    if (typeof rawBody === "string" && typeof deps.verifySignature === "function") {
      try {
        verified = deps.verifySignature({ rawBody, signature: signature ?? null }) === true;
      } catch {
        verified = false;
      }
    }
    if (!verified) {
      appendAudit({
        kind: "provider-event",
        outcome: "rejected-unverified",
        reason:
          typeof deps.verifySignature !== "function"
            ? "no-verifier-injected"
            : "signature-verification-failed",
        signatureVerified: false,
      });
      return intakeOutcome("rejected-unverified", null, {
        signatureVerified: false,
        reason:
          typeof deps.verifySignature !== "function"
            ? "no-verifier-injected"
            : "signature-verification-failed",
      });
    }

    let event;
    try {
      event = JSON.parse(rawBody);
    } catch {
      appendAudit({ kind: "provider-event", outcome: "rejected-malformed", reason: "raw-body-not-json", signatureVerified: true });
      return intakeOutcome("rejected-malformed", null, { signatureVerified: true, reason: "raw-body-not-json" });
    }

    try {
      if (!isPlainObject(event)) throw new TypeError("event must be an object");
      rejectUnknown("event", event, EVENT_KEYS);
      requireId(event.eventId, "eventId");
      requireId(event.type, "type");
      if (!Number.isSafeInteger(event.occurredAt) || event.occurredAt < 0) {
        throw new TypeError("occurredAt must be a non-negative safe integer");
      }
      if (!isPlainObject(event.data)) throw new TypeError("event.data must be an object");
    } catch (error) {
      const eventId = isPlainObject(event) && isId(event.eventId) ? event.eventId : null;
      if (eventId) processedEvents.set(eventId, { status: "rejected-malformed", type: null });
      appendAudit({
        kind: "provider-event",
        outcome: "rejected-malformed",
        eventId,
        reason: error.message,
        signatureVerified: true,
      });
      return intakeOutcome("rejected-malformed", eventId ? event : null, {
        signatureVerified: true,
        reason: error.message,
      });
    }

    // Profile isolation before idempotency or lookup. Not consumed: the
    // event belongs to another profile's instance, never to this one.
    if (event.profileId !== profileId) {
      appendAudit({
        kind: "provider-event",
        outcome: "rejected-profile-mismatch",
        eventId: event.eventId,
        reason: "profile-mismatch",
        signatureVerified: true,
      });
      return intakeOutcome("rejected-profile-mismatch", event, {
        signatureVerified: true,
        reason: "profile-mismatch",
      });
    }

    const prior = processedEvents.get(event.eventId);
    if (prior) {
      appendAudit({
        kind: "provider-event",
        outcome: "duplicate",
        eventId: event.eventId,
        reason: `original-outcome:${prior.status}`,
        signatureVerified: true,
      });
      return intakeOutcome("duplicate", event, {
        signatureVerified: true,
        reason: `original-outcome:${prior.status}`,
        detail: { originalStatus: prior.status, originalType: prior.type },
      });
    }

    const allowedDataKeys = EVENT_DATA_KEYS[event.type];
    if (!allowedDataKeys) {
      consume(event, "ignored-unknown-type");
      appendAudit({
        kind: "provider-event",
        outcome: "ignored-unknown-type",
        eventId: event.eventId,
        reason: event.type,
        signatureVerified: true,
      });
      return intakeOutcome("ignored-unknown-type", event, { signatureVerified: true, reason: event.type });
    }

    try {
      rejectUnknown("event.data", event.data, allowedDataKeys);
      switch (event.type) {
        case "payment_succeeded":
          return handlePaymentSucceeded(event);
        case "payment_failed":
          return handlePaymentFailed(event);
        case "refund_issued":
          return handleRefund(event);
        case "subscription_created":
          return handleSubscriptionCreated(event);
        case "subscription_updated":
          return handleSubscriptionUpdated(event);
        case "subscription_canceled":
          return handleSubscriptionCanceled(event);
        case "dispute_opened":
          return handleDispute(event);
        default:
          throw new TypeError(`unhandled event type: ${event.type}`);
      }
    } catch (error) {
      // A verified but schema-invalid event is consumed as malformed so
      // provider redelivery cannot loop on it forever; domain state is
      // untouched because handlers validate before mutating.
      if (!processedEvents.has(event.eventId)) {
        processedEvents.set(event.eventId, { status: "rejected-malformed", type: event.type });
      }
      appendAudit({
        kind: "provider-event",
        outcome: "rejected-malformed",
        eventId: event.eventId,
        reason: error.message,
        signatureVerified: true,
      });
      return intakeOutcome("rejected-malformed", event, { signatureVerified: true, reason: error.message });
    }
  }

  // --- access queries ---
  function canAccess(query) {
    if (!isPlainObject(query)) throw new TypeError("access query must be an object");
    rejectUnknown("access query", query, new Set(["kind", "itemId"]));
    if (query.kind === "owned_item") {
      const itemId = requireId(query.itemId, "itemId");
      const owned = ownedItemIds.has(itemId);
      return frozenClone({
        allowed: owned,
        basis: owned ? "ownership" : null,
        gatedReason: null,
        warnings: owned && refundedItemIds.has(itemId)
          ? ["refund-issued-ownership-review-open"]
          : [],
      });
    }
    if (query.kind === "membership") {
      if (membership.status === "active") {
        return frozenClone({ allowed: true, basis: "membership-active", gatedReason: null, warnings: [] });
      }
      if (membership.status === "past_due") {
        const policy = config.dunning.accessDuringDunning;
        if (policy === null) {
          return frozenClone({
            allowed: null,
            basis: "membership-past-due",
            gatedReason: "access-during-dunning-open",
            warnings: [],
          });
        }
        return frozenClone({
          allowed: policy,
          basis: "membership-past-due",
          gatedReason: null,
          warnings: [],
        });
      }
      return frozenClone({
        allowed: false,
        basis: membership.status === "none" ? null : `membership-${membership.status}`,
        gatedReason: null,
        warnings: [],
      });
    }
    throw new TypeError('access query kind must be "owned_item" or "membership"');
  }

  function getSnapshot() {
    return frozenClone({
      previewOnly: true,
      live: false,
      claimMade: false,
      profileId,
      sessions: [...sessions.values()],
      payments: [...payments.values()],
      subscriptions: [...subscriptions.values()],
      canceledSubscriptionTombstones: [...canceledSubscriptionTombstones],
      ownedItemIds: [...ownedItemIds],
      membership: { ...membership },
      credit: {
        balanceMinor: creditBalanceMinor,
        reservedMinor: creditReservedMinor,
        availableMinor: availableCreditMinor(),
        entries: structuredClone(creditEntries),
      },
      processedEventCount: processedEvents.size,
      auditCount: audit.length,
      flags: structuredClone(flags),
    });
  }

  function getAuditLog() {
    return frozenClone(audit);
  }

  return Object.freeze({
    profileId,
    createCheckoutSession,
    expireCheckoutSession,
    receiveProviderEvent,
    canAccess,
    getSnapshot,
    getAuditLog,
  });
}
