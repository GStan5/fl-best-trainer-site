// Tests for lib/email-tracking/store.ts — PLAN-021 build halves
// against a fake sql tag (no database): the writers' decisions and
// the records they would write are the proof.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  chainRead,
  checkSuppression,
  dispatchClassLanePiece,
  importColdFiringRecords,
  recordProviderEvent,
  recordPurchaseAttribution,
  recordSurveyResponse,
} from "./store.ts";
import type { SqlTag } from "../newsletter.ts";

// The newsletter path signs its click/pixel tokens with this secret
// (lib/newsletter.ts eventSecret) — the fixtures need it set.
process.env.NEXTAUTH_SECRET = process.env.NEXTAUTH_SECRET ?? "fixture-secret";

// A fake neon tag: records every statement, answers SELECTs through
// the test's handler.
function fakeSql(
  handler: (text: string, values: unknown[]) => unknown[] = () => []
): { sql: SqlTag; calls: Array<{ text: string; values: unknown[] }> } {
  const calls: Array<{ text: string; values: unknown[] }> = [];
  const sql = (async (
    strings: TemplateStringsArray,
    ...values: unknown[]
  ) => {
    const text = strings.join(" ? ");
    calls.push({ text, values });
    return handler(text, values);
  }) as unknown as SqlTag;
  return { sql, calls };
}

const inserts = (
  calls: Array<{ text: string; values: unknown[] }>,
  table: string
) => calls.filter((c) => c.text.includes(`INSERT INTO ${table}`));

// --- ET-3: fixture pieces -------------------------------------------------
test("ET-3: a fixture marketing piece sends wrapped — pixel, redirect, send log", async () => {
  const { sql, calls } = fakeSql();
  let sentHtml = "";
  const res = await dispatchClassLanePiece(
    sql,
    {
      pieceId: "AE-fixture-marketing",
      pieceClass: "marketing",
      to: "client@example.com",
      subject: "Fixture",
      html: `<p><a href="https://www.flbesttrainer.com/classes">Book</a></p>`,
      campaign: "ae-fixture",
    },
    async (opts) => {
      sentHtml = opts.html;
    }
  );
  assert.equal(res.sent, true);
  assert.ok(sentHtml.includes("/api/email-pixel"), "pixel present");
  assert.ok(sentHtml.includes("/r/"), "per-link redirect present");
  assert.equal(inserts(calls, "email_sends").length, 1, "send log written");
});

test("ET-3: a fixture factual message sends with the send log only — the negative record", async () => {
  const { sql, calls } = fakeSql();
  let sentHtml = "";
  const html = `<p>Your class tomorrow is cancelled.</p>`;
  const res = await dispatchClassLanePiece(
    sql,
    {
      pieceId: "AE-fixture-factual",
      pieceClass: "safety",
      to: "client@example.com",
      subject: "Class cancelled",
      html,
      campaign: "ae-fixture",
    },
    async (opts) => {
      sentHtml = opts.html;
    }
  );
  assert.equal(res.sent, true);
  assert.equal(sentHtml, html, "html untouched — no pixel, no redirect");
  assert.equal(inserts(calls, "email_sends").length, 1, "send log still written");
});

// --- ET-9: three states through the registry -------------------------------
test("ET-9: suppressed refused, unsuppressed allowed, unreachable blocks marketing only", async () => {
  const suppressed = fakeSql((text) =>
    text.includes("suppression_registry") ? [{ scope: "marketing" }] : []
  );
  assert.equal(
    (await checkSuppression(suppressed.sql, "a@example.com", "marketing")).allowed,
    false
  );
  assert.equal(
    (await checkSuppression(suppressed.sql, "a@example.com", "safety")).allowed,
    true,
    "a marketing suppression never stops a safety message"
  );
  const open = fakeSql();
  assert.equal(
    (await checkSuppression(open.sql, "a@example.com", "marketing")).allowed,
    true
  );
  const down = fakeSql(() => {
    throw new Error("db down");
  });
  assert.equal(
    (await checkSuppression(down.sql, "a@example.com", "marketing")).allowed,
    false,
    "fail-closed for marketing"
  );
  assert.equal(
    (await checkSuppression(down.sql, "a@example.com", "safety")).allowed,
    true,
    "fail-closed never blocks a class-cancelled notice"
  );
});

// --- ET-1: event intake ------------------------------------------------------
test("ET-1: a joined complaint suppresses; an unknown message ID quarantines and suppresses nobody", async () => {
  const joined = fakeSql((text, values) => {
    if (text.includes("provider_message_id")) return [{ id: 42 }];
    if (text.includes("SELECT email FROM email_sends")) return [{ email: "a@example.com" }];
    return [];
  });
  const r1 = await recordProviderEvent(joined.sql, {
    providerMessageId: "m-1", eventType: "complained", occurredAt: "2026-12-22T00:00:00Z",
  });
  assert.equal(r1.state, "joined");
  assert.equal(r1.suppressed, true);
  const evInsert = inserts(joined.calls, "email_provider_events")[0];
  assert.ok(evInsert.values.includes("joined"));

  const unknown = fakeSql(() => []);
  const r2 = await recordProviderEvent(unknown.sql, {
    providerMessageId: "m-x", eventType: "complained", occurredAt: "2026-12-22T00:00:00Z",
  });
  assert.equal(r2.state, "quarantined");
  assert.equal(r2.suppressed, false);
  assert.equal(inserts(unknown.calls, "suppression_registry").length, 0);
});

// --- ET-5b: purchase attribution ----------------------------------------------
test("ET-5b: a settlement joins to its send; an unattributed one is recorded as unattributed", async () => {
  const withSend = fakeSql((text) =>
    text.includes("FROM email_sends")
      ? [{ id: 7, piece_id: "guide-day-3", email: "a@example.com", sent_at: "2026-12-20T00:00:00Z" }]
      : []
  );
  const hit = await recordPurchaseAttribution(withSend.sql, {
    ref: "pi_1", product: "starter", email: "a@example.com", purchasedAt: "2026-12-22T00:00:00Z",
  });
  assert.equal(hit.attributed, true);
  const row = inserts(withSend.calls, "purchase_attributions")[0];
  assert.ok(row.values.includes(7));

  const noSend = fakeSql(() => []);
  const miss = await recordPurchaseAttribution(noSend.sql, {
    ref: "pi_2", product: "starter", email: "a@example.com", purchasedAt: "2026-12-22T00:00:00Z",
  });
  assert.equal(miss.attributed, false);
  const missRow = inserts(noSend.calls, "purchase_attributions")[0];
  assert.ok(String(missRow.values[missRow.values.length - 1]).includes("never force-matched"));
});

// --- ET-7: survey store guard ----------------------------------------------------
test("ET-7: the store refuses an anonymous response carrying a send ID, and a sub-floor batch", async () => {
  const { sql } = fakeSql();
  await assert.rejects(
    recordSurveyResponse(sql, {
      instrumentId: "CL-01", anonymous: true, sendId: 5, batchId: "b1", batchSize: 30, answers: {},
    }),
    /never carry a per-recipient send ID/
  );
  await assert.rejects(
    recordSurveyResponse(sql, {
      instrumentId: "CL-01", anonymous: true, sendId: null, batchId: "b1", batchSize: 3, answers: {},
    }),
    /batch under the floor/
  );
  await recordSurveyResponse(sql, {
    instrumentId: "CL-01", anonymous: true, sendId: null, batchId: "b1", batchSize: 12,
    answers: { q1: "balance" },
  });
});

// --- ET-5: chain read ----------------------------------------------------------------
test("ET-5: the chain read names its missing links", async () => {
  const partial = fakeSql((text) => {
    if (text.includes("FROM email_sends")) return [{ id: 1 }];
    if (text.includes("FROM email_events")) return [{ id: 2 }];
    return [];
  });
  const read = await chainRead(partial.sql, "a@example.com", "guide-week");
  assert.equal(read.sendRow, true);
  assert.equal(read.click, true);
  assert.equal(read.signup, false);
  assert.deepEqual(read.missing, ["attributed signup"]);
});

// --- ET-11b: import + return leg -------------------------------------------------------
test("ET-11b: import is idempotent and a tool opt-out lands in the registry the same pass", async () => {
  // The fake tracks cold_firing_records counts per (source, recipient, status).
  const counts = new Map<string, number>();
  const { sql, calls } = fakeSql((text, values) => {
    if (text.includes("COUNT(*)") && text.includes("cold_firing_records")) {
      const key = values.slice(0, 4).join("|");
      return [{ n: counts.get(key) ?? 0 }];
    }
    if (text.includes("INSERT INTO cold_firing_records")) {
      // Model ON CONFLICT DO NOTHING: a duplicate key inserts nothing.
      const key = values.slice(0, 4).join("|");
      if (!counts.has(key)) counts.set(key, 1);
    }
    return [];
  });
  const records = [
    { sourceId: "apollo-fl", sequenceVersion: "v1", recipient: "ops@gym.example", status: "sent" as const },
    { sourceId: "apollo-fl", sequenceVersion: "v1", recipient: "ops@gym.example", status: "unsubscribed" as const },
  ];
  const first = await importColdFiringRecords(sql, records);
  assert.equal(first.inserted, 2);
  const second = await importColdFiringRecords(sql, records);
  assert.equal(second.inserted, 0, "re-import inserts nothing twice");
  assert.ok(
    inserts(calls, "suppression_registry").length >= 1,
    "the opt-out imported back into our registry"
  );
});
