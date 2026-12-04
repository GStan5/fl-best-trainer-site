# Stan persistence + account UI (preview simulation only)

In-memory append-only event-log contract proof. No real database, network,
provider, or site imports; nothing in the site imports this slice. A real
persistence adapter later implements the same contract behind the gated
database decision; content/copy/sign-in provider are null seams (later).

Contract: profile isolation, idempotent append by eventId, optimistic
concurrency (expectedVersion), UTC Z-only timestamps, secret keys rejected,
credit never negative and never cash, ownership survives membership cancel,
JSON snapshot/restore with sequence/duplicate/tamper checks, deletion
tombstone (no resurrection, export reports deleted), offline queue flush
in order with conflicts surfaced not dropped.

Account view-model: overview (owned forever vs membership access, credit,
banked weeks), progress, sync state, privacy/export/delete. Preview HTML is
generated from the view-model (`preview/generate.mjs`), captured at
390/768/1280/1920 (`preview/capture.mjs <out-dir> <abs index.html path>`).

Tests: `node --test stan/persistence-account/persistence-account.test.mjs`

Erasure seam: deleted snapshots compact to created+deleted tombstone; a pre-deletion backup restoring live is inherent backup risk — deletion registry/erasure design owed at gated DB decision. Export/delete rows are view-model only in preview, not actions.
