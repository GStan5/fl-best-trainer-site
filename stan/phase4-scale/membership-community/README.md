# Stan Phase 4 — Membership production + community (system seams)

Preview-only implementation of the membership production pipeline and
community system as far as they can go without a database or anything
live. Isolated pure logic: no database, network, payment, email, or
site imports, and nothing in the live site imports it. Every tunable
lives in `config.mjs` (profile data).

Development phase, content later: every content id, labor rate, and
community-scope value is a null seam in real config. The system is
built now; content is made later and never invented here.

Decided shape encoded: per-cycle delivery (program always current,
weekly letter, numbers with retest every 3 cycles, community, one
focus per cycle tested at start and retested at end); tiers free /
core / top / founding (founding = top access); one shared community
across tiers with a lapsed paid member landing on free; zero 1-to-1
(no promised staff reply or call); community posts stay inside the
community and public reposting needs the author's explicit consent;
roles not a person (writer, moderator, checker, publisher), and the
checker is never the author.

## Modules

- `config.mjs` — cadence, focus rotation (balance, grip, walking,
  shoulders; content/test ids null), tier entitlement truth table,
  production roles, labor seams (all null = unknown), effective
  revenue the delivery must fit inside (binding case: founding
  earner), community seams (launch scope open, rules/prompts null,
  moderation SLA open). Validation rejects smuggled decisions: a
  1-to-1 promise, consent switched off, or founding split from top
  access cannot be expressed in config.
- `production.mjs` — cycle planner (4 weekly letters, focus slot with
  test/retest windows, retest flag every 3 cycles, focus-repeat seam
  when the named rotation is exhausted) and item pipeline
  planned/blocked -> submitted -> checked -> scheduled ->
  published-in-preview. No content id, no submit or publish — and a
  caller-supplied id never names the config seam, so the delivery
  claim stays off until seams are named in config. Approval is strict
  boolean; checker != author; dates anchor to plan/join/post and
  never backdate (lateness reported, not rewritten); publish receipts carry
  `sent: false, live: false`. Cost report is null until every labor
  seam is named — the gate reports unknown, never a fake pass.
  Readiness names every blocker and keeps the delivery claim off
  while any stands.
- `community.mjs` — entitlement from tier receipts (strict boolean
  active; non-boolean grants no paid access; lapsed lands on free),
  join/post/report/moderate (moderator != author; medical-advice
  reports route to a safety seam and generate no advice), author
  consent for public repost (strict boolean, revocable, author-only),
  staff-reply requests routed to links/community with no promise.
  Readiness keeps the community claim off while scope, rules, prompts,
  or moderator labor are seams — an empty or unmoderated community is
  not sold as a promise.
- `view-model.mjs` + `preview/` — generated preview from view-model
  and receipts (real seams labelled; worked scenario uses labelled
  fixture ids/labor, never presented as real content or cost).
  Captures at 390/768/1280/1920.

Every mutating call is idempotent by `eventId` (mutated replay is a
no-op conflict; a thrown call consumes nothing). Ledgers are
profile-isolated; inputs are snapshotted so caller mutation cannot
rewrite stored state.

## Run the tests

```sh
node --test "stan/phase4-scale/membership-community/*.test.mjs"
node stan/phase4-scale/membership-community/preview/generate.mjs
node stan/phase4-scale/membership-community/preview/capture.mjs <output-dir>
```

## Derived owner-lens audit-fix (builder-side, within scope)

Round 1 findings, fixed: undefined receipt fields (e.g. a free join
with no `membershipActive`) broke plain-data snapshotting — undefined
is now an allowed leaf and still grants nothing. Visual pass: phone
nav wraps to an even 2-column grid, no overflow at any size, contrast
tested >= 4.5:1.
Independent checker round 1 (checker != builder): 2 P2 + 5 P3, all
fixed with regression tests — consent-map key collision across colon
ids (structured key now), launch-scope claim gate accepting any
string including a demotion (enum now: null / light_async /
demoted_no_claim, demoted keeps claim off), unanchored dates and
duplicate cycle index, moderation authority unmodeled (moderator role
only; actions a closed keep/hide/remove set), overstated null-content
rule (restated; config-seam blockers hold the claim), zero labor
rates fake-passing the cost gate (rates null-or-positive), and
non-boolean `lapsed` granting paid access (fails safe to free).
Perfect is not claimed — a separate re-checker audits the fix pass.

## Not in scope / still owed

Real content (program version, letter copy, form library, focus
content/tests, community rules/prompts — content later), writer and
moderator labor minutes/rates, platform cost, member count, community
launch-scope decision, moderation SLA decision, focus repeat policy,
persistence/account wiring, email delivery (downstream arbitration
decides; this never sends), customer copy. Maturity: preview-proven
pure logic only — not built into product surfaces, not operating,
nothing live, 0 frameworks FULL.
