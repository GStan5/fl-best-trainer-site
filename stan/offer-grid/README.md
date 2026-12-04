# Stan — Offer grid / pricing eligibility resolver (pure-logic simulation)

Preview-only implementation of the offer grid as far as it can go without
a database or anything live. Isolated pure logic under `stan/offer-grid/`:
no database, network, payment, email, or site imports, and nothing in the
live site imports it. Every price, cap, credit, bonus, and expected path
total lives in `config.mjs` (profile data, integer minor units); the
resolver and simulation contain no price literals — a price change is a
config change, never a logic change. Content/package composition is
later development-phase work: `contents` is `null` on every row here and
no deliverable is invented.

Decided numbers encoded: membership core $97 / top $196 / founding
$92 per 4-week cycle, annuals $1,072 / $2,166 / $1,017, founding cap 20;
Starter $149 standalone or $37 first premium month with the plan
included; Flagship list $1,200 package / $900 program-only; Starter
completer due $763 / $463 (premium-first-month path) and $651 / $351
(standalone path), both paths totalling $800 / $500; eager-window due
$763 / $463; $400 completion bonus plus full credit of the Starter path
price reconciles list − bonus − credit = completer due on both paths.

## Modules

- `config.mjs` — all prices/caps/credits/bonus/expected totals, route
  tie-break precedence, and the open decisions (shipped defaults `null`).
  Validation fails loud if a price edit breaks the completer
  reconciliation or either $800/$500 path total, if annuals stop being
  below 13 cycles, or if unknown keys / float money appear.
- `resolver.mjs` — `resolveOfferGrid(config, facts, decisions)` over
  caller-asserted facts (ownership, Starter payment/completion path,
  trial completion, eager-window activity, founder-eligibility fact,
  founding spots taken). Strict input: unknown keys are rejected, so no
  price or eligibility override can be smuggled past the config.
  - Membership rows: core/top per cycle and annual; founding only with
    caller-asserted eligibility **and** a free spot under the cap
    (criteria are open and never determined here; one spot per person
    regardless of billing period). Existing members and Flagship owners
    get gated/null switch prices — proration and package composition are
    not decided in this slice.
  - Starter rows: gated/null while Starter shape is open; priced under
    the caller-supplied `kept` branch, unavailable under `cut`; never
    sold twice; the first premium month is never re-sold to an existing
    member and its renewal price is not asserted here.
  - Flagship routes (package + program-only): list, eager-window,
    Starter-completer, trial-completer. Routes never stack — exactly one
    route, one credit, one bonus in the summary. Paid-through-both
    Starter paths must name the completion path or the completer route
    is gated ambiguous (no double credit, no guessed credit).
    Completion without payment, or a completion path that mismatches the
    payment path, is a gated anomaly.
  - Trial completer pricing is OPEN: with the decision `null`, a trial
    completer's route is gated, no completer price appears anywhere in
    the output, and the summary due is gated/null whenever the open
    route could undercut the best known due. Both decided branches are
    implemented as caller-supplied simulation inputs (`true` earns the
    completer due with no credit; `false` leaves list) and are labelled
    caller-supplied, never claimed as decided.
  - `toTrialResolverInput(...)` adapts to the trial prove-it module's
    resolver shape, returning gated/null instead of prices while Starter
    shape is open/cut, for prior Starter buyers, and for existing
    members; completer prices are emitted only under the earning branch.
- `simulation.mjs` — in-memory founding-spot allocation against the
  configured cap (one spot per person; gated/ineligible requests consume
  nothing; idempotent by `eventId`, mutated replay is a no-op returning
  the original outcome; a thrown call consumes nothing) plus
  `resolveFor(...)`, which owns the spots-taken count as the single
  source of truth so it cannot be understated past the cap.

Every resolution is `previewOnly: true, live: false, claimMade: false`.
Route `priorPaidMinor` / `pathTotalMinor` are route-scoped (what that
route's path costs in total), not lifetime spend.

## Run the tests

```sh
node --test "stan/offer-grid/*.test.mjs"
```

53/53 pass at build time (2026-12-04), including both $800/$500 path
totals, completer arithmetic reconciliation, no-double-credit (both
paths paid, named and unnamed), founding cap allocation/replay/
duplicate-person, open decisions producing gated/null with no price
leak, smuggled-price and strict-type rejection, config-tamper
reconciliation failure, and a hardcoding/import scan of the logic
modules. A derived owner-lens adversarial audit pass found and fixed:
existing members re-sold the first premium month, Flagship owners sold
a separate membership while package composition is open, and the trial
adapter pitching Starter to prior buyers/members. Re-audit after fixes:
zero findings within this slice's stated boundaries.

## Not in scope / still owed

Persistence, checkout/payment, tax, refunds and the credit ledger,
email/copy, rendering (no frontend in this slice, so no visual gate),
and all package/content composition. Decisions open and gated, not
decided here: trial completer pricing, Starter shape, founder
eligibility criteria, package composition. Also not determined here:
eager-window timing/eligibility (caller asserts activity), renewal
tier/price after the first premium month, member upgrade/switch
proration, founder-eligibility revocation, honor rules for earned
completer pricing if Starter is later cut (Starter shape gates new
Starter offers in this simulation; earned completer facts resolve),
side plans / Written Fixes / Founder Club (not in this slice's
context). Maturity: preview-proven pure logic only — not built into
product surfaces, not operating, nothing live.
