# Stan Phase 3 — Checkout / webhook / access simulation (pure logic)

Preview-only simulation of checkout session creation, provider webhook
intake, and access grant/revoke. Isolated pure logic under
`stan/phase3-money/checkout-webhook/`: no database, network,
payment-provider, email, or site imports, nothing in the live site
imports it, and no real provider, payment, send, or spend happens here.
Development phase; content/package composition is later work and nothing
here invents it. Every outcome is `previewOnly: true, live: false,
claimMade: false`.

## Modules

- `config.mjs` — profile binding, currency (shipped `null`: must be
  configured or supplied by the resolver input), credit auto-apply and
  dunning seams, open dispute/refund policies (shipped `null`; non-null
  values are rejected because this slice implements flag-only /
  ownership-unchanged and must not pretend a decision was applied), and
  the item catalog. No price is asserted in the shipped config: each
  item's price arrives via resolver input (`priceMode: "resolver"`), via
  config (`priceMode: "config"`, cross-checked against the resolver
  amount), or is gated while a decision is open (`priceMode: "gated"`,
  price `null` — Starter shape). Items sharing an `exclusiveGroup`
  (Flagship variants; membership tiers) block each other's checkout while
  owned or while a checkout is open, so two variants can never both be
  charged.
- `simulation.mjs` — `createCheckoutWebhookSimulation(config, seed)`:
  one instance per `profileId`. Checkout requests and provider events
  for any other profile are rejected before any lookup, so a payment can
  never grant access across profiles.
  - `createCheckoutSession({checkoutRequestId, profileId, itemId,
    resolver})` — session from a resolver result. Gated resolver results
    (amount `null`) create gated, unpayable sessions; a gated result
    carrying a price is a leak and throws. Already-owned / already-member
    / open-checkout states refuse or gate; member switch pricing is
    gated (proration open). Credit is **reserved** at creation (two open
    sessions cannot spend the same credit), consumed only on payment
    success, released on expiry/cancel. While the one-time credit
    auto-apply policy is open (`null`), a checkout with an available
    balance gates instead of silently applying or skipping credit.
    Replayed request ids return the original outcome with current
    session state; thrown validations consume nothing.
  - `receiveProviderEvent({rawBody, signature}, {verifySignature})` —
    signature verification is an injected seam over the raw body,
    checked before parsing and before any idempotency shortcut. Only an
    injected verifier returning exactly `true` processes an event; no
    verifier, a bad signature, a truthy non-`true`, a throw, or a
    promise all reject unverified and do not consume the event id, so a
    correctly signed redelivery can land. This module never fakes a
    verified signature and never stores the raw body or signature.
    Event types: `payment_succeeded`, `payment_failed`,
    `refund_issued`, `subscription_created`, `subscription_updated`,
    `subscription_canceled`, `dispute_opened`. Unknown types are
    ignored-and-consumed; schema-invalid verified events are
    consumed-as-malformed with no domain mutation; unknown keys are
    rejected everywhere (no smuggled price, payout method, or
    self-asserted `verified` flag).
  - Idempotency / ordering: processed event ids are global across
    types; mutated replays return the original outcome and change no
    domain state. Duplicate payment ids and duplicate invoice successes
    cannot double-grant or double-apply credit. Paid sessions and
    canceled subscriptions are terminal — late failures/updates/creates
    cannot revoke or resurrect them; stale updates/failures older than
    the last applied event are ignored. Events referencing unseen
    entities (refund before payment, payment for an unknown session)
    are **deferred without consuming their id** for provider redelivery;
    a cancel for an unknown subscription is tombstoned so a late
    `created` cannot resurrect it.
  - Access: ownership vs membership are distinct. Owned items survive
    membership cancel/dunning/dispute/refund-flag. Membership access
    exists only while active; during dunning it resolves per config and
    is gated/`null` while that policy is open. Paid access is never
    granted before a matching payment succeeds — a provider-asserted
    `active` subscription without payment stays incomplete, an
    asserted-active update cannot reactivate past-due without a newer
    payment, and a subscription-only payment cannot bypass its checkout
    session. Amount/currency mismatch grants nothing and leaves the
    session open. Zero-due checkouts (credit covers the price) still
    require a confirmed zero-amount payment event.
  - Dunning: renewal failures record attempts and next-retry time
    (config interval, in `occurredAt` units — there is no clock),
    exhaust at the config max, and a later success reactivates and
    resets attempts. Renewal credit auto-apply applies credit only when
    the provider amount is exactly the credit-discounted due; a
    full-price charge keeps the credit for the next cycle.
  - Refunds issue credit only (`payoutMethod: "credit"`,
    `cashPaidMinor: 0`, never expires, partial refunds accumulate to the
    payment amount, excess refused); ownership is unchanged and flagged
    while the refund-ownership policy is open, and a refund while a
    dispute is open is flagged as double-recovery risk. Disputes flag
    the payment only; access and cash are unchanged.
  - Audit: every attempt appends an entry (sequence, kind, outcome,
    ids, amount, reason, signature-verified flag; no raw body, no
    signature, no personal data). Snapshots and audit logs are frozen
    clones.

## Run the tests

```sh
node --test "stan/phase3-money/checkout-webhook/*.test.mjs"
```

64/64 pass at build time (2026-12-04): core flows plus adversarial
signature-seam, replay, out-of-order, profile-isolation, smuggling, and
amount-tampering cases, and a hardcoding/import scan of the logic
modules. All test amounts are synthetic resolver/config inputs.

## Derived owner-lens audit-fix loop (derived owner lens, not the source directly)

Round 1 findings, all fixed with regression tests: open checkout for one
variant did not block the other variant (double-charge path, now
`exclusiveGroup`); owning one Flagship variant did not block the other;
checkout replay presented a stale `open` session after payment; an
expired unpaid membership checkout blocked fresh checkouts forever; an
asserted-active update could reactivate past-due on an old payment;
terminal sessions could be resurrected by failure/created events;
refund-while-dispute-open was unflagged. Round 2 findings, fixed: a
second successful payment for the same invoice could re-apply credit;
dispute/refund policy config accepted decided values the logic ignores
(now only `null` validates). Round 3 re-audit: zero findings within this
slice's stated boundaries.

## Not in scope / gates owed before any live wiring

Persistence and the real credit ledger (this holds a balance-level seam;
FIFO allocation lives in the money-spine slice), a real provider adapter
(event mapping, secret handling in the injected verifier, raw-body
retention policy), session TTL/clock (expiry is an explicit call here;
abandoned sessions hold credit reservations until expired), deferred-event
retry bounds/dead-lettering, audit retention, founding-spot reservation
at checkout creation (cap allocation lives in the offer-grid slice; the
adapter must reserve before payment or two founding sessions could both
pay), resolver-eligibility staleness between session creation and payment
(eager-window expiry), tax, proration/tier switching, dispute resolution
and refund-vs-ownership policies, dunning access/retry policy, one-time
credit auto-apply policy, Starter shape, package composition, and
`occurredAt` sanity bounds (a far-future timestamp from a verified
provider event would poison ordering watermarks). Maturity:
preview-proven pure logic only — not built into product surfaces, not
operating, nothing live.
