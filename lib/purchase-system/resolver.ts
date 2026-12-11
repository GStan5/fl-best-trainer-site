// Phase 1 — the one entitlement resolver (fairness rules AS DECIDED,
// ledger G96). Every surface quotes prices from here, and every price
// carries its generated one-sentence reason.
//
// The decided shape:
// - The first-week window opens ONLY at a pre-purchase door (spine.ts),
//   once per person, never re-opened, NEVER at checkout.
// - Checkout enforces the buyer's best ENTITLED price, reason printed
//   before payment — and cannot create an entitlement.
// - One-per-person is enforced at PAYMENT (identity spine + payment
//   identity; benefit of the doubt to the buyer on conflicting signals).
// - A buyer with no entitlement checks out at list, with the doors shown
//   (directBuySurface) — trial first, per the pairing principle.

import { PURCHASE_CONFIG as C } from "./config";
import { activePromoWindow, promoEligibility } from "./promo";
import { getPerson, iso, ms, nextId } from "./spine";
import type {
  CheckoutResult, Person, PriceState, ProductKind, Registry, ResolvedPrice,
} from "./types";

const listFor = (product: ProductKind) =>
  product === "package" ? C.package_list_price : C.program_only_list_price;

interface Candidate {
  state: PriceState;
  price: number;
  reason: string;
}

function candidates(p: Person, product: ProductKind, now: number, cfg: typeof C = C): Candidate[] {
  const out: Candidate[] = [];
  const fmt = (isoStr: string) =>
    new Date(isoStr).toLocaleDateString("en-US", { month: "long", day: "numeric" });

  // Starter completer — earned, no clock on it.
  if (p.starter?.completed_at) {
    out.push({
      state: "completer",
      price: product === "package" ? C.completer_package_price : C.completer_program_only_price,
      reason: "You finished Starter, and this is the price finishing earns — yours any time, with no clock on it.",
    });
  }

  // Armed lock inside its 48-hour return.
  if (
    product === "package" &&
    p.lock?.status === "return_open" &&
    p.lock.return_closes_at && now < ms(p.lock.return_closes_at)
  ) {
    out.push({
      state: "lock_return",
      price: p.lock.locked_package_price,
      reason: `You locked this price before your trial, and finishing opened it for 48 hours — until ${fmt(p.lock.return_closes_at)}. We kept it.`,
    });
  }

  // Early buy during the trial at the armed lock.
  if (
    product === "package" &&
    p.trial && !p.trial.completed_at &&
    p.lock?.status === "armed"
  ) {
    out.push({
      state: "trial_early",
      price: p.lock.locked_package_price,
      reason: "You locked this price when your trial started, and it stays yours for the whole trial.",
    });
  }

  // The first-week window (opened at a door; never created here).
  if (p.window && now < ms(p.window.closes_at) && p.window.consumed_at === null) {
    if (product === "package") {
      out.push({
        state: "window",
        price: C.window_package_price,
        reason: `Your first 7 days are $${C.window_package_price} — your week started ${fmt(p.window.opened_at)} and runs through ${fmt(p.window.closes_at)}.`,
      });
    } else if (cfg.program_only_window_price_enabled) {
      // DECIDED 2026-12-11: program-only carries the same first-week deal
      // as the package — $463 inside the window. After the week, $463 is
      // the completer price only, earned by finishing Starter.
      out.push({
        state: "window",
        price: cfg.program_only_window_price,
        reason: `Your first 7 days are $${cfg.program_only_window_price} for the program alone — your week started ${fmt(p.window.opened_at)} and runs through ${fmt(p.window.closes_at)}.`,
      });
    }
    // Switch OFF: program-only holds NO window price; its $463 is the
    // completer price only. The window simply doesn't apply.
  }

  // The quarterly promo — package only in v1, eligibility per §A5, and only
  // ever quoted when it is the person's best price (decided in resolve()).
  const w = activePromoWindow(now);
  if (product === "package" && w && promoEligibility(p, now).eligible) {
    out.push({
      state: "promo",
      price: C.promo_package_price,
      reason: `Flagship is $${C.promo_package_price} this week — one of four published weeks a year for people who haven't bought yet.`,
    });
  }

  return out;
}

/**
 * The buyer's best ENTITLED price, with its reason. List is the floor when
 * no entitlement applies. Entitlements always beat the promo at equal or
 * lower price; the promo is quoted only when it is strictly the best price
 * the person holds (it is never shown to someone holding better).
 */
export function resolvePrice(p: Person, product: ProductKind, now: number, cfg: typeof C = C): ResolvedPrice {
  const list = listFor(product);
  const cands = candidates(p, product, now, cfg);
  const best = cands.reduce<Candidate | null>(
    (acc, c) => (acc === null || c.price < acc.price ? c : acc), null);
  if (!best || best.price >= list) {
    return {
      product, price: list, list_price: list, state: "list",
      reason: product === "package"
        ? "This is the list price — the doors below are open to you, and each one earns a lower price."
        : "This is the list price for the program alone.",
    };
  }
  return { product, price: best.price, list_price: list, state: best.state, reason: best.reason };
}

// ——— One-per-person, enforced at payment ———

export type WindowUseAssessment =
  | { verdict: "clear" }
  | { verdict: "void"; reason: string }
  | { verdict: "benefit_of_doubt"; note: string };

/**
 * Before a window-priced purchase completes, check the payment identity's
 * history: has a window price already been consumed on this card?
 * - Same person (spine identity agrees: same person record, or the buyer's
 *   email is on the prior buyer's record) → VOID, before price confirmation.
 * - Different person, no shared spine signal (household / shared card) →
 *   BENEFIT OF THE DOUBT: the price stands, flagged for review — a wrongly
 *   denied window is a defect we'd manufacture.
 * - No prior window use on this card → clear.
 */
export function assessWindowUseAtPayment(
  r: Registry, buyer: Person, paymentIdentityId: string,
): WindowUseAssessment {
  for (const other of Object.values(r.persons)) {
    const prior = other.purchases.find(
      (x) => x.payment_identity_id === paymentIdentityId && x.price_state === "window" && x.refunded_at === null,
    );
    if (!prior) continue;
    const samePerson =
      other.person_id === buyer.person_id ||
      buyer.emails.some((e) => other.emails.includes(e));
    if (samePerson) {
      return {
        verdict: "void",
        reason: "The first-week price is once per person, and this payment method already used it — so this purchase is at the price below. Finish Starter and the $763 is yours again, with no clock on it.",
      };
    }
    return {
      verdict: "benefit_of_doubt",
      note: `Payment identity ${paymentIdentityId} also paid for a window-priced purchase under a different person (${other.person_id}) — household/shared-card signals conflict, so the buyer keeps the price; flagged for monthly review.`,
    };
  }
  return { verdict: "clear" };
}

// ——— Checkout ———

/**
 * Complete a purchase at the buyer's best entitled price. Checkout ensures
 * the account exists (the caller creates it at a door), applies the
 * entitlement, and NEVER opens a window. If the payment check voids a
 * window price, the price is corrected BEFORE the purchase is recorded —
 * the buyer is never charged the voided price and never surprised after.
 */
export function checkout(
  r: Registry, personId: string, product: ProductKind, paymentIdentityId: string, now: number,
): CheckoutResult {
  const p = getPerson(r, personId);
  if (p.account_ids.length === 0) {
    throw new Error("checkout requires an account — accounts are created at a door, never invented at checkout");
  }
  let resolved = resolvePrice(p, product, now);
  let windowVoidedReason: string | null = null;
  let benefitNote: string | null = null;

  if (resolved.state === "window") {
    const a = assessWindowUseAtPayment(r, p, paymentIdentityId);
    if (a.verdict === "void") {
      windowVoidedReason = a.reason;
      // Re-resolve with the window off the table: the next-best entitlement
      // (completer / lock / promo) or list — never a recreated window.
      const withoutWindow: Person = { ...p, window: p.window ? { ...p.window, consumed_at: iso(now) } : null };
      resolved = resolvePrice(withoutWindow, product, now);
      p.window = { ...p.window!, consumed_at: p.window!.consumed_at ?? iso(now) };
    } else if (a.verdict === "benefit_of_doubt") {
      benefitNote = a.note;
    }
  }

  const purchase = {
    purchase_id: nextId(r, "purchase"),
    product,
    price_paid: resolved.price,
    price_state: resolved.state,
    purchased_at: iso(now),
    payment_identity_id: paymentIdentityId,
    refunded_at: null,
    ownership_ended_at: null,
  };
  p.purchases.push(purchase);

  // Bind the payment identity: first payer owns the mapping; the person
  // accumulates every card they have paid with.
  if (!r.payment_to_person[paymentIdentityId]) r.payment_to_person[paymentIdentityId] = p.person_id;
  if (!p.payment_identity_ids.includes(paymentIdentityId)) p.payment_identity_ids.push(paymentIdentityId);

  // Consume the state that was used.
  if (resolved.state === "window" && p.window) {
    p.window = { ...p.window, consumed_at: iso(now) };
  }
  if ((resolved.state === "lock_return" || resolved.state === "trial_early") && p.lock) {
    p.lock = { ...p.lock, status: "spent" };
  }

  return { purchase, resolved, window_voided_reason: windowVoidedReason, benefit_of_doubt_note: benefitNote };
}

/** A full refund (not a guarantee credit — a credited buyer is still a buyer). */
export function refundPurchase(r: Registry, personId: string, purchaseId: string, now: number): void {
  const p = getPerson(r, personId);
  const buy = p.purchases.find((x) => x.purchase_id === purchaseId);
  if (!buy) throw new Error(`unknown purchase ${purchaseId}`);
  buy.refunded_at = iso(now);
}

// ——— The direct-buy route (built for the first time) ———

export interface Door {
  id: "trial" | "guide" | "account" | "starter";
  title: string;
  line: string;
}

/**
 * What a buyer holding NO entitlement sees at the price surface: list,
 * plus the doors — TRIAL FIRST (the pairing principle: the trial is the
 * bridge into the program + premium pair), then guide / account / Starter,
 * plus any live promo (carried in the resolved price when eligible).
 * The discount is one real step away, never handed over for arriving.
 */
export function directBuySurface(p: Person, product: ProductKind, now: number): {
  resolved: ResolvedPrice;
  doors: Door[];
} {
  const resolved = resolvePrice(p, product, now);
  const doors: Door[] = [
    {
      id: "trial",
      title: "Start the free 4-week trial",
      line: "Train with the real program first — starting inside your first week locks the $763 price, and finishing opens it for 48 hours.",
    },
    {
      id: "guide",
      title: "Download the free 7-day guide",
      line: "The guide starts your first week: $763 for 7 days from the download.",
    },
    {
      id: "account",
      title: "Make your free account",
      line: "An account made before you buy starts the same first week — $763 for 7 days.",
    },
    {
      id: "starter",
      title: "Finish Starter",
      line: "Finishing Starter earns the $763 completer price any time, with no clock on it.",
    },
  ];
  return { resolved, doors };
}

/**
 * The lapsed/returning buyer's own statement (fairness rule 5): their own
 * window dates, stated plainly, and the Starter road back.
 */
export function lapsedStatement(p: Person, now: number): string | null {
  if (!p.window || now < ms(p.window.closes_at) || p.window.consumed_at) return null;
  const fmt = (isoStr: string) =>
    new Date(isoStr).toLocaleDateString("en-US", { month: "long", day: "numeric" });
  return `The first-week price is once per person. Yours ran ${fmt(p.window.opened_at)} through ${fmt(p.window.closes_at)}. Starter is the road back to $763 — finish it and the price is yours again, with no clock on it.`;
}
