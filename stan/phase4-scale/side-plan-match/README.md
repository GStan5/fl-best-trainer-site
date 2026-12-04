# Stan Phase 4 — Onboarding problem-match + side-plan recommendation (pure-logic simulation)

Preview-only implementation of the onboarding side-plan match (G33) and the
Flagship free side-plan recommendation (G77), as far as they can go without
a database or anything live. Isolated pure logic: no database, network,
payment, email, or site imports, and nothing in the live site imports it.
Prices arrive via an offer-resolver input (this module never stores its own
prices and contains no price literals); the catalog and problem registry are
dynamic caller-supplied data and ship EMPTY because content is owed — no
plan, problem, or customer copy is invented here. Copy is keys with an owed
status; a view-model whose copy is owed must not render as finished copy.

Decided shape encoded:

- **Onboarding match (G33, 2026-11-30):** ask the problem, show the
  matching side plan at the decided price for the member's tier. Premium
  earns a completion credit (the price paid back as credit on completion);
  core earns no completion credit, stated explicitly in the offer. The
  credit tier is one named config value, so a config edit cannot grant the
  credit to every tier. Rejected shapes are absent: no premium
  free-for-life, no core free-trial-then-premium-price.
- **Free side plan (G77, adopted 2026-12-01):** Flagship buyers get 1 free
  side plan to choose, recommended in order — trial performance, issues
  reported, most commonly purchased (computed from supplied counts) — with
  a one-line "why" copy key per recommendation. **Scope is OPEN**
  (addition vs replacing the separate free-plan branch; exactly which
  purchase kinds qualify), so claiming ships gated: recommendations can be
  computed in preview, `claimFreeSidePlan` refuses until config records
  scope as decided with named eligible purchase kinds.
- **Readiness is data:** a plan surfaces only when status, content, and its
  test are all ready (rule 12). Draft/content-owed/test-owed and
  already-owned plans never surface, are never priced, and cannot be
  bought or claimed. Unknown tier/problem fails closed with a structured
  no-offer state; unknown problem ids inside recommendation signals throw
  rather than falling through to a confident wrong "why". With no signal
  there is no top pick and no fabricated why — eligible plans list as
  plain other choices. Most-purchased requires a real count above zero.

## Modules

- `config.mjs` — profile config (member tiers, the one completion-credit
  tier, free-plan scope gate + count, why copy keys) plus the empty
  problem-registry and catalog seams.
- `catalog.mjs` — catalog/problem validation (duplicates, unknown problem
  references, required copy/purpose key seams), readiness, deterministic
  catalog ordering (priority data, then position), plan view-models.
- `match.mjs` — onboarding match: ready matches for the asked problem,
  resolver-priced offers with explicit completion-credit terms, owned /
  no-ready-match / unknown states. A broken resolver fails closed.
- `recommend.mjs` — G77 ranking: performance group, issue group,
  most-purchased group, deduped keeping the strongest reason; other
  choices with no why; claim gate (decided scope AND eligible kind).
- `simulation.mjs` — in-memory journey adapter: match → purchase (price
  and terms snapshotted; draft/unrelated/owned/duplicate purchases
  rejected) → completion credit due exactly once (credit tier only; core
  and free grants explicitly zero) and recommend → claim behind the scope
  gate (exactly the configured count). Every mutating method takes a
  globally unique `eventId`; replays across methods or with mutated
  payloads return the original receipt and change nothing; a thrown call
  consumes nothing. Caller mutation of config/catalog after creation
  changes nothing.

## Run the tests

```sh
node --test "stan/phase4-scale/side-plan-match/*.test.mjs"
```

36/36 pass at build time (2026-12-04), including Derived owner-lens audit-fix
rounds: R1 fixed silent signal fall-through and kind-blind claimability;
R2 adversarial probes (config mutation, resolver shared-object snapshots,
broken alternate pricing, view-model mutation, popularity outranking
signals) found no further defects and the strongest are permanent
regressions in `audit-regressions.test.mjs`.

## Not in scope / still owed

Persistence, checkout/payment, account/onboarding UI, email, and all
rendering (no frontend in this slice; view-models are structured for it).
Content owed: the catalog itself (plans, problems, tests, purpose and why
copy — all seams above), what counts as completing a plan (completion is a
caller-asserted event here), and the trial-performance → problem mapping
(the trial slice owns assessment; this module takes ranked problem ids).
Decisions open: G77 scope (addition vs replacement, eligible purchase
kinds), guarantee/badge display on the match surface and
completion-credit-vs-guarantee double recovery, the finish award, the
definition of "most purchased" counts (paid purchases only is assumed;
free grants must not self-reinforce), whether credit terms follow the
purchase-time tier if membership changes before completion (snapshot is
assumed), and measurement of match/recommendation conversion. Credit DUE
here is an amount for the money spine to issue, not a ledger entry.
Maturity: preview-proven pure logic only — not built into product
surfaces, not operating, nothing live.
