// Email-tracking core — PLAN-021. Pure logic only: no DB, no env, no
// imports beyond node:crypto and the config. Every rule the plan
// states as a decision lives here as a function with a test, so the
// DB writers in store.ts stay thin and the verdicts are provable
// without a database.

import { createHmac, timingSafeEqual } from "node:crypto";
import {
  EMAIL_TRACKING_CONFIG as C,
  type PieceClass,
  type ProviderEventType,
} from "./config.ts";

// ---------------------------------------------------------------------------
// ET-1 — Svix signature verification (Resend signs webhooks with Svix)
// ---------------------------------------------------------------------------

// Svix: the signed content is `${id}.${timestamp}.${body}`; the key
// is the base64 part of the `whsec_…` secret; signatures arrive in
// the `svix-signature` header as space-separated `v1,<base64>` pairs.
export function verifySvixSignature(args: {
  secret: string;
  msgId: string;
  timestamp: string;
  signatureHeader: string;
  rawBody: string;
  nowSeconds: number;
}): boolean {
  const ts = Number(args.timestamp);
  if (!Number.isFinite(ts)) return false;
  if (
    Math.abs(args.nowSeconds - ts) >
    C.webhook_timestamp_tolerance_seconds
  ) {
    return false; // replay window — rejected like a forgery
  }
  let key: Buffer;
  try {
    key = Buffer.from(args.secret.replace(/^whsec_/, ""), "base64");
  } catch {
    return false;
  }
  if (key.length === 0) return false;
  const expected = createHmac("sha256", key)
    .update(`${args.msgId}.${args.timestamp}.${args.rawBody}`)
    .digest();
  for (const part of args.signatureHeader.split(" ")) {
    const [version, sig] = part.split(",");
    if (version !== "v1" || !sig) continue;
    let candidate: Buffer;
    try {
      candidate = Buffer.from(sig, "base64");
    } catch {
      continue;
    }
    if (
      candidate.length === expected.length &&
      timingSafeEqual(candidate, expected)
    ) {
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// ET-1 — event classification + reconciliation
// ---------------------------------------------------------------------------

export interface ProviderEvent {
  providerMessageId: string;
  eventType: ProviderEventType;
  occurredAt: string; // ISO timestamp from the provider
}

// An authenticated event that matches no send row is QUARANTINED:
// recorded with minimised fields, counted in reconciliation, and it
// never drives a suppression action (PLAN-021 §3 ET-1).
export function classifyProviderEvent(
  event: ProviderEvent,
  sendExists: boolean
): "joined" | "quarantined" {
  return sendExists ? "joined" : "quarantined";
}

// Only a joined complaint may suppress. A quarantined complaint is
// evidence about our records, not about a person.
export function eventMaySuppress(
  event: ProviderEvent,
  state: "joined" | "quarantined"
): boolean {
  return state === "joined" && event.eventType === "complained";
}

// Reconciliation (PLAN-021 §3 ET-1): provider counts vs joined rows.
// Any type where joined < provider reads NOT MEASURED — missing
// events are a gap in our records, never a zero.
export function reconcileEvents(
  providerCounts: Record<string, number>,
  joinedCounts: Record<string, number>,
  quarantinedCounts: Record<string, number>
): Array<{
  eventType: string;
  provider: number;
  joined: number;
  quarantined: number;
  state: "measured" | "not measured";
}> {
  const types = new Set([
    ...Object.keys(providerCounts),
    ...Object.keys(joinedCounts),
    ...Object.keys(quarantinedCounts),
  ]);
  return [...types].sort().map((eventType) => {
    const provider = providerCounts[eventType] ?? 0;
    const joined = joinedCounts[eventType] ?? 0;
    const quarantined = quarantinedCounts[eventType] ?? 0;
    return {
      eventType,
      provider,
      joined,
      quarantined,
      state:
        joined + quarantined >= provider
          ? ("measured" as const)
          : ("not measured" as const),
    };
  });
}

// ---------------------------------------------------------------------------
// PLAN-020 §9.1 item 9 — the complaint circuit breaker
// ---------------------------------------------------------------------------

export interface BreakerRead {
  tripped: boolean;
  earlyWarning: boolean;
  reason: string | null;
}

// Per-send read. Complaints: any single complaint in a small cell
// trips the human read; at/above the cell floor the rate rules apply
// to both metrics.
export function breakerForSend(args: {
  recipients: number;
  complaints: number;
  bounces: number;
}): BreakerRead {
  const { recipients, complaints, bounces } = args;
  if (recipients <= 0) {
    return { tripped: false, earlyWarning: false, reason: null };
  }
  const complaintPct = (complaints / recipients) * 100;
  const bouncePct = (bounces / recipients) * 100;
  if (complaintPct > C.breaker_complaint_cap_pct) {
    return {
      tripped: true,
      earlyWarning: true,
      reason: `complaint rate ${complaintPct.toFixed(3)}% over the ${C.breaker_complaint_cap_pct}% cap`,
    };
  }
  if (
    recipients >= C.breaker_min_cell_for_bounce_read &&
    bouncePct > C.breaker_bounce_cap_pct
  ) {
    return {
      tripped: true,
      earlyWarning: true,
      reason: `bounce rate ${bouncePct.toFixed(2)}% over the ${C.breaker_bounce_cap_pct}% cap`,
    };
  }
  const warnAt = C.breaker_early_warning_fraction;
  if (
    complaintPct > C.breaker_complaint_cap_pct * warnAt ||
    (recipients >= C.breaker_min_cell_for_bounce_read &&
      bouncePct > C.breaker_bounce_cap_pct * warnAt) ||
    (recipients < C.breaker_min_cell_for_bounce_read && complaints > 0)
  ) {
    return {
      tripped: false,
      earlyWarning: true,
      reason: "early warning — half-cap threshold crossed; human read before the next send",
    };
  }
  return { tripped: false, earlyWarning: false, reason: null };
}

// ---------------------------------------------------------------------------
// ET-3 — the piece-class rule (PLAN-021 §2 T3)
// ---------------------------------------------------------------------------

export function trackingWrapFor(pieceClass: PieceClass): {
  sendLog: true;
  pixel: boolean;
  perLinkRedirect: boolean;
} {
  // Every piece is send-logged. Only marketing pieces are tracked —
  // a pixel on a class-cancelled notice is surveillance, not
  // measurement, and this plan forbids it by construction.
  return pieceClass === "marketing"
    ? { sendLog: true, pixel: true, perLinkRedirect: true }
    : { sendLog: true, pixel: false, perLinkRedirect: false };
}

// ---------------------------------------------------------------------------
// ET-9 — suppression decision (one registry, lane-scoped effect)
// ---------------------------------------------------------------------------

export type SuppressionScope = "marketing" | "learning" | "all_sends";

export interface SuppressionDecision {
  allowed: boolean;
  reason: string;
}

// The three states ET-9's test must prove, as one function:
//  (1) marketing-suppressed → marketing refused;
//  (2) unsuppressed → allowed;
//  (3) registry unreachable → marketing BLOCKED (fail-closed), while
//      a transactional/safety message to a marketing-suppressed
//      address is still DELIVERED (suppression can never stop a
//      class-cancelled notice). Only an all_sends (complaint/legal)
//      entry stops transactional/safety mail.
export function decideSuppression(args: {
  pieceClass: PieceClass;
  activeScopes: SuppressionScope[]; // scopes active for this address
  registryReachable: boolean;
}): SuppressionDecision {
  const { pieceClass, activeScopes, registryReachable } = args;
  if (pieceClass === "marketing") {
    if (!registryReachable) {
      return {
        allowed: false,
        reason: "registry unreachable — marketing sends fail closed",
      };
    }
    if (
      activeScopes.includes("marketing") ||
      activeScopes.includes("all_sends")
    ) {
      return {
        allowed: false,
        reason: "address is suppressed for marketing",
      };
    }
    return { allowed: true, reason: "not suppressed" };
  }
  // transactional / safety
  if (activeScopes.includes("all_sends")) {
    return {
      allowed: false,
      reason: "all-sends suppression (complaint/legal) applies",
    };
  }
  return {
    allowed: true,
    reason: "transactional/safety mail is exempt from marketing suppression",
  };
}

// Learning asks carry their own scope (PLAN-015 §6.9a): a marketing
// opt-out does not suppress a learning ask, and vice versa.
export function decideLearningAsk(args: {
  activeScopes: SuppressionScope[];
  registryReachable: boolean;
}): SuppressionDecision {
  if (!args.registryReachable) {
    return {
      allowed: false,
      reason: "registry unreachable — learning asks fail closed",
    };
  }
  if (
    args.activeScopes.includes("learning") ||
    args.activeScopes.includes("all_sends")
  ) {
    return { allowed: false, reason: "address is suppressed for learning asks" };
  }
  return { allowed: true, reason: "not suppressed for learning asks" };
}

// ---------------------------------------------------------------------------
// ET-5 — the third-party carry fence (PLAN-002 §3.4)
// ---------------------------------------------------------------------------

const conditionSourceRe = new RegExp(
  C.third_party_condition_source_pattern
);

// Returns a copy of a third-party payload with everything the fence
// withholds removed: forbidden keys at any depth, and any value that
// is a condition-magnet source. First-party records keep everything;
// this runs only on payloads leaving for a third party.
export function scrubThirdPartyPayload<T>(payload: T): T {
  if (Array.isArray(payload)) {
    return payload.map((v) => scrubThirdPartyPayload(v)) as T;
  }
  if (payload && typeof payload === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(payload as Record<string, unknown>)) {
      if ((C.third_party_forbidden_keys as readonly string[]).includes(k)) {
        continue;
      }
      if (typeof v === "string" && conditionSourceRe.test(v)) {
        continue;
      }
      out[k] = scrubThirdPartyPayload(v);
    }
    return out as T;
  }
  return payload;
}

// ---------------------------------------------------------------------------
// ET-5b — purchase attribution (PLAN-002's rule: window + identity key)
// ---------------------------------------------------------------------------

export interface SendCandidate {
  sendId: number;
  pieceId: string | null;
  email: string;
  sentAt: string; // ISO
}

export function attributePurchase(args: {
  purchaseEmail: string;
  purchasedAt: string; // ISO
  candidates: SendCandidate[];
}): { sendId: number; pieceId: string | null } | null {
  const email = args.purchaseEmail.trim().toLowerCase();
  const purchasedAt = Date.parse(args.purchasedAt);
  const windowMs = C.attribution_window_days * 24 * 60 * 60 * 1000;
  const inWindow = args.candidates
    .filter((s) => s.email.trim().toLowerCase() === email)
    .filter((s) => {
      const sentAt = Date.parse(s.sentAt);
      return sentAt <= purchasedAt && purchasedAt - sentAt <= windowMs;
    })
    .sort((a, b) => Date.parse(b.sentAt) - Date.parse(a.sentAt));
  if (inWindow.length === 0) return null; // unattributed — never force-matched
  return { sendId: inWindow[0].sendId, pieceId: inWindow[0].pieceId };
}

// ---------------------------------------------------------------------------
// ET-7 — survey join guard (PLAN-021 §2 T6: the anonymity carve-out)
// ---------------------------------------------------------------------------

export function validateSurveyJoin(args: {
  anonymous: boolean;
  sendId: number | null;
  batchId: string | null;
  batchSize: number | null;
}): { ok: true } | { ok: false; reason: string } {
  if (args.anonymous) {
    if (args.sendId !== null) {
      return {
        ok: false,
        reason:
          "anonymous instrument: a response may never carry a per-recipient send ID",
      };
    }
    if (!args.batchId) {
      return {
        ok: false,
        reason: "anonymous instrument: a cohort batch ID is required",
      };
    }
    if (
      args.batchSize === null ||
      args.batchSize < C.survey_anonymous_batch_floor
    ) {
      return {
        ok: false,
        reason: `anonymous instrument: batch under the floor of ${C.survey_anonymous_batch_floor} — merge into a larger cohort or withhold the join`,
      };
    }
    return { ok: true };
  }
  if (args.sendId === null) {
    return {
      ok: false,
      reason: "identified instrument: the carrying send ID is required",
    };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// ET-6 — Smart Button outcome join (claim → click → completion, per variant)
// ---------------------------------------------------------------------------

export interface ButtonStageRow {
  jobId: string;
  variantId: string;
  stage: "claimed" | "clicked" | "completed";
}

export function joinButtonOutcomes(
  rows: ButtonStageRow[]
): Array<{
  jobId: string;
  variantId: string;
  claimed: number;
  clicked: number;
  completed: number;
  clickRate: number | null;
  completionRate: number | null;
}> {
  const byKey = new Map<string, { jobId: string; variantId: string; rows: ButtonStageRow[] }>();
  for (const r of rows) {
    const key = `${r.jobId}::${r.variantId}`;
    const entry = byKey.get(key) ?? { jobId: r.jobId, variantId: r.variantId, rows: [] };
    entry.rows.push(r);
    byKey.set(key, entry);
  }
  return [...byKey.values()]
    .map(({ jobId, variantId, rows: rs }) => {
      const claimed = rs.filter((r) => r.stage === "claimed").length;
      const clicked = rs.filter((r) => r.stage === "clicked").length;
      const completed = rs.filter((r) => r.stage === "completed").length;
      return {
        jobId,
        variantId,
        claimed,
        clicked,
        completed,
        clickRate: claimed > 0 ? clicked / claimed : null,
        completionRate: claimed > 0 ? completed / claimed : null,
      };
    })
    .sort((a, b) => a.jobId.localeCompare(b.jobId) || a.variantId.localeCompare(b.variantId));
}

// ---------------------------------------------------------------------------
// ET-11b — cold-lane source verdicts (PLAN-020 §5.7 + §6.3)
// ---------------------------------------------------------------------------

export interface ColdSourceStats {
  sourceId: string;
  sent: number;
  bounced: number;
  complained: number;
  replies: number;
  optIns: number;
  optInsByPartner: Record<string, number>;
}

export function coldSourceVerdict(
  stats: ColdSourceStats,
  lane: "b2b" | "consumer_sample"
): {
  sourceId: string;
  bouncePct: number | null;
  complaintPct: number | null;
  replyRate: number | null;
  optIns: number;
  optInsByPartner: Record<string, number>;
  verdict: "pass" | "fail" | "stop" | "insufficient data";
  reason: string;
} {
  const pct = (n: number) =>
    stats.sent > 0 ? (n / stats.sent) * 100 : null;
  const bouncePct = pct(stats.bounced);
  const complaintPct = pct(stats.complained);
  const base = {
    sourceId: stats.sourceId,
    bouncePct,
    complaintPct,
    replyRate: stats.sent > 0 ? stats.replies / stats.sent : null,
    optIns: stats.optIns,
    optInsByPartner: stats.optInsByPartner,
  };
  if (stats.sent === 0) {
    return { ...base, verdict: "insufficient data", reason: "no sends recorded" };
  }
  if (lane === "consumer_sample") {
    if (
      complaintPct !== null &&
      complaintPct > C.cold_consumer_sample_complaint_stop_pct
    ) {
      return {
        ...base,
        verdict: "stop",
        reason: `complaint rate ${complaintPct.toFixed(2)}% over the ${C.cold_consumer_sample_complaint_stop_pct}% mid-sample stop`,
      };
    }
    if (
      bouncePct !== null &&
      bouncePct > C.cold_consumer_sample_bounce_kill_pct
    ) {
      return {
        ...base,
        verdict: "fail",
        reason: `bounce rate ${bouncePct.toFixed(2)}% over the ${C.cold_consumer_sample_bounce_kill_pct}% verified-sample kill`,
      };
    }
  } else if (
    bouncePct !== null &&
    bouncePct > C.cold_b2b_source_bounce_fail_pct
  ) {
    return {
      ...base,
      verdict: "fail",
      reason: `bounce rate ${bouncePct.toFixed(2)}% over the ${C.cold_b2b_source_bounce_fail_pct}% source-fail floor (PLAN-020 §5.7)`,
    };
  }
  return { ...base, verdict: "pass", reason: "inside every floor" };
}

// The cost-per-opt-in comparison (PLAN-020 §6.3): the consumer cold
// channel loses to the Meta test when its fully loaded cost per
// opt-in exceeds the configured multiple of Meta's.
export function coldLosesToMeta(args: {
  coldCostPerOptInCents: number | null;
  metaCostPerOptInCents: number | null;
}): boolean | null {
  if (args.coldCostPerOptInCents === null || args.metaCostPerOptInCents === null) {
    return null; // unmeasured denominator — no verdict dressed as one
  }
  return (
    args.coldCostPerOptInCents >
    args.metaCostPerOptInCents * C.cold_consumer_cost_per_optin_lose_multiple
  );
}

// ---------------------------------------------------------------------------
// ET-10 — cost per buyer (first-party half)
// ---------------------------------------------------------------------------

export function costPerBuyer(
  spendRows: Array<{ channel: string; spendCents: number }>,
  buyersByChannel: Record<string, number>
): Array<{
  channel: string;
  spendCents: number;
  buyers: number;
  costPerBuyerCents: number | null;
}> {
  const spend = new Map<string, number>();
  for (const r of spendRows) {
    spend.set(r.channel, (spend.get(r.channel) ?? 0) + r.spendCents);
  }
  const channels = new Set([...spend.keys(), ...Object.keys(buyersByChannel)]);
  return [...channels].sort().map((channel) => {
    const spendCents = spend.get(channel) ?? 0;
    const buyers = buyersByChannel[channel] ?? 0;
    return {
      channel,
      spendCents,
      buyers,
      // No buyers = not measured, never a zero dressed as a fact.
      costPerBuyerCents: buyers > 0 ? Math.round(spendCents / buyers) : null,
    };
  });
}
