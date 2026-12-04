# Stan Phase 2 — Referral / proof (pure-logic simulation)

Preview-only implementation of referral attribution and the proof system
as far as it can go without a database or anything live. Isolated pure
logic: no database, network, payment, email, or site imports, and nothing
in the live site imports it. Every tunable lives in `config.mjs` (profile
data); no reward, price, testimonial, or number is invented here.

## Modules

- `config.mjs` — profile config: attribution window, referrer/conversion
  kinds, reward slots (**both `null` — no referral reward is decided**, so
  eligibility is gated, never granted), proof freshness, aggregate minimum
  sample, permission surfaces, proof-moment triggers, ask cooldown
  (`null` — open).
- `referral.mjs` — first-touch attribution: the first touch wins and is
  never overwritten (later/backdated touches are audit-logged as ignored),
  self-referral ignored, partner vs member kept distinct everywhere,
  touch-after-conversion and outside-window conversions unattributed,
  per-conversion attribution snapshots locked. Reward eligibility returns
  facts only (`eligible: true | false | null`, `granted: false` always);
  one kind's reward config never enables the other, and a purchase-trigger
  reward is not burned by an earlier guide signup. Report rates obey
  single-dot discipline (blank rate below the minimum sample).
- `proof.mjs` — proof inventory: permissioned only (per-surface grant,
  revocation immediate and not undoable by re-adding), exact avatar/claim
  tag match, freshness window, specificity required (opaque `textRef` plus
  a concrete datum — vague praise is not proof), empty selection is an
  honest `no_proof_available` with nothing fabricated. Aggregate stats:
  minimum-sample/single-dot discipline, data basis required, prior-window
  change only when both windows meet the minimum. Proof moments
  (retest improvement, plan completion, tenure block, streak) arrive as
  facts from other systems, are not recomputed, only positive facts ask,
  once per member+trigger+period, and the only action is a link
  (zero-contact; copy owed).
- `simulation.mjs` — in-memory adapter over typed events; whole-journey
  replay is a no-op; receipts are copies.

Every mutating call is idempotent by `eventId` (mutated/cross-method
replay is a no-op; a thrown call consumes nothing). Dates are
caller-asserted; no clock. Ledgers are profile-isolated.

## Run the tests

```sh
node --test "stan/phase2-leads/referral-proof/*.test.mjs"
```

## Derived owner-lens audit-fix (within scope)

Round 1 findings, all fixed with tests: purchase-trigger reward burned by
an earlier guide signup; aggregate `rateStatus` mislabelled stale-but-large
stats as single-dot; proof-ask cooldown bypassable by out-of-order dates;
inventory report ignored its as-of date; attribution reason name conflated
future touch with touch-after-conversion. Round 2: zero findings within
scope. (Derived audit, not a quote; maturity below still applies.)

## Not in scope / still owed

Persistence (touch/conversion/proof tables, first-touch cookie/link
capture), referral-code issuance and code-to-referrer verification,
reward decisions for both kinds (config `null`), proof content itself
(real permissioned items with real text — none invented here), rendering,
email/share wiring, customer copy (owed), anti-fraud beyond self-referral
and first-touch locking, attribution-window re-decision at wiring time
(90 days is a profile assumption from the unverified partner-tracking
preview, not a decided promise). Maturity: preview-proven pure logic
only — not built into product surfaces, not operating, nothing live.
