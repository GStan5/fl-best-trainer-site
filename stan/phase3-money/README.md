# Stan Phase 3 — Money / ownership spine (pure-logic proof)

Preview-only proof of the Phase 3 money invariants. This module is isolated
pure logic: no database, network, payment-provider, or site imports, and
nothing in the live site imports it. Amounts, week counts, caps, and dates
are passed in via config/inputs — no prices or offer values are hardcoded.

## Modules

- `credits.mjs` — credit ledger: issue once (idempotent by source event id
  and credit id), apply once (idempotent by application event id), partial
  application rolls forward, never expires (`expiresAt` is always null),
  never double-spends, refund-as-credit only (no cash path exists).
- `tenure.mjs` — complete weeks earn free weeks per config (the exercised
  shape: 12 complete weeks earn 4 free weeks, repeating); each earn shifts
  the next charge date exactly once, however often the event or the shift
  is replayed; optional banked-free-weeks cap is a config seam.
- `ownership.mjs` — ownership vs membership access are distinct: owned
  items survive membership lapse and cancellation; membership access exists
  only while active and is revoked on cancellation.
- `spine.mjs` — one event processor over all three, with a single global
  processed-event set, so webhook replays and duplicate submissions (same
  event id, any payload) are no-ops across every event type. Also carries
  `charge_date_advanced` (ordinary billing advance) so billing and tenure
  shifts compose on one schedule.
- `simulation.mjs` — preview product-flow simulation: an in-memory adapter
  (`createProductFlowSimulation`) wiring the pure logic into end-to-end
  flows — purchase (charge + credit auto-apply + ownership grant),
  membership start/bill/renew/lapse/cancel, credit issue/apply/roll-forward,
  tenure earns shifting the billing date exactly once, guarantee claims,
  and refund-as-credit. Every mutating method takes a globally unique
  `eventId`; replays (mutated payload, or reused across methods) return the
  original receipt and change nothing, and a thrown call consumes nothing.
  Guarantee paid/improved-denied decisions are final per `claimWindowId`
  (fresh ids cannot double-pay or flip a denial; an incomplete-window claim
  may be re-claimed once complete), and guarantee + tenure overlap both pay.
  Inputs (weeks, improvement, claim windows, prices) are caller-asserted and
  there is no clock; a refund issues credit and does not revoke ownership.
  Proven by `simulation.test.mjs`.

## Run the tests

```sh
node --test "stan/phase3-money/*.test.mjs"
```

## Not in scope here

Persistence, checkout, provider webhooks, and any live wiring. A real
adapter would persist this state, source weeks/retest results itself (the
simulation takes them as caller-asserted inputs), decide
refund-vs-ownership, and feed real events into `processMoneyEvent`; that
step is gated separately and must not change these invariants.
