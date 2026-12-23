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

import { CREDIT_CONSUMPTION, INSTANCE_CONFIG, PURCHASE_CONFIG as C } from "./config";
import { voidBridgeCreditForRefundedPurchase } from "./bridge";
import { restoreSpentCredit } from "./ledger";
import { activePromoWindow, promoEligibility } from "./promo";
import { getPerson, iso, ms, nextId } from "./spine";
import { flagshipKind } from "./types";
import type {
  CheckoutResult, Door, EntitlementRow, FlagshipProduct, PaymentComposition, Person, PriceState,
  PurchaseEvent, PurchaseRecord, Registry, ResolvedPrice,
} from "./types";

const listFor = (product: FlagshipProduct, cfg: typeof C = C) =>
  product === "package" ? cfg.package_list_price : cfg.program_only_list_price;

/**
 * The S1 door mapping (see the Door type in types.ts for the decision):
 * the spec's canonical door for a resolver price state. Total — every
 * state maps; `none` is never returned, because door-less catalogue
 * products do not pass through the resolver.
 */
export function doorForPriceState(state: PriceState): Door {
  switch (state) {
    case "lock_return":
    case "trial_early":
      return "trial_lock";
    default:
      return state;
  }
}

/**
 * The completer price THIS person earned — it branches on the road
 * they took into Starter (decided record 2026-11-28, both pairs in
 * config as data). Standalone Starter cost $149 and the $149 counts →
 * $651/$351. Starter free with the first premium month ($37) →
 * $763/$463, the finisher's price that never expires. Every path
 * totals $800 / $500. A Starter record with no via (written before
 * the path was modelled) prices as the standalone path.
 */
export function completerPriceFor(p: Person, product: FlagshipProduct, cfg: typeof C = C): number {
  const membership = p.starter?.via === "premium_first_month";
  if (product === "package") {
    return membership ? cfg.completer_membership_package_price : cfg.completer_package_price;
  }
  return membership ? cfg.completer_membership_program_only_price : cfg.completer_program_only_price;
}

interface Candidate {
  state: PriceState;
  price: number;
  reason: string;
}

function candidates(p: Person, product: FlagshipProduct, now: number, cfg: typeof C = C): Candidate[] {
  const out: Candidate[] = [];
  const fmt = (isoStr: string) =>
    new Date(isoStr).toLocaleDateString("en-US", { month: "long", day: "numeric" });

  // Starter completer — earned, no clock on it. The price is the
  // pair for the road this person took into Starter (see
  // completerPriceFor): $651/$351 standalone, $763/$463 membership.
  if (p.starter?.completed_at) {
    out.push({
      state: "completer",
      price: completerPriceFor(p, product, cfg),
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
        price: cfg.window_package_price,
        reason: `Your first 7 days are $${cfg.window_package_price} — your week started ${fmt(p.window.opened_at)} and runs through ${fmt(p.window.closes_at)}.`,
      });
    } else if (cfg.program_only_window_price_enabled) {
      // DECIDED 2026-12-11: program-only carries the same first-week deal
      // as the package — $463 inside the window. After the week, $463 is
      // the membership-path completer price only, earned by finishing
      // Starter on that road (the standalone road earns $351 instead).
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
      price: cfg.promo_package_price,
      reason: `Flagship is $${cfg.promo_package_price} this week — one of four published weeks a year for people who haven't bought yet.`,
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
export function resolvePrice(p: Person, product: FlagshipProduct, now: number, cfg: typeof C = C): ResolvedPrice {
  const list = listFor(product, cfg);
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
      (x) => x.payment_identity_id === paymentIdentityId && x.door === "window" && x.refunded_at === null,
    );
    if (!prior) continue;
    const samePerson =
      other.person_id === buyer.person_id ||
      buyer.emails.some((e) => other.emails.includes(e));
    if (samePerson) {
      return {
        verdict: "void",
        reason: `The first-week price is once per person, and this payment method already used it — so this purchase is at the price below. Finish Starter and the $${completerPriceFor(buyer, "package")} completer price is yours again, with no clock on it.`,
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
/** The entitlement a door price rested on, recorded on the purchase so
 *  one-window-per-person enforcement is provable from records (§5.2).
 *  Read from the person's state BEFORE checkout consumes anything.
 *  Exported for S5's checkout flow, which snapshots it at session
 *  creation — the reference names the entitlement as it stood when
 *  the price was quoted. */
export function windowReference(p: Person, state: PriceState, now: number): string | null {
  switch (state) {
    case "window":
      return p.window ? `window opened ${p.window.opened_at}` : null;
    case "trial_early":
      return p.lock?.armed_at ? `trial lock armed ${p.lock.armed_at}` : null;
    case "lock_return":
      return p.lock
        ? `trial lock armed ${p.lock.armed_at ?? "unknown"}; 48-hour return opened ${p.lock.return_opens_at ?? "unknown"}`
        : null;
    case "completer":
      return p.starter?.completed_at ? `starter completed ${p.starter.completed_at}` : null;
    case "promo": {
      const w = activePromoWindow(now);
      return w ? `promo window ${w.id}` : null;
    }
    default:
      return null;
  }
}

/** The program-ownership entitlement row every flagship purchase
 *  carries from the moment of purchase (spec §5.2). The bridge rows
 *  (premium months, free side plan, host unlock) are granted by S3's
 *  grant step against this same record — they are not created here. */
export function ownershipRow(r: Registry, product: FlagshipProduct, now: number): EntitlementRow {
  return {
    entitlement_id: nextId(r, "entitlement"),
    kind: "program_ownership",
    state: "active",
    state_history: [
      { state: "granted", at: iso(now) },
      { state: "active", at: iso(now) },
    ],
    detail: product === "package"
      ? "Flagship package — owned for life."
      : "Flagship program only — owned for life.",
    plan_id: null,
  };
}

export interface SettlementInput {
  paymentIdentityId: string;
  // The provider's identifier for the settled charge — null only on
  // the preview's synchronous seam (checkout below); S5's settlement
  // webhook always carries the real one.
  providerTransactionId: string | null;
  // Criterion 20: a window price voided at payment is recorded as an
  // event on the record the corrected price produced.
  windowVoidedReason: string | null;
  // S5's flow snapshots the window reference at session creation and
  // passes it here; undefined computes it from the person's state,
  // exactly as checkout always has.
  windowReferenceOverride?: string | null;
  // The payment composition (credit-consumption spec A.4): how the
  // settled price was paid — the credit lines the attempt's plan
  // spent plus the provider portion. The wired flow passes it from
  // the attempt's snapshot; the synchronous seam never applies
  // credit and leaves it null. It also drives the bridge basis
  // (DP-3, below).
  paymentComposition?: PaymentComposition | null;
}

/**
 * Create the purchase record for a SETTLED payment at a price the
 * resolver already resolved — the one record-building path, shared
 * by checkout() (the preview's synchronous seam) and by S5's
 * settlement webhook (checkout-flow.ts), so a record built from a
 * provider event is identical in shape to one built in preview.
 * This function trusts its inputs: the caller owns the payment-time
 * checks (window assessment, amount equality) and runs them BEFORE
 * calling. It consumes the entitlement state the price used and
 * binds the payment identity — settlement effects, both callers'.
 */
export function recordSettledPurchase(
  r: Registry, p: Person, product: FlagshipProduct, resolved: ResolvedPrice,
  input: SettlementInput, now: number,
): PurchaseRecord {
  const events: PurchaseEvent[] = [];
  if (input.windowVoidedReason) {
    // Criterion 20: the refusal is RECORDED, on the record it produced.
    events.push({
      event_id: nextId(r, "event"),
      type: "window_price_voided",
      at: iso(now),
      reason: input.windowVoidedReason,
      ticket_ref: null,
    });
  }
  events.push({
    event_id: nextId(r, "event"),
    type: "purchased",
    at: iso(now),
    reason: resolved.reason,
    ticket_ref: null,
  });

  const purchase: PurchaseRecord = {
    purchase_id: nextId(r, "purchase"),
    business_id: p.business_id,
    account_id: p.account_ids[0],
    person_id: p.person_id,
    provider_transaction_id: input.providerTransactionId,
    purchased_at: iso(now),
    currency: INSTANCE_CONFIG.currency,
    amount_paid: resolved.price,
    list_price: resolved.list_price,
    product_kind: flagshipKind(product),
    door: doorForPriceState(resolved.state),
    price_reason: resolved.reason, // stored verbatim (§5.2)
    window_reference: input.windowReferenceOverride !== undefined
      ? input.windowReferenceOverride
      : windowReference(p, resolved.state, now),
    payment_identity_id: input.paymentIdentityId,
    entitlements: [ownershipRow(r, product, now)],
    // Credit basis (§5.2): the amount actually paid, recorded at
    // purchase in state pending_retest. S3 owns opening the window
    // at the first retest and computing its close. The consumption
    // amendment's DP-3 (DECIDED 2026-12-23, Gavin's tap — Decision
    // 10, ruled as implemented) settles what
    // the basis is when CREDIT paid part of the price: the resolver
    // amount minus the GENERAL-credit portion — general credit is
    // money already returned once as a remedy or reward, and
    // crediting it again as basis would count it twice — while the
    // restricted first-block portion counts, being prepaid Flagship
    // money never returned anywhere else. No composition (the
    // synchronous seam, a card-only purchase) → the basis is the
    // amount paid, exactly as before.
    credit_basis: creditBasisFor(resolved.price, input.paymentComposition ?? null),
    credit_window_opens_at: null,
    credit_window_closes_at: null,
    credit_state: "pending_retest",
    credit_redeemed_amount: 0,
    payment_composition: input.paymentComposition ?? null,
    guarantee_state: "in_block", // flagship only; the hoop is not yet met
    guarantee_claim_id: null,
    failure_state: null, // S6: the normal course stands in no failure state
    fulfilment_state: "fulfilled",
    chargeback: null, // S7: no dispute stands against a fresh settlement
    events,
    refunded_at: null,
    ownership_ended_at: null,
  };
  p.purchases.push(purchase);

  // Bind the payment identity: first payer owns the mapping; the person
  // accumulates every card they have paid with.
  const paymentIdentityId = input.paymentIdentityId;
  if (!r.payment_to_person[paymentIdentityId]) r.payment_to_person[paymentIdentityId] = p.person_id;
  if (!p.payment_identity_ids.includes(paymentIdentityId)) p.payment_identity_ids.push(paymentIdentityId);

  // Consume the state that was used.
  if (resolved.state === "window" && p.window) {
    p.window = { ...p.window, consumed_at: iso(now) };
  }
  if ((resolved.state === "lock_return" || resolved.state === "trial_early") && p.lock) {
    p.lock = { ...p.lock, status: "spent" };
  }

  return purchase;
}

/**
 * The bridge basis of a settled purchase (credit-consumption spec
 * A.7 / DP-3): under the config's recommended default, the
 * resolver amount minus the composition's general-credit portion
 * (restricted lines — the first-block $147 — count in full). The
 * alternative reading (the full resolver amount) is the config
 * row's other value; the ruling is the owner's, the behaviour is
 * data either way.
 */
export function creditBasisFor(
  resolverAmount: number, composition: PaymentComposition | null,
  cfg: typeof CREDIT_CONSUMPTION = CREDIT_CONSUMPTION,
): number {
  if (!composition) return resolverAmount;
  if (cfg.defaults.bridge_basis_rule !== "resolver_minus_general_credit") {
    return resolverAmount;
  }
  const generalPortion = composition.credit_lines
    .filter((l) => l.restricted_to === null)
    .reduce((sum, l) => sum + l.amount, 0);
  return resolverAmount - generalPortion;
}

export interface StarterSettlementInput {
  paymentIdentityId: string;
  // The provider's identifier for the settled charge — null only on
  // a seam where no provider event exists; a settled provider
  // payment always carries the real one.
  providerTransactionId: string | null;
  // The one-sentence reason printed on the order summary before
  // payment, stored verbatim (§5.2 — a record with no reason is a
  // defect). The caller renders it (the door the buyer stood at);
  // the builder keeps it.
  priceReason: string;
}

/**
 * Create the purchase record for a SETTLED Starter payment — the
 * Starter sibling of recordSettledPurchase above and of
 * recordMembershipPurchase (membership-flows.ts), with the same
 * §5.2 shape. Starter is a catalogue product with no door pricing
 * (door `none`, like membership), a flat config price, no credit
 * basis and no flagship guarantee; what it carries is the ownership
 * row — Starter is owned for life — and the payment identity
 * binding every settled builder performs. Before this builder
 * existed, a settled Starter payment started Starter on the spine
 * (startStarter) and left NO record: a real Starter sale would
 * have stood in the registry with nothing in the ledger. The
 * builder records; starting Starter on the spine stays the
 * caller's settlement step, exactly as enrolMember pairs
 * recordMembershipPurchase with the membership's start.
 */
export function recordStarterPurchase(
  r: Registry, p: Person, input: StarterSettlementInput, now: number,
): PurchaseRecord {
  const purchase: PurchaseRecord = {
    purchase_id: nextId(r, "purchase"),
    business_id: p.business_id,
    account_id: p.account_ids[0],
    person_id: p.person_id,
    provider_transaction_id: input.providerTransactionId,
    purchased_at: iso(now),
    currency: INSTANCE_CONFIG.currency,
    amount_paid: C.starter_price,
    list_price: C.starter_price,
    product_kind: "starter",
    door: "none", // catalogue product — no door pricing (see the Door type)
    price_reason: input.priceReason, // stored verbatim (§5.2)
    window_reference: null,
    payment_identity_id: input.paymentIdentityId,
    entitlements: [{
      entitlement_id: nextId(r, "entitlement"),
      kind: "program_ownership",
      state: "active",
      state_history: [
        { state: "granted", at: iso(now) },
        { state: "active", at: iso(now) },
      ],
      detail: "Starter — yours for life.",
      plan_id: null,
    }],
    credit_basis: null, // Starter carries no bridge basis
    credit_window_opens_at: null,
    credit_window_closes_at: null,
    credit_state: null,
    credit_redeemed_amount: 0,
    payment_composition: null,
    guarantee_state: "not_applicable", // the flagship guarantee does not cover Starter
    guarantee_claim_id: null,
    failure_state: null,
    fulfilment_state: "fulfilled",
    chargeback: null,
    events: [{
      event_id: nextId(r, "event"),
      type: "purchased",
      at: iso(now),
      reason: input.priceReason,
      ticket_ref: null,
    }],
    refunded_at: null,
    ownership_ended_at: null,
  };
  p.purchases.push(purchase);

  // Bind the payment identity, as every settled builder does:
  // first payer owns the mapping; the person accumulates every
  // card they have paid with.
  if (!r.payment_to_person[input.paymentIdentityId]) {
    r.payment_to_person[input.paymentIdentityId] = p.person_id;
  }
  if (!p.payment_identity_ids.includes(input.paymentIdentityId)) {
    p.payment_identity_ids.push(input.paymentIdentityId);
  }
  return purchase;
}

export interface MismatchedSettlementInput {
  paymentIdentityId: string;
  providerTransactionId: string;
  settledAmount: number; // dollars — what the provider actually settled
  settledCurrency: string; // the currency it settled in
  windowReference: string | null; // the attempt's snapshot — recorded, NOT consumed
}

/**
 * Create the purchase record for a settlement whose amount is NOT
 * the resolver's amount (spec §6.4, S6). The record exists so the
 * case has somewhere to stand — and it grants NOTHING: no ownership
 * row, no entitlements, no credit basis, no guarantee armed, and the
 * buyer's window or lock is recorded but NOT consumed (the price was
 * never honoured, so the entitlement state it rested on is
 * untouched). `amount_paid` is the amount that actually moved
 * (§5.1.3) — the settled figure, not the resolver's — and the record
 * stands in failure_state `amount_mismatch` until a recorded remedy
 * (failures.ts: complete at the entitled price, or refund) resolves
 * it. The payment identity IS bound: the charge really happened on
 * that card, and the spine records facts.
 */
export function recordMismatchedPurchase(
  r: Registry, p: Person, product: FlagshipProduct, resolved: ResolvedPrice,
  input: MismatchedSettlementInput, now: number,
): PurchaseRecord {
  const purchase: PurchaseRecord = {
    purchase_id: nextId(r, "purchase"),
    business_id: p.business_id,
    account_id: p.account_ids[0],
    person_id: p.person_id,
    provider_transaction_id: input.providerTransactionId,
    purchased_at: iso(now),
    currency: input.settledCurrency,
    amount_paid: input.settledAmount, // what actually moved — never the resolver's figure
    list_price: resolved.list_price,
    product_kind: flagshipKind(product),
    door: doorForPriceState(resolved.state),
    price_reason: resolved.reason, // what the order summary promised — the record of the promise
    window_reference: input.windowReference,
    payment_identity_id: input.paymentIdentityId,
    entitlements: [], // nothing grants from a mismatched settlement
    credit_basis: null, // set exactly once if the recorded remedy completes the purchase
    credit_window_opens_at: null,
    credit_window_closes_at: null,
    credit_state: null,
    guarantee_state: "not_applicable", // nothing was granted, so no guarantee armed
    guarantee_claim_id: null,
    credit_redeemed_amount: 0,
    payment_composition: null, // nothing settled into a purchase — no composition exists to record
    failure_state: "amount_mismatch",
    fulfilment_state: "resolution_pending", // §5.18: the case is with the resolution path
    chargeback: null, // S7: nothing was granted, and no dispute stands on a mismatched record
    events: [{
      event_id: nextId(r, "event"),
      type: "amount_mismatch",
      at: iso(now),
      reason: `The amount paid ($${input.settledAmount}) didn't match the order total ($${resolved.price}), so nothing was added to your account yet — we're putting it right, and the fix will be recorded here.`,
      ticket_ref: null,
    }],
    refunded_at: null,
    ownership_ended_at: null,
  };
  p.purchases.push(purchase);

  if (!r.payment_to_person[input.paymentIdentityId]) {
    r.payment_to_person[input.paymentIdentityId] = p.person_id;
  }
  if (!p.payment_identity_ids.includes(input.paymentIdentityId)) {
    p.payment_identity_ids.push(input.paymentIdentityId);
  }
  return purchase;
}

export function checkout(
  r: Registry, personId: string, product: FlagshipProduct, paymentIdentityId: string, now: number,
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

  // The preview's synchronous settlement seam. The wired path (S5)
  // reaches the same record builder from the provider's signed
  // settlement webhook — see checkout-flow.ts. provider_transaction_id
  // stays null here: no provider event exists on this seam.
  const purchase = recordSettledPurchase(r, p, product, resolved, {
    paymentIdentityId,
    providerTransactionId: null,
    windowVoidedReason,
  }, now);

  return { purchase, resolved, window_voided_reason: windowVoidedReason, benefit_of_doubt_note: benefitNote };
}

/** A full refund (not a guarantee credit — a credited buyer is still a buyer). */
export function refundPurchase(r: Registry, personId: string, purchaseId: string, now: number): void {
  const p = getPerson(r, personId);
  const buy = p.purchases.find((x) => x.purchase_id === purchaseId);
  if (!buy) throw new Error(`unknown purchase ${purchaseId}`);
  buy.refunded_at = iso(now);
  buy.fulfilment_state = "refunded";
  buy.events.push({
    event_id: nextId(r, "event"),
    type: "refunded",
    at: iso(now),
    reason: "This purchase was fully refunded.",
    ticket_ref: null,
  });
  // Consumption amendment A.6.1 / DP-4: an ordinary refund of a
  // credit-paid purchase returns the FULL amount as ledger credit
  // — the spent credit lines like-for-like (same types, same
  // restrictions) and the card portion as general credit — and
  // touches no provider refund: refunds are credit, never cash
  // (the standing rule; the error-correction refunds of §6.4 are a
  // different thing and are untouched). A purchase no credit
  // touched has no composition and restores nothing here — its
  // desk refund behaves exactly as it always has.
  if (buy.payment_composition) {
    const restored = restoreSpentCredit(r, p, buy, { tag: "refund-restore", include_card_portion: true }, now);
    const total = restored.credit_restored + restored.card_portion_restored;
    if (total > 0) {
      buy.events.push({
        event_id: nextId(r, "event"),
        type: "credited",
        at: iso(now),
        reason: `The $${total} you paid for this purchase is back on your account as credit — refunds come back as credit, and it never expires.`,
        ticket_ref: null,
      });
    }
  }
  // S7 (S4 open item 4): a full refund ends the purchase's unspent
  // bridge credit with it — the buyer has their money back, so the
  // credit the purchase carried cannot also be spent. The helper
  // no-ops where no spendable credit exists (bridge.ts).
  voidBridgeCreditForRefundedPurchase(p, buy, now);
}

// ——— The direct-buy route (built for the first time) ———

// A direct-buy door CARD (not the record's Door taxonomy in types.ts —
// renamed in S1 when the spec's Door landed, to end the collision).
export interface BuyDoor {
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
export function directBuySurface(p: Person, product: FlagshipProduct, now: number, cfg: typeof C = C): {
  resolved: ResolvedPrice;
  doors: BuyDoor[];
} {
  const resolved = resolvePrice(p, product, now, cfg);
  const doors: BuyDoor[] = [
    {
      id: "trial",
      title: "Start the free 4-week trial",
      line: `Train with the real program first — starting inside your first week locks the $${cfg.window_package_price} price, and finishing opens it for 48 hours.`,
    },
    {
      id: "guide",
      title: "Download the free 7-day guide",
      line: `The guide starts your first week: $${cfg.window_package_price} for 7 days from the download.`,
    },
    {
      id: "account",
      title: "Make your free account",
      line: `An account made before you buy starts the same first week — $${cfg.window_package_price} for 7 days.`,
    },
    {
      id: "starter",
      title: "Finish Starter",
      line: `Finishing Starter earns the $${cfg.completer_package_price} completer price any time, with no clock on it.`,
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
  return `The first-week price is once per person. Yours ran ${fmt(p.window.opened_at)} through ${fmt(p.window.closes_at)}. Starter is the road back to $${completerPriceFor(p, "package")} — finish it and the completer price is yours again, with no clock on it.`;
}
