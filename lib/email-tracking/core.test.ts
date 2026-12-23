// Tests for lib/email-tracking/core.ts — PLAN-021's build halves.
// Node's built-in runner: node --test lib/email-tracking/core.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  attributePurchase,
  breakerForSend,
  classifyProviderEvent,
  coldLosesToMeta,
  coldSourceVerdict,
  costPerBuyer,
  decideLearningAsk,
  decideSuppression,
  eventMaySuppress,
  joinButtonOutcomes,
  reconcileEvents,
  scrubThirdPartyPayload,
  trackingWrapFor,
  validateSurveyJoin,
  verifySvixSignature,
} from "./core.ts";

// --- ET-1: Svix verification ----------------------------------------------
const SECRET =
  "whsec_" + Buffer.from("test-signing-key-32-bytes-long!!").toString("base64");
function sign(id: string, ts: string, body: string): string {
  const key = Buffer.from(SECRET.replace(/^whsec_/, ""), "base64");
  const sig = createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest("base64");
  return `v1,${sig}`;
}
const NOW = 1_800_000_000;

test("ET-1: a correctly signed payload verifies", () => {
  const body = JSON.stringify({ type: "email.delivered" });
  const ts = String(NOW);
  assert.equal(
    verifySvixSignature({
      secret: SECRET, msgId: "msg_1", timestamp: ts,
      signatureHeader: sign("msg_1", ts, body), rawBody: body, nowSeconds: NOW,
    }),
    true
  );
});

test("ET-1: a forged payload is rejected", () => {
  const body = JSON.stringify({ type: "email.complained" });
  const ts = String(NOW);
  assert.equal(
    verifySvixSignature({
      secret: SECRET, msgId: "msg_1", timestamp: ts,
      signatureHeader: "v1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
      rawBody: body, nowSeconds: NOW,
    }),
    false
  );
  // and a signature over a different body does not verify this body
  assert.equal(
    verifySvixSignature({
      secret: SECRET, msgId: "msg_1", timestamp: ts,
      signatureHeader: sign("msg_1", ts, "{}"), rawBody: body, nowSeconds: NOW,
    }),
    false
  );
});

test("ET-1: a stale timestamp is rejected as a replay", () => {
  const body = "{}";
  const ts = String(NOW - 3600);
  assert.equal(
    verifySvixSignature({
      secret: SECRET, msgId: "msg_1", timestamp: ts,
      signatureHeader: sign("msg_1", ts, body), rawBody: body, nowSeconds: NOW,
    }),
    false
  );
});

test("ET-1: unknown message ID quarantines; quarantined complaints never suppress", () => {
  const ev = { providerMessageId: "m-x", eventType: "complained" as const, occurredAt: "2026-12-22T00:00:00Z" };
  assert.equal(classifyProviderEvent(ev, false), "quarantined");
  assert.equal(classifyProviderEvent(ev, true), "joined");
  assert.equal(eventMaySuppress(ev, "quarantined"), false);
  assert.equal(eventMaySuppress(ev, "joined"), true);
  assert.equal(eventMaySuppress({ ...ev, eventType: "delivered" as const }, "joined"), false);
});

test("ET-1: reconciliation reads missing events as not measured, never zero", () => {
  const rows = reconcileEvents(
    { delivered: 10, bounced: 2 },
    { delivered: 9 },
    { delivered: 0, bounced: 2 }
  );
  const delivered = rows.find((r) => r.eventType === "delivered")!;
  const bounced = rows.find((r) => r.eventType === "bounced")!;
  assert.equal(delivered.state, "not measured"); // 9 joined of 10 sent
  assert.equal(bounced.state, "measured"); // 2 quarantined of 2 — accounted for
});

// --- Circuit breaker --------------------------------------------------------
test("breaker: a single complaint in a small cell triggers the human read", () => {
  const r = breakerForSend({ recipients: 50, complaints: 1, bounces: 0 });
  assert.equal(r.earlyWarning, true);
});

test("breaker: complaint rate over the cap trips the halt", () => {
  const r = breakerForSend({ recipients: 10000, complaints: 9, bounces: 0 });
  assert.equal(r.tripped, true); // 0.09% > 0.08%
});

test("breaker: a clean send reads clean", () => {
  const r = breakerForSend({ recipients: 500, complaints: 0, bounces: 5 });
  assert.equal(r.tripped, false);
  assert.equal(r.earlyWarning, false);
});

// --- ET-3: piece-class rule --------------------------------------------------
test("ET-3: marketing wraps fully; transactional and safety never carry a pixel", () => {
  assert.deepEqual(trackingWrapFor("marketing"), {
    sendLog: true, pixel: true, perLinkRedirect: true,
  });
  for (const cls of ["transactional", "safety"] as const) {
    const wrap = trackingWrapFor(cls);
    assert.equal(wrap.sendLog, true);
    assert.equal(wrap.pixel, false);
    assert.equal(wrap.perLinkRedirect, false);
  }
});

// --- ET-9: suppression three states ------------------------------------------
test("ET-9 state 1: a marketing-suppressed address is refused marketing", () => {
  const d = decideSuppression({
    pieceClass: "marketing", activeScopes: ["marketing"], registryReachable: true,
  });
  assert.equal(d.allowed, false);
});

test("ET-9 state 2: an unsuppressed address is allowed", () => {
  const d = decideSuppression({
    pieceClass: "marketing", activeScopes: [], registryReachable: true,
  });
  assert.equal(d.allowed, true);
});

test("ET-9 state 3: registry unreachable blocks marketing, never a safety message", () => {
  const blocked = decideSuppression({
    pieceClass: "marketing", activeScopes: [], registryReachable: false,
  });
  assert.equal(blocked.allowed, false);
  const safety = decideSuppression({
    pieceClass: "safety", activeScopes: ["marketing"], registryReachable: false,
  });
  assert.equal(safety.allowed, true); // class-cancelled notice still delivers
  const allSends = decideSuppression({
    pieceClass: "safety", activeScopes: ["all_sends"], registryReachable: true,
  });
  assert.equal(allSends.allowed, false); // only complaint/legal stops safety mail
});

test("ET-9: learning asks carry their own scope", () => {
  assert.equal(
    decideLearningAsk({ activeScopes: ["marketing"], registryReachable: true }).allowed,
    true
  );
  assert.equal(
    decideLearningAsk({ activeScopes: ["learning"], registryReachable: true }).allowed,
    false
  );
});

// --- ET-5: third-party fence ---------------------------------------------------
test("ET-5: magnet_id and condition sources never leave in a third-party payload", () => {
  const scrubbed = scrubThirdPartyPayload({
    email: "a@example.com",
    magnet_id: "knee-guide",
    source: "niche-knee-pain",
    nested: { magnet_id: "x", keep: "guide" },
    list: [{ source: "niche-bone-density" }, { source: "guide" }],
  }) as Record<string, unknown>;
  assert.equal("magnet_id" in scrubbed, false);
  assert.equal("source" in scrubbed, false);
  assert.deepEqual(scrubbed.nested, { keep: "guide" });
  assert.deepEqual(scrubbed.list, [{}, { source: "guide" }]);
  assert.equal(scrubbed.email, "a@example.com");
});

// --- ET-5b: attribution ---------------------------------------------------------
test("ET-5b: the most recent in-window send wins; outside the window is unattributed", () => {
  const candidates = [
    { sendId: 1, pieceId: "guide-day-1", email: "a@example.com", sentAt: "2026-12-01T00:00:00Z" },
    { sendId: 2, pieceId: "weekly-12", email: "a@example.com", sentAt: "2026-12-20T00:00:00Z" },
    { sendId: 3, pieceId: "other", email: "b@example.com", sentAt: "2026-12-21T00:00:00Z" },
  ];
  const hit = attributePurchase({
    purchaseEmail: "A@Example.com", purchasedAt: "2026-12-22T00:00:00Z", candidates,
  });
  assert.deepEqual(hit, { sendId: 2, pieceId: "weekly-12" });
  const miss = attributePurchase({
    purchaseEmail: "a@example.com", purchasedAt: "2027-03-01T00:00:00Z", candidates,
  });
  assert.equal(miss, null); // never force-matched
});

// --- ET-7: anonymity guard -------------------------------------------------------
test("ET-7: anonymous responses cannot carry a send ID and need a batch at the floor", () => {
  assert.equal(
    validateSurveyJoin({ anonymous: true, sendId: 7, batchId: "b1", batchSize: 30 }).ok,
    false
  );
  const subFloor = validateSurveyJoin({
    anonymous: true, sendId: null, batchId: "b1", batchSize: 3,
  });
  assert.equal(subFloor.ok, false); // sub-floor batch cannot be joined or read
  assert.equal(
    validateSurveyJoin({ anonymous: true, sendId: null, batchId: "b1", batchSize: 5 }).ok,
    true
  );
  assert.equal(
    validateSurveyJoin({ anonymous: false, sendId: null, batchId: null, batchSize: null }).ok,
    false
  );
  assert.equal(
    validateSurveyJoin({ anonymous: false, sendId: 7, batchId: null, batchSize: null }).ok,
    true
  );
});

// --- ET-6: button join -------------------------------------------------------------
test("ET-6: outcomes join per variant with rates", () => {
  const rows = [
    ...Array.from({ length: 10 }, () => ({ jobId: "refill", variantId: "a", stage: "claimed" as const })),
    ...Array.from({ length: 4 }, () => ({ jobId: "refill", variantId: "a", stage: "clicked" as const })),
    ...Array.from({ length: 2 }, () => ({ jobId: "refill", variantId: "a", stage: "completed" as const })),
    ...Array.from({ length: 5 }, () => ({ jobId: "refill", variantId: "b", stage: "claimed" as const })),
    ...Array.from({ length: 5 }, () => ({ jobId: "refill", variantId: "b", stage: "clicked" as const })),
  ];
  const joined = joinButtonOutcomes(rows);
  const a = joined.find((j) => j.variantId === "a")!;
  const b = joined.find((j) => j.variantId === "b")!;
  assert.equal(a.clickRate, 0.4);
  assert.equal(a.completionRate, 0.2);
  assert.equal(b.clickRate, 1);
  assert.equal(b.completionRate, 0);
});

// --- ET-11b: cold verdicts -----------------------------------------------------------
test("ET-11b: B2B source over the 2% bounce floor fails; inside passes", () => {
  const fail = coldSourceVerdict(
    { sourceId: "s1", sent: 300, bounced: 9, complained: 0, replies: 12, optIns: 3, optInsByPartner: {} },
    "b2b"
  );
  assert.equal(fail.verdict, "fail"); // 3% > 2%
  const pass = coldSourceVerdict(
    { sourceId: "s2", sent: 300, bounced: 3, complained: 0, replies: 12, optIns: 3, optInsByPartner: { p1: 3 } },
    "b2b"
  );
  assert.equal(pass.verdict, "pass");
  assert.deepEqual(pass.optInsByPartner, { p1: 3 }); // per-partner opt-ins carried
});

test("ET-11b: consumer sample complaint over 0.3% stops mid-sample", () => {
  const stop = coldSourceVerdict(
    { sourceId: "s3", sent: 400, bounced: 4, complained: 2, replies: 1, optIns: 1, optInsByPartner: {} },
    "consumer_sample"
  );
  assert.equal(stop.verdict, "stop"); // 0.5% > 0.3%
});

test("ET-11b: cost-per-opt-in comparison needs both denominators", () => {
  assert.equal(coldLosesToMeta({ coldCostPerOptInCents: 5000, metaCostPerOptInCents: 1000 }), true);
  assert.equal(coldLosesToMeta({ coldCostPerOptInCents: 2000, metaCostPerOptInCents: 1000 }), false);
  assert.equal(coldLosesToMeta({ coldCostPerOptInCents: 5000, metaCostPerOptInCents: null }), null);
});

// --- ET-10: cost per buyer --------------------------------------------------------------
test("ET-10: no buyers reads as not measured (null), never zero", () => {
  const rows = costPerBuyer(
    [{ channel: "meta", spendCents: 10000 }, { channel: "cold", spendCents: 5000 }],
    { meta: 4 }
  );
  const meta = rows.find((r) => r.channel === "meta")!;
  const cold = rows.find((r) => r.channel === "cold")!;
  assert.equal(meta.costPerBuyerCents, 2500);
  assert.equal(cold.costPerBuyerCents, null);
});
