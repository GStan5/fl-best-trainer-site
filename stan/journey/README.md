# Stan journey integration (preview only)

One coherent simulated customer journey wiring the preview slices
together (branch `grim/stan-journey-templates-persistence` wires
templates + persistence/account in). The orchestrator
(`journey.mjs`) owns no prices, copy, content, or policy: it passes
each slice's receipts into the next.

Main path: angle-tagged discovery → referral first touch → guide
opt-in/delivery arbitration → eager-buyer offer resolution → checkout
priced from the resolver receipt → webhook-granted ownership +
membership (replay duplicate) → purchase facts back into email/referral
→ onboarding adaptation + PWA view-models → real Flagship/Starter
template completeness/access gate (webhook access receipts in; content/
price/copy seams named, not trainable, not sellable, Starter placement
open) → tracker baseline/12 complete weeks/flat retest → money spine
tenure + guarantee credit (both pay, credit never cash) →
persistence/account (journey facts appended to the in-memory event log
from their receipts, idempotent replay, offline queue flush + version
conflict surfaced with trailing events retained, account view-model
owned-forever vs membership access/credit/sync, JSON snapshot/restore
round-trip, cross-profile restore rejected) → labelled synthetic
fixture templates (fixture config instantiates the Flagship push/pull/
legs week on the onboarding days receipt with 30/60 fit, Starter
17-full + partial never completes then 18th full completes granting
nothing, session-log receipts appended to a separate fixture account
with replay duplicate, last-time view labelled proposed) → side-plan
match/completion (synthetic catalog fixture) → Written Fix queue
(checker ≠ builder) → referral attribution (reward gated) →
lead-to-buyer metric (single dot, unjudged).

Branch: eager window closes with no buy → trial baseline/proof/Keep
Your Plan → expiry → completer price gated → segmented winback
(no discount, copy gated).

Open decisions stay gated/null in their owning slice and are reported
as seams: starter shape/placement, founder eligibility, trial completer
price, referral reward, deliverability, claim mechanics (the guarantee
claim is a labelled fixture event proving credit wiring only),
template content/price, persistence adapter (database decision gated;
in-memory contract only), account sign-in provider, last-time display
(proposed), content/copy (later phase). Synthetic fixtures (person,
scores, catalog, template config, trial starter amount, account ids)
are labelled in `config.mjs` / stage receipts; the fixture template
config is never real content, price, or proof, and its completer
receipt grants nothing. No sends, charges, database, network, or live
site; nothing in the site imports Stan.

Tests: `node --test stan/journey/journey.test.mjs
stan/journey/journey-templates.test.mjs` (27/27 after checker fixes).
Visual: `preview/index.html` generated from the view-model + receipts
by `preview/generate.mjs` (no hand-mirrored copy); full-page captures
at 390/768/1280/1920 via `preview/capture.mjs` (5 screens × 4 sizes),
pixel-inspected.

Derived owner-lens audit (builder-side, not a quote, not approval):
Round 1 findings fixed — credit replay/apply now gated on actual
issuance (a denied guarantee can never issue/apply/replay credit),
non-boolean access coerces to unknown instead of throwing or granting,
progress appends recorded in the append receipts, fixture durations
read from template config instead of literals. Independent-checker
findings then fixed: persistence grants/credit issue/apply/replay
require strict boolean true receipts (truthy non-booleans grant and
issue nothing, skipped reasons recorded), real vs fixture append
receipts separated and stage-labelled with fixture progress in actual
log order, and the account screen relabelled in-memory preview only
(no device-storage or sync claim). Not claimed perfect; independent
checker re-audits.
