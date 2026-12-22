// S-B2a (G1 completion plan Stage 1) — the WIRED checkout driver:
// preview-checkout's walk shape, production wiring. Differences from
// the preview walk, stated plainly:
//   - the PaymentsAdapter is INJECTED (the API routes build it from
//     env via createPaymentsAdapter — Stripe test mode on preview;
//     tests inject the same adapter over the fake transport);
//   - the Registry + guarantee book load and save through a
//     PurchaseStore on every call (NeonPurchaseStore against the
//     PREVIEW database in the routes; FilePurchaseStore in tests) —
//     the durable truth survives across requests;
//   - the CheckoutBook and the direct-session map stay in this
//     context object (server-process state): the store's persisted
//     aggregate is Registry + guarantee book (store.ts §4), and
//     persisting the book rides the launch persistence work — a
//     stated preview seam, not a silent one;
//   - doors add the ANNUAL premium forms (B-11): annual core/top/
//     founding, with bridge redemption recorded against the annual
//     purchase at settlement when the buyer's bridge window is open.
//
// Settlement discipline is unchanged from the engine: flagship doors
// settle only through receiveWebhook (signature-verified); membership,
// annual, and Starter sessions verify + parse through the Adapter and
// settle through the engine's own entries (enrolMember,
// recordStarterPurchase + startStarter, redeemBridgeCredit).

import { redeemBridgeCredit } from "./bridge";
import {
  appendWebhookLog, beginCheckout, createCheckoutBook, openFailureCase, receiveWebhook,
  resolveOpenDeclinedCasesForAttempts, type CheckoutBook,
} from "./checkout-flow";
import type { OnlineConfirmationFacts } from "./confirmation-email";
import { PURCHASE_CONFIG as C, catalogueProduct, membershipTier, tierDisplayName } from "./config";
import {
  enrolMember, resolveMembershipPrice, type EnrolmentRequest, type MembershipResolved,
} from "./membership-flows";
import { captureWallConsent } from "./founder-wall";
import type { PaymentsAdapter } from "./payments";
import { accountStatement } from "./referral";
import { directBuySurface, recordStarterPurchase } from "./resolver";
import { createAccount, getPerson, personByEmail, startStarter } from "./spine";
import type { PurchaseStore } from "./store";
import type { FlagshipProduct, MembershipTierId, Person, ProductKind, PurchaseRecord, Registry } from "./types";

export type WiredDoorId =
  | "flagship_package" | "flagship_program_only" | "starter"
  | "membership_core" | "membership_top" | "membership_founding"
  | "annual_core" | "annual_top" | "annual_founding";

export interface WiredDoorOption {
  door: WiredDoorId;
  label: string;
  price: number;
  list_price: number | null;
  reason: string;
  note: string;
}

export interface WiredCheckoutResult {
  door: WiredDoorId;
  label: string;
  price: number;
  price_reason: string;
  provider_session_id: string | null;
  session_url: string | null;
  attempt_id: string | null;
  status: "awaiting_payment" | "settled" | "payment_failed" | "rejected_unverified";
  detail: string;
  purchase_id: string | null;
  bridge_redeemed: number | null;
  statement: WiredStatement | null;
}

export interface WiredStatement {
  owns: string[];
  credit_basis: number | null;
  bridge_covered_cycles: number;
  next_cycle_charge: { amount: number; starts_at: string } | null;
}

interface DirectSession {
  provider_session_id: string;
  attempt_key: string;
  door: WiredDoorId;
  person_id: string;
  price: number;
  reason: string;
  label: string;
  membership?: { req: EnrolmentRequest; resolved: MembershipResolved };
  /** S-C8: the wall-consent answer carried from founding checkout
   *  to founding settlement (see beginWiredCheckout's opts). */
  wall?: { granted: boolean; display_name?: string };
  // S-B2b: the session IS this door's attempt record, carrying the
  // same lifecycle vocabulary as the book's attempts (open → settled
  // / payment_failed) plus the purchase it settled as. See the
  // design record at directAttemptRecords below.
  status: "open" | "settled" | "payment_failed";
  settled_purchase_id: string | null;
  created_at: string;
}

export interface WiredContext {
  store: PurchaseStore;
  adapter: PaymentsAdapter;
  base_url: string;
  payment_identity_id: string;
  book: CheckoutBook;
  direct_sessions: Map<string, DirectSession>;
  seq: number;
  /** S-E4: the confirmation-email sender, injected by the server
   *  context (wired-server.ts) from the shared mailer; tests inject a
   *  recording sender. Absent = no email fires (the preview walk's
   *  no-mailer mode). */
  send_confirmation?: (facts: OnlineConfirmationFacts) => Promise<void>;
  /** Provider transaction ids a confirmation has already been sent
   *  for — the once-only guard. Process state, the same stated seam
   *  as the book and the direct-session map above. */
  confirmation_sent: Set<string>;
}

export function createWiredContext(input: {
  store: PurchaseStore; adapter: PaymentsAdapter; base_url: string; payment_identity_id?: string;
  send_confirmation?: (facts: OnlineConfirmationFacts) => Promise<void>;
}): WiredContext {
  return {
    store: input.store,
    adapter: input.adapter,
    base_url: input.base_url,
    payment_identity_id: input.payment_identity_id ?? "card-preview",
    book: createCheckoutBook(),
    direct_sessions: new Map(),
    seq: 0,
    send_confirmation: input.send_confirmation,
    confirmation_sent: new Set(),
  };
}

function load(ctx: WiredContext): Registry {
  return ctx.store.loadRegistry();
}
function save(ctx: WiredContext, r: Registry): void {
  ctx.store.saveRegistry(r);
}

/** The preview page's buyer: an account-door person, created once and
 *  found again by email (the account door is where a real buyer's
 *  window opens). */
export function ensurePerson(ctx: WiredContext, email: string, now: number): Person {
  const r = load(ctx);
  const existing = personByEmail(r, email);
  if (existing) return existing;
  const person = createAccount(r, `acct-${email}`, email, now);
  save(ctx, r);
  return person;
}

const FLAGSHIP_PRODUCT: Partial<Record<WiredDoorId, FlagshipProduct>> = {
  flagship_package: "package",
  flagship_program_only: "program_only",
};
const CYCLE_TIER: Partial<Record<WiredDoorId, MembershipTierId>> = {
  membership_core: "core", membership_top: "top", membership_founding: "founding",
};
const ANNUAL_TIER: Partial<Record<WiredDoorId, MembershipTierId>> = {
  annual_core: "core", annual_top: "top", annual_founding: "founding",
};

function membershipRequest(tier: MembershipTierId, form: "cycle" | "annual", paymentIdentityId: string): EnrolmentRequest {
  return { road: "direct", tier, billing_form: form, payment_identity_id: paymentIdentityId };
}

export function wiredDoorOptions(
  ctx: WiredContext, personId: string, now: number,
  scope: "public" | "offer" = "public",
): WiredDoorOption[] {
  const r = load(ctx);
  const person = getPerson(r, personId);
  const options: WiredDoorOption[] = [];
  for (const door of ["flagship_package", "flagship_program_only"] as const) {
    const product = FLAGSHIP_PRODUCT[door]!;
    const surface = directBuySurface(person, product, now);
    options.push({
      door, label: catalogueProduct(door).label,
      price: surface.resolved.price, list_price: surface.resolved.list_price,
      reason: surface.resolved.reason,
      note: door === "flagship_package"
        ? "The package: the program, 3 premium months free, credit for what you pay toward your first annual premium, and a free side plan of your choice."
        : "Program only: the program, 3 premium months free, and credit for what you pay toward your first annual premium. No free side plan on this door.",
    });
  }
  options.push({
    door: "starter", label: catalogueProduct("starter").label,
    price: C.starter_price, list_price: C.starter_price,
    reason: `Starter is $${C.starter_price}, once — finishing it earns the completer price on Flagship, with no clock on it.`,
    note: "Starter on its own. (The $37 first premium month is a different door — it is a membership price, never Starter's price.)",
  });
  for (const [doorMap, form] of [[CYCLE_TIER, "cycle"], [ANNUAL_TIER, "annual"]] as const) {
    for (const door of Object.keys(doorMap) as WiredDoorId[]) {
      const tier = doorMap[door]!;
      // DISPLAY RULE (Gavin, 2026-12-21): founding is offer-only —
      // the public door listing never carries a founding door, its
      // name, or its price. The offer scope (an invited person's
      // context) lists it under its customer name.
      if (tier === "founding" && scope === "public") continue;
      const resolved = resolveMembershipPrice(r, person, membershipRequest(tier, form, ctx.payment_identity_id), now);
      const row = membershipTier(resolved.tier);
      const displayName = tierDisplayName(tier, scope === "offer" ? "offer" : "public") ?? row.descriptor;
      const resolvedName = tierDisplayName(resolved.tier, scope === "offer" ? "offer" : "public") ?? row.descriptor;
      // Bridge standing shows on the annual doors: an open window's
      // credit redeems against the first annual premium at settlement.
      let note = form === "cycle"
        ? `One 4-week cycle of ${resolvedName}. It bills every 4 weeks while it runs, and you can cancel any time.`
        : `One year of ${resolvedName}, paid once.`;
      if (form === "annual") {
        const open = person.purchases.find((p) => p.credit_state === "open");
        if (open) {
          const standing = (open.credit_basis ?? 0) - (open.credit_redeemed_amount ?? 0);
          if (standing > 0) note += ` Your $${standing} bridge credit redeems against this purchase.`;
        }
      }
      if (tier === "founding") {
        note = resolved.founding
          ? "Founding Member: the top tier at the founding price, 20 spots — the cap is the engine's, checked again at settlement."
          : `${note} Founding Member has not opened (no launch date is set), so this door resolves to the top tier at its own price, with the reason above — the engine resolves it; nothing here invents a founding price.`;
      }
      options.push({
        door, label: form === "cycle" ? `Membership — ${displayName}, one 4-week cycle` : `Membership — ${displayName}, annual`,
        price: resolved.price, list_price: resolved.list_price, reason: resolved.reason, note,
      });
    }
  }
  return options;
}

export async function beginWiredCheckout(
  ctx: WiredContext, personId: string, door: WiredDoorId, now: number,
  opts?: {
    /** S-C8: the founding-wall consent answer, asked at founding
     *  checkout (explicit opt-in, default off). Carried on the
     *  session and captured at settlement only when the settled
     *  tier is founding. Absent = never asked = no record. */
    wall?: { granted: boolean; display_name?: string };
  },
): Promise<WiredCheckoutResult> {
  // Beginning a checkout is the person's own transaction context:
  // the offer scope lets an invited founding door resolve (the
  // public LISTING hides it; the door itself stays reachable to
  // the person it was offered to).
  const options = wiredDoorOptions(ctx, personId, now, "offer");
  const option = options.find((o) => o.door === door);
  if (!option) throw new Error(`unknown wired door ${door}`);
  const r = load(ctx);
  const person = getPerson(r, personId);

  const flagship = FLAGSHIP_PRODUCT[door];
  if (flagship) {
    const { attempt, session_url } = await beginCheckout(
      ctx.book, r, ctx.adapter, personId, flagship, now, { base_url: ctx.base_url },
    );
    save(ctx, r);
    return {
      door, label: option.label, price: attempt.resolved.price, price_reason: attempt.resolved.reason,
      provider_session_id: attempt.provider_session_id, session_url,
      attempt_id: attempt.attempt_id, status: "awaiting_payment",
      detail: "Your price is set and shown above. Paying is the next thing that happens — nothing is yours yet, and nothing has been charged.",
      purchase_id: null, bridge_redeemed: null, statement: null,
    };
  }

  const attemptKey = `wired-${door}-${++ctx.seq}`;
  let membership: DirectSession["membership"];
  let productKind: ProductKind = "starter";
  const tier = CYCLE_TIER[door] ?? ANNUAL_TIER[door];
  if (tier) {
    const form = ANNUAL_TIER[door] ? "annual" : "cycle";
    const req = membershipRequest(tier, form, ctx.payment_identity_id);
    const resolved = resolveMembershipPrice(r, person, req, now);
    membership = { req, resolved };
    productKind = form === "annual" ? "membership_annual" : "membership_cycle";
  }
  const session = await ctx.adapter.createCheckoutSession({
    business_id: r.business_id,
    attempt_id: attemptKey,
    idempotency_key: `${r.business_id}:${attemptKey}`,
    account_id: person.account_ids[0],
    person_id: person.person_id,
    product_kind: productKind,
    door: "none",
    amount: option.price,
    currency: "USD",
    base_url: ctx.base_url,
  });
  ctx.direct_sessions.set(session.provider_session_id, {
    provider_session_id: session.provider_session_id, attempt_key: attemptKey,
    door, person_id: personId, price: option.price, reason: option.reason,
    label: option.label, membership, wall: opts?.wall,
    status: "open", settled_purchase_id: null, created_at: new Date(now).toISOString(),
  });
  return {
    door, label: option.label, price: option.price, price_reason: option.reason,
    provider_session_id: session.provider_session_id, session_url: session.url,
    attempt_id: null, status: "awaiting_payment",
    detail: "Your price is set and shown above. Paying is the next thing that happens — nothing is yours yet, and nothing has been charged.",
    purchase_id: null, bridge_redeemed: null, statement: null,
  };
}

export function wiredStatement(ctx: WiredContext, personId: string, now: number): WiredStatement {
  const r = load(ctx);
  const person = getPerson(r, personId);
  const account = accountStatement(person, now);
  const flagshipBuys = person.purchases.filter(
    (b) => b.product_kind === "flagship_package" || b.product_kind === "flagship_program_only",
  );
  const latest = flagshipBuys[flagshipBuys.length - 1] ?? null;
  const m = person.membership;
  const nextPaid = m?.cycles.find((cy) => cy.covered_by === "member" && cy.charge_amount > 0) ?? null;
  return {
    owns: account.entitlement_lines.map((l) => `${l.label} — ${l.status_word}: ${l.detail}`),
    credit_basis: latest?.credit_basis ?? null,
    bridge_covered_cycles: m ? m.cycles.filter((cy) => cy.covered_by === "bridge").length : 0,
    next_cycle_charge: nextPaid ? { amount: nextPaid.charge_amount, starts_at: nextPaid.starts_at } : null,
  };
}

/** S-E4: fire the confirmation email for a FRESH settlement, exactly
 *  once. Facts come from the settlement record and the post-settlement
 *  statement — never from the checkout page's hopes. The once-only
 *  guard keys on the provider transaction id: a replayed delivery
 *  carries the same id and produces no second email, whichever path
 *  settled it. A failed send is logged and swallowed — a purchase
 *  never fails because its confirmation email did. */
async function fireConfirmation(
  ctx: WiredContext, purchase: PurchaseRecord, itemLabel: string,
  bridgeRedeemed: number | null, now: number,
): Promise<void> {
  if (!ctx.send_confirmation) return;
  const guardKey = purchase.provider_transaction_id ?? purchase.purchase_id;
  if (ctx.confirmation_sent.has(guardKey)) return;
  ctx.confirmation_sent.add(guardKey);
  const r = load(ctx);
  const person = getPerson(r, purchase.person_id);
  const to = person.emails[0];
  if (!to) return;
  const statement = wiredStatement(ctx, purchase.person_id, now);
  const bridge_lines: string[] = [];
  if (bridgeRedeemed && bridgeRedeemed > 0) {
    bridge_lines.push(`Your $${bridgeRedeemed} bridge credit was applied to this purchase.`);
  }
  if (purchase.credit_basis) {
    bridge_lines.push(
      `The $${purchase.credit_basis} you paid is your bridge credit — it stands as credit toward your first annual premium.`,
    );
    if (statement.bridge_covered_cycles > 0) {
      bridge_lines.push(
        `${statement.bridge_covered_cycles} of your premium cycles are covered by the bridge — there is no charge for those.`,
      );
    }
  }
  if (statement.next_cycle_charge) {
    const starts = new Date(statement.next_cycle_charge.starts_at).toLocaleDateString("en-US", {
      timeZone: "America/New_York", year: "numeric", month: "long", day: "numeric",
    });
    bridge_lines.push(`Your next paid cycle is $${statement.next_cycle_charge.amount}, starting ${starts}.`);
  }
  try {
    await ctx.send_confirmation({
      to,
      item_label: itemLabel,
      amount_paid: purchase.amount_paid,
      price_reason: purchase.price_reason,
      bridge_lines,
      purchase_id: purchase.purchase_id,
      purchased_at: purchase.purchased_at,
      next_step_url: `${ctx.base_url}/get-started`,
    });
  } catch (err) {
    console.error(`confirmation email failed for purchase ${purchase.purchase_id}:`, err);
  }
}

/** The webhook entry the API route calls: flagship attempts settle
 *  through the engine's receiveWebhook; direct sessions verify, parse,
 *  and settle through the engine's product entries. The registry is
 *  saved only when something actually settled or mutated. */
export async function receiveWiredWebhook(
  ctx: WiredContext, rawBody: string, signatureHeader: string | null, now: number,
): Promise<{ outcome: string; detail: string; result: WiredCheckoutResult | null }> {
  const r = load(ctx);
  // Direct-session deliveries carry a session id the book knows
  // nothing about; flagship deliveries match attempts in the book.
  // The adapter parses only after verification, so: verify first
  // (cheap, fail-closed), then route by the parsed session.
  if (!ctx.adapter.verifyWebhookSignature(rawBody, signatureHeader, now)) {
    return { outcome: "rejected_unverified", detail: "signature verification failed — event rejected, nothing processed", result: null };
  }
  const event = ctx.adapter.parseWebhookEvent(rawBody);
  const direct = event?.provider_session_id ? ctx.direct_sessions.get(event.provider_session_id) : undefined;
  if (!direct) {
    const res = await receiveWebhook(ctx.book, r, ctx.adapter, rawBody, signatureHeader, now);
    if (res.outcome === "settled" || res.outcome === "payment_failed") save(ctx, r);
    // S-E4: "settled" is the engine's fresh-settlement outcome only —
    // a replay answers duplicate_delivery and never reaches this line.
    if (res.outcome === "settled" && res.purchase) {
      await fireConfirmation(ctx, res.purchase, catalogueProduct(res.purchase.product_kind).label, null, now);
    }
    return { outcome: res.outcome, detail: res.detail, result: null };
  }

  // Direct session settlement (membership / annual / starter).
  const base: WiredCheckoutResult = {
    door: direct.door, label: direct.door, price: direct.price, price_reason: direct.reason,
    provider_session_id: direct.provider_session_id, session_url: null, attempt_id: null,
    status: "awaiting_payment", detail: "", purchase_id: null, bridge_redeemed: null, statement: null,
  };
  if (!event || event.provider_session_id !== direct.provider_session_id) {
    return { outcome: "unmatched", detail: "that payment report did not match this checkout — nothing settled", result: base };
  }
  if (event.kind === "payment_failed") {
    direct.status = "payment_failed";
    appendWebhookLog(ctx.book, "stripe", event.event_id ?? null, "payment_failed", true,
      `direct ${direct.door} session ${direct.provider_session_id}: payment failed — no charge`, now);
    if (direct.membership) {
      const person = getPerson(r, direct.person_id);
      openFailureCase(ctx.book, r.business_id, {
        state: "declined", person_id: direct.person_id, account_id: person.account_ids[0],
        attempt_id: direct.attempt_key, expected_amount: direct.price,
        note: "the membership payment was declined at the provider — no charge was made",
      }, now);
    }
    return { outcome: "payment_failed", detail: "Your payment didn't go through — no charge was made, and nothing was added to your account. You can try again at the same price.", result: { ...base, status: "payment_failed" } };
  }
  if (event.kind !== "settlement" || event.amount_minor !== Math.round(direct.price * 100)) {
    return { outcome: "unmatched", detail: "that payment report did not settle this checkout — nothing was added to your account", result: base };
  }
  const person = getPerson(r, direct.person_id);
  // Replay guard (the flagship path gets this from the engine's
  // processed-events book; direct sessions settle through the
  // engine's product entries, which do not dedupe): a delivery whose
  // transaction already settled this person is a duplicate — answer
  // it as one, settle nothing again, send nothing again (S-E4's
  // replay rule rides on this too).
  if (
    event.provider_transaction_id &&
    person.purchases.some((p) => p.provider_transaction_id === event.provider_transaction_id)
  ) {
    appendWebhookLog(ctx.book, "stripe", event.event_id ?? null, "duplicate_delivery", true,
      `direct ${direct.door} session ${direct.provider_session_id}: transaction already settled — duplicate answered, nothing re-settled`, now);
    return {
      outcome: "duplicate_delivery",
      detail: "that payment was already settled — nothing was added twice",
      result: { ...base, status: "settled", statement: wiredStatement(ctx, direct.person_id, now) },
    };
  }
  let purchaseId: string | null = null;
  let bridgeRedeemed: number | null = null;
  if (direct.membership) {
    const enrolled = enrolMember(r, direct.person_id, direct.membership.req, direct.membership.resolved, now, undefined, event.provider_transaction_id);
    purchaseId = enrolled.purchase.purchase_id;
    // S-C8 launch-required: the founding wall's consent is
    // captured at founding settlement — the answer the buyer gave
    // at checkout (explicit opt-in; an explicit no is a REFUSED
    // record; never asked leaves no record at all).
    if (enrolled.membership.tier === "founding" && direct.wall) {
      captureWallConsent(r, direct.person_id,
        direct.wall.granted ? "granted" : "refused",
        new Date(now).toISOString(), "founding_settlement",
        direct.wall.display_name ?? null);
    }
    const membershipAttemptKeys = new Set(
      [...ctx.direct_sessions.values()].filter((s) => s.membership).map((s) => s.attempt_key),
    );
    resolveOpenDeclinedCasesForAttempts(ctx.book, direct.person_id, membershipAttemptKeys, now);
    // B-11: bridge redemption rides the first annual premium — when
    // the buyer's bridge window is open, the standing credit redeems
    // against this annual purchase, recorded by the engine.
    if (direct.membership.req.billing_form === "annual") {
      const open = person.purchases.find((p) => p.credit_state === "open");
      if (open) {
        const before = open.credit_redeemed_amount ?? 0;
        redeemBridgeCredit(r, direct.person_id, open.purchase_id, purchaseId, now, direct.price);
        bridgeRedeemed = (open.credit_redeemed_amount ?? 0) - before;
      }
    }
  } else {
    const purchase = recordStarterPurchase(r, person, {
      paymentIdentityId: ctx.payment_identity_id,
      providerTransactionId: event.provider_transaction_id,
      priceReason: direct.reason,
    }, now);
    startStarter(r, person, now, "standalone");
    purchaseId = purchase.purchase_id;
  }
  direct.status = "settled";
  direct.settled_purchase_id = purchaseId;
  appendWebhookLog(ctx.book, "stripe", event.event_id ?? null, "settled", true,
    `direct ${direct.door} session ${direct.provider_session_id}: settled as ${purchaseId ?? "a purchase"}`, now);
  save(ctx, r);
  // S-E4: exactly one confirmation email for this settlement; the
  // driver's transaction-id guard makes a replayed delivery a no-op.
  const settledPurchase = purchaseId
    ? person.purchases.find((p) => p.purchase_id === purchaseId) ?? null
    : null;
  if (settledPurchase) {
    await fireConfirmation(ctx, settledPurchase, direct.label, bridgeRedeemed, now);
  }
  return {
    outcome: "settled",
    detail: "Paid and settled — everything below is on your account now.",
    result: {
      ...base, status: "settled", purchase_id: purchaseId, bridge_redeemed: bridgeRedeemed,
      statement: wiredStatement(ctx, direct.person_id, now),
    },
  };
}

// ——— S-B2b (G1 plan Stage 2): the refund rail, wired ———
// B2a wired settlement; B2b wires the money-out paths onto the same
// context: the buyer's recorded refund remedies (duplicate charges,
// mismatches, window-voids — recorded by the engine at settlement)
// execute through the Adapter under the remedy's idempotency key,
// and the buyer's failure cases read as the failure-case surface
// (the dunning view: what failed, in customer words, and what
// happens next). Remedies live in the CheckoutBook (process state,
// the stated B2a seam); the rail's execution mutates the remedy in
// place, and a re-execution is refused by the engine as
// already_executed — the provider is never charged twice for one
// remedy.

import { buyerFailureViews, type FailureView } from "./failures";
import {
  executeRefundRemedy, type RefundExecutionResult,
} from "./refunds";
import type { RefundRemedy } from "./checkout-flow";

export type { FailureView, RefundExecutionResult };
export type WiredRemedy = RefundRemedy;

/** The buyer's recorded refund remedies, newest first. */
export function wiredRefundRemedies(ctx: WiredContext, personId: string): RefundRemedy[] {
  return ctx.book.refund_remedies
    .filter((x) => x.person_id === personId)
    .slice()
    .reverse();
}

/** Execute ONE of the buyer's remedies through the provider rail.
 *  A remedy that is not the buyer's is refused here, before the
 *  engine is touched. */
export async function executeWiredRefund(
  ctx: WiredContext, personId: string, remedyId: string, now: number,
): Promise<RefundExecutionResult> {
  const remedy = ctx.book.refund_remedies.find((x) => x.remedy_id === remedyId);
  if (!remedy) throw new Error(`unknown refund remedy ${remedyId}`);
  if (remedy.person_id !== personId) {
    throw new Error(`refund remedy ${remedyId} does not belong to this buyer`);
  }
  const r = load(ctx);
  const result = await executeRefundRemedy(ctx.book, r, ctx.adapter, remedyId, now);
  save(ctx, r);
  return result;
}

/** The buyer's failure-case surface (dunning view). */
export function wiredFailureViews(ctx: WiredContext, personId: string): FailureView[] {
  return buyerFailureViews(ctx.book, personId);
}

// ——— S-B2b: the direct doors' attempt record (design of record) ———
//
// The flagship door's attempts live in the CheckoutBook because the
// book's attempt type is flagship-shaped by construction
// (CheckoutAttempt.product: FlagshipProduct, a resolver snapshot, a
// credit plan) — a membership cycle or a Starter purchase cannot
// honestly fill those fields, and inventing flagship-shaped values
// for them would corrupt the book the close reads.
//
// So the direct doors keep their attempt records HERE, in the wired
// slice, in the same lifecycle vocabulary (open → settled /
// payment_failed, the settled purchase id recorded), and their
// deliveries are journalled into the SAME webhook_log the flagship
// path writes (appendWebhookLog) — one delivery journal for the
// whole system. If a future slice generalizes CheckoutAttempt
// beyond the flagship shape, these records fold into the book then;
// until then this split is the design, not an omission — the
// audit's "no attempt seam" gap is closed by this record plus the
// journal, and directAttemptRecords is the read the close and any
// audit use.
export interface DirectAttemptRecord {
  provider_session_id: string;
  attempt_key: string;
  door: WiredDoorId;
  person_id: string;
  price: number;
  price_reason: string;
  status: "open" | "settled" | "payment_failed";
  settled_purchase_id: string | null;
  created_at: string;
}

export function directAttemptRecords(ctx: WiredContext): DirectAttemptRecord[] {
  return [...ctx.direct_sessions.values()].map((s) => ({
    provider_session_id: s.provider_session_id,
    attempt_key: s.attempt_key,
    door: s.door,
    person_id: s.person_id,
    price: s.price,
    price_reason: s.reason,
    status: s.status,
    settled_purchase_id: s.settled_purchase_id,
    created_at: s.created_at,
  }));
}
