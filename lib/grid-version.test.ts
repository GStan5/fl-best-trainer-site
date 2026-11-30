// Unit tests for Fix 7 — the grid_version stamp (2026-11-30).
// Pure functions + a fake sql tag, no DB. Run with: npm test
// (node --test). Node's built-in test runner + type stripping —
// no framework. The test script passes --import
// ./lib/test-hooks-register.mjs because lib/newsletter.ts imports
// its sibling modules extensionless (Next.js resolves those;
// Node's ESM loader needs the hook in lib/test-hooks.mjs).
//
// What is asserted:
//   - GRID_VERSION is the current grid version ("2", Build 10a).
//   - logEmailSend stamps that version on every send row by
//     default, and honours an explicit override.
//   - lib/grid-version-migration.sql defines the column (and is
//     marked BLOCKED — defined, NOT applied).
// The stamp code requires the migration to land first (see the
// comment on logEmailSend's gridVersion option) — these tests
// prove the code, not the column; the column is proved by the
// read-back query in the migration file at apply time.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GRID_VERSION } from "./ladder.ts";
import { logEmailSend, type SqlTag } from "./newsletter.ts";

// A fake neon sql tag: captures the template strings and the
// interpolated values instead of touching a database.
function captureSqlTag(captured: Array<{ strings: string[]; values: unknown[] }>): SqlTag {
  return async (strings: TemplateStringsArray, ...values: unknown[]) => {
    captured.push({ strings: [...strings], values });
    return [];
  };
}

test("GRID_VERSION is the current grid version (2, Build 10a)", () => {
  assert.equal(GRID_VERSION, "2");
});

test("logEmailSend stamps the current GRID_VERSION by default", async () => {
  const captured: Array<{ strings: string[]; values: unknown[] }> = [];
  await logEmailSend(captureSqlTag(captured), {
    email: "  Test@Example.com ",
    kind: "sequence-1",
    subject: "Welcome",
    status: "sent",
  });
  assert.equal(captured.length, 1);
  const { strings, values } = captured[0];
  const sqlText = strings.join("?");
  // The INSERT names the column…
  assert.match(sqlText, /INSERT INTO email_sends \([^)]*grid_version[^)]*\)/);
  // …and the stamped value is the current GRID_VERSION.
  assert.ok(values.includes("2"), `expected values to include "2", got ${JSON.stringify(values)}`);
  assert.equal(values[values.length - 1], GRID_VERSION);
  // The existing columns are untouched: email is normalized, the
  // channel default is still 'email'.
  assert.ok(values.includes("test@example.com"));
  assert.ok(values.includes("email"));
});

test("logEmailSend honours an explicit gridVersion override", async () => {
  const captured: Array<{ strings: string[]; values: unknown[] }> = [];
  await logEmailSend(captureSqlTag(captured), {
    email: "test@example.com",
    kind: "sequence-1",
    subject: "Welcome",
    status: "sent",
    gridVersion: "1",
  });
  assert.equal(captured.length, 1);
  assert.equal(captured[0].values[captured[0].values.length - 1], "1");
});

test("logEmailSend with no DB (sql null) does nothing and does not throw", async () => {
  await logEmailSend(null, {
    email: "test@example.com",
    kind: "sequence-1",
    subject: "Welcome",
    status: "sent",
  });
});

test("grid-version-migration.sql defines the column and is marked BLOCKED", () => {
  const sql = readFileSync(
    new URL("./grid-version-migration.sql", import.meta.url),
    "utf8"
  );
  // The definition itself.
  assert.match(sql, /ALTER TABLE email_sends/i);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS grid_version text/i);
  // Defined, NOT applied: the file must say so.
  assert.match(sql, /BLOCKED — DO NOT APPLY YET/);
  assert.match(sql, /DO NOT APPLY YET/);
  // The deploy-order warning: the stamp code requires the column.
  assert.match(sql, /REQUIRES this column/);
});
