// Phase 4 — the quarterly promo as a resolver price state (winback design
// Part A, ADOPTED 2026-12-10). The calendar is config (config.ts), published
// at launch; in preview it surfaces in the admin/driver surface only.
// The promo never stacks, never beats an entitlement, and is never quoted
// to a person holding a better price (best-entitled-price rule, §A6).

import { PROMO_CALENDAR, PURCHASE_CONFIG as C, type PromoWindowConfig } from "./config";
import { getPerson, iso, ms, nextId } from "./spine";
import type { Person, Registry } from "./types";

export function activePromoWindow(now: number, calendar: PromoWindowConfig[] = PROMO_CALENDAR): PromoWindowConfig | null {
  return calendar.find((w) => now >= ms(w.opens_at) && now < ms(w.closes_at)) ?? null;
}

export function nextPromoWindow(now: number, calendar: PromoWindowConfig[] = PROMO_CALENDAR): PromoWindowConfig | null {
  return calendar.find((w) => ms(w.opens_at) > now) ?? null;
}

export function ownsFlagship(p: Person): boolean {
  return p.purchases.some((x) => x.refunded_at === null && x.ownership_ended_at === null);
}

/**
 * The five-part eligibility test (§A5), on the identity spine:
 * 1. never purchased Flagship; 2. first-week window lapsed unused;
 * 3. no armed lock inside its 48-hour return; 4. not a Starter completer;
 * 5. not mid-trial.
 */
export function promoEligibility(p: Person, now: number): { eligible: boolean; failed: string[] } {
  const failed: string[] = [];
  if (p.purchases.some((x) => x.refunded_at === null)) failed.push("already purchased Flagship");
  const windowLapsedUnused =
    !!p.window && now >= ms(p.window.closes_at) && p.window.consumed_at === null;
  if (!windowLapsedUnused) failed.push("first-week window has not lapsed unused");
  if (p.lock?.status === "return_open" && p.lock.return_closes_at && now < ms(p.lock.return_closes_at)) {
    failed.push("holds an armed lock inside its 48-hour return");
  }
  if (p.starter?.completed_at) failed.push("is a Starter completer holding the completer price");
  if (p.trial && !p.trial.completed_at) failed.push("is mid-trial");
  return { eligible: failed.length === 0, failed };
}

// ——— 30-day price protection (§A5.3) ———
// Anyone who bought the PACKAGE at LIST within `price_protection_days`
// before a window opens receives (list − promo) as membership credit,
// automatically. Credit, never cash (G71). Countable by the resolver
// BEFORE the window opens, so the cost is never a surprise.

export interface ProtectionCandidate {
  person_id: string;
  purchase_id: string;
  amount: number;
}

export function priceProtectionCandidates(r: Registry, w: PromoWindowConfig): ProtectionCandidate[] {
  const opens = ms(w.opens_at);
  const from = opens - C.price_protection_days * 24 * 3600_000;
  const out: ProtectionCandidate[] = [];
  for (const p of Object.values(r.persons)) {
    for (const buy of p.purchases) {
      if (
        buy.product_kind === "flagship_package" &&
        buy.door === "list" &&
        buy.refunded_at === null &&
        ms(buy.purchased_at) >= from &&
        ms(buy.purchased_at) < opens &&
        !p.credits.some((c) => c.type === "price_protection" && c.reason.includes(w.id))
      ) {
        out.push({ person_id: p.person_id, purchase_id: buy.purchase_id, amount: C.package_list_price - C.promo_package_price });
      }
    }
  }
  return out;
}

/** The pre-window report: how many credits, how many dollars (§A5.3). */
export function priceProtectionReport(r: Registry, w: PromoWindowConfig): { count: number; dollars: number } {
  const c = priceProtectionCandidates(r, w);
  return { count: c.length, dollars: c.reduce((s, x) => s + x.amount, 0) };
}

/** Issue the protection credits for a window (idempotent per window). */
export function issuePriceProtection(r: Registry, w: PromoWindowConfig, now: number): ProtectionCandidate[] {
  const issued = priceProtectionCandidates(r, w);
  for (const cand of issued) {
    const p = getPerson(r, cand.person_id);
    p.credits.push({
      credit_id: nextId(r, "credit"),
      type: "price_protection",
      amount: cand.amount,
      status: "vested",
      reason: `You bought Flagship at list within 30 days before the ${w.id} window opened, so the $${cand.amount} difference is yours as membership credit.`,
      created_at: iso(now),
      vested_at: iso(now),
      source_ref: cand.purchase_id, // the list purchase the protection rides on
      expires_at: null, // price-protection credit never expires (CREDIT_TYPE_CONFIG)
      authority_tier: null,
      issued_by: null,
      restricted_to: null,
      pair_person_id: null,
      pair_event_key: null,
      held_amount: 0,
      held_attempt_id: null,
      spent_amount: 0,
    });
  }
  return issued;
}
