# Stan Phase 4 — Support / capacity queue (pure-logic simulation)

Preview-only implementation of support failure paths and the Written
Fix / video fulfillment queue as far as it can go without a database or
anything live. Isolated pure logic: no database, network, payment, email,
or site imports, and nothing in the live site imports it. Every tunable
lives in `config.mjs` (profile data).

Decided shape encoded: free Written Fix redemptions capped at 2/week so
free never crowds out paid (2026-11-28); fulfillment capped at 5/week
with at most 2 premium; all fix credits expire 6 months after issue —
free, bonus, and paid alike (2026-11-29); refunds are credit, never cash;
zero-contact support (links and logs, never a promised reply/call).

## Modules

- `config.mjs` — caps, expiry, free-cap source/kind scope, per-member cap
  seam (`null` — open), human-capacity cost seam (minutes/cost/staff all
  `null` — unknown, reported as `null`, never invented), support
  categories, SLA seam (`null` — no promise made).
- `support.mjs` — failure-path routing: access → self-serve link, billing
  → portal link, complaint → complaint log (always logged), refund
  request → refund-as-credit review (`cashRefundAllowed: false`,
  `decision: null`, amount only echoed if supplied — the money spine
  decides), other → support log. Lifecycle routed → resolved; resolved
  cannot reopen or be rewritten; duplicate caseIds ignored; as-of report
  with category counts, complaint-log count, and oldest-open age.
- `queue.mjs` — credit issue (duplicate id cannot refresh expiry or flip
  source/premium), submission against per-ISO-week caps (week derived
  from the submission date, never caller-named), over-cap = waitlisted
  (FIFO promotion, sub-cap-blocked items skipped so slots are not wasted,
  promotion cannot backdate), withdraw frees the slot without extending
  expiry, checker ≠ builder enforced at assignment and completion (only
  the assigned checker signs off), expiry sweep touches only unsubmitted
  credits (submitted-in-time work never expires in queue), capacity
  report with used/remaining by cap and the human-capacity seam.
- `simulation.mjs` — in-memory adapter over typed events; whole-journey
  replay is a no-op; receipts are copies.

Every mutating call is idempotent by `eventId` (mutated/cross-method
replay is a no-op; a thrown call consumes nothing). Dates are
caller-asserted; no clock. Ledgers are profile-isolated.

## Run the tests

```sh
node --test "stan/phase4-scale/support-capacity/*.test.mjs"
```

## Derived owner-lens audit-fix (within scope)

Round 1 finding, fixed with test: waitlist promotion could backdate a
credit into a week before its submission, rewriting capacity
retroactively. Round 2: zero findings within scope. (Derived audit, not
a quote; maturity below still applies.)

## Not in scope / still owed

Persistence, account/admin UI, submission-material handling, actual
fulfillment, notifications, customer copy (owed), human minutes/cost/
staffing numbers (seam `null`), support SLA decision, per-member weekly
cap decision, whether bonus credits or free video reviews count against
the free cap (config scope, currently free Written Fixes per the decided
wording), fulfillment slip-over (a slot is reserved in the submission
week; work completing in a later week does not consume that week's cap),
reassignment audit trail. Maturity: preview-proven pure logic only — not
built into product surfaces, not operating, nothing live.
