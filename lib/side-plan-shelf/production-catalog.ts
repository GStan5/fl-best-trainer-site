// The shelf's PRODUCTION catalog (S-A9, G1 completion plan Stage 1).
//
// catalog.json, beside this module, is the shelf's production data source:
// the full 12-row side-plan catalog (synced 2026-12-18, extension fields
// included), loaded and validated through the same loader the tests use —
// validation fails closed at import, so a malformed catalog can never
// reach a surface. fixtures/catalog.fixture.json is a byte-identical copy
// the test suite reads; production-catalog.test.ts pins the identity so
// the two can never drift.
//
// Sellability is DERIVED from this data by the engine (§5.1.4): a row
// sells when its derived state is "available" and its maturity meets the
// Profile threshold. Rows whose own data parks or blocks them (recorded
// open items; the energy/mood rule) stay unsellable until their data
// changes — no flag in code overrides the data.

import { loadCatalog, type ShelfCatalog } from "./catalog";

// The catalog is REQUIRED, not read from disk: a __dirname-relative
// readFileSync resolves to the route's own server-bundle directory
// under Next (`.next/server/pages/api/catalog.json`) and throws
// ENOENT at import — proven live 2026-12-21 when the first API
// routes to import this module (quiz / find-your-number /
// get-started) 500'd on every call. A require is bundled by
// webpack for Next and resolved relative to the compiled file by
// the plain-tsc test runner (which copies catalog.json beside the
// output), so both runtimes see the same bytes.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const doc: unknown = require("./catalog.json");

export const PRODUCTION_CATALOG: ShelfCatalog = loadCatalog(doc);
