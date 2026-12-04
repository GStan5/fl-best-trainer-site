# Stan — Segmented winback + angle / naming registry (pure-logic simulation)

Preview-only implementation as far as it can go without a database
or anything live. Isolated pure logic: no database, network,
payment, email, or site imports, and nothing in the live site
imports it. Every tunable lives in `config.mjs` (profile data); no
segment, route, cap, name, copy, or price is invented here.
Business state is development stage — this is launch-foundation
logic, not an operating system.

## Modules

- `config.mjs` — profile config. Winback segments/routes/contact
  caps, angle vocabularies + live-only seed + sources, naming
  components/bounds. Open decisions are `null` (gated): winback
  shape, beginner on-ramp shape, trial-completer price rule,
  customer copy, launch angle copy, launch names. Routes carry
  `copyRef`/`priceRef` null and no amount ever — price truth stays
  with the grid/checkout owners.
- `winback.mjs` — one reason tap, one segment, one next step:
  beginner/not-ready → beginner on-ramp (that segment only, after
  refusal/expiry only, never an equal in-trial option); price →
  installments at list (no discount for waiting); time → duration
  fit; equipment → equipment fit; form-confidence → form-first
  practice; health concern → safety-information seam (any state,
  no pitch, no offer, no medical advice; suppression still wins);
  forgot → proof-recap choice; other → value nurture. No tap means
  no guessed segment — only the reason prompt. The already-done
  first trial block can never be re-sold (forbidden offer/amount
  lists in config, enforced on every route). Buyers/members exit;
  suppression, cooldown (from any touch, safety included), and
  total/window caps gate sends; refused touches are recorded as
  refused. As-of discipline: future taps/outcomes are not yet true.
- `angle-registry.mjs` — What × When × Who angles (`what_when_who`
  tags), Core Four source tagging (unknown source = blank cell,
  never guessed; guide start inherits the arriving cell when
  known; gated/proposed doors are facts, not live channels),
  headline variants (tag before any test, new variants are drafts,
  test order headline → image → sub-headline). Seeded from the live
  registry only (12 angles, 11 selectable; the pending-approval
  partner angle is seeded but never selectable). Launch-offer copy
  cannot register while `launchCopy` is null; active registration
  needs an approval reference and likelihood angles need proof.
  Scoreboard judges buyers over a named denominator, never views;
  below the minimum sample (100) a row is a single dot — counts
  show, no rate, no winner; ties declare nothing; denominators
  never mix.
- `naming-registry.mjs` — naming formula components (magnet
  reason-why, avatar, goal, interval, container; 3–5 parts,
  flexible order, sub-items the same way). Ships empty, launch
  names gated null; candidate parts arrive as opaque refs and a
  copy-owed candidate is a draft that cannot enter a test. Tests
  run 2–3 candidates per offer, judged by buyers over a named
  denominator at the minimum sample; the winner becomes the test
  control (not a launch approval). Interval + quantified claim is
  flagged for compliance review. Candidates carry no price.
- `simulation.mjs` — typed-journey adapter (whole-journey replay
  is a no-op) plus pure view-models: exactly one primary link
  action, no invented copy.

Every mutating call is idempotent by `eventId` (mutated/cross-method
replay is a no-op; a thrown call consumes nothing). Dates are
caller-asserted; no clock. Ledgers are profile-isolated, and
constructors clone config so caller mutation cannot bypass
validation. Zero-contact throughout: the only action kind is a link.

## Run the tests

```sh
node --test "stan/winback-angle-magic/*.test.mjs"
```

## Derived owner-lens audit-fix (within scope)

Checker pass ran separately from the builder tests as adversarial
probes. Round 1 findings, all fixed with regression tests: route
could carry a completer-price amount; future taps/outcomes acted
early; safety touches uncapped and sales could follow a safety
touch inside cooldown; variants could register themselves live;
active angles self-approved without an approval reference; launch
angles unselectable after the gate; copy-owed name drafts could
enter tests; config variant tags and seeded candidates unvalidated;
negative views accepted. Round 2 findings, fixed: post-construction
config mutation bypassed validation; name judging lacked a named
denominator and a control could read as launch approval. Final
probe rounds: zero findings within scope. (Derived audit, not a
quote; maturity below still applies.)

## Not in scope / still owed

Persistence (taps, touches, outcomes, registry tables), reason-tap
and choice-screen surfaces, email/contact arbitration across
sequences, customer copy for every route (gated null — content
arrives through the seam), the open decisions themselves (winback
shape, on-ramp shape, trial-completer price — all gated null),
launch angle copy and launch names (gated null), partner/paid/
local-profile source activation, and rendering. **No frontend
screens are built in this slice, so visual capture evidence at
390/768/1280/1920 is owed before any screen ships**; view-models
state this explicitly. Maturity: preview-proven pure logic only —
not built into product surfaces, not operating, nothing live.
