# Stan journey integration (preview only)

One coherent simulated customer journey wiring the preview slices
together on branch `grim/stan-journey-integration`. The orchestrator
(`journey.mjs`) owns no prices, copy, content, or policy: it passes
each slice's receipts into the next.

Main path: angle-tagged discovery → referral first touch → guide
opt-in/delivery arbitration → eager-buyer offer resolution → checkout
priced from the resolver receipt → webhook-granted ownership +
membership (replay duplicate) → purchase facts back into email/referral
→ onboarding adaptation + PWA view-models → tracker baseline/12 complete
weeks/flat retest → money spine tenure + guarantee credit (both pay,
credit never cash) → side-plan match/completion (synthetic catalog
fixture) → Written Fix queue (checker ≠ builder) → referral attribution
(reward gated) → lead-to-buyer metric (single dot, unjudged).

Branch: eager window closes with no buy → trial baseline/proof/Keep
Your Plan → expiry → completer price gated → segmented winback
(no discount, copy gated).

Open decisions stay gated/null in their owning slice and are reported
as seams: starter shape, founder eligibility, trial completer price,
referral reward, deliverability, claim mechanics (the guarantee claim
is a labelled fixture event proving credit wiring only), content/copy
(later phase). Synthetic
fixtures (person, scores, catalog, template, trial starter amount) are
labelled in `config.mjs`; nothing is customer data, proof, or a price
claim. No sends, charges, persistence, database, network, or live site.

Tests: `node --test stan/journey/journey.test.mjs` (10/10 at build).
Visual: `preview/index.html` generated from the view-model + receipts
by `preview/generate.mjs` (no hand-mirrored copy); full-page captures
at 390/768/1280/1920 via `preview/capture.mjs` (3 screens × 4 sizes),
pixel-inspected.
