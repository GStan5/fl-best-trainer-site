// Preview checkout walk — ONE customer-shaped, end-to-end pass
// through the purchase-system engine, built for the checkout
// preview page (pages/checkout-preview). Preview only: no live
// keys, no network, no database, no emails. The Stripe Adapter is
// constructed with clearly-fake fixture secrets (the same fixture
// convention payments.test.ts uses — a fixture string is not a
// credential and authenticates to nothing) and an INJECTED
// in-process transport double below, so no call ever leaves this
// process.
//
// THE WALK, door to ownership:
//   door → resolvePrice / resolveMembershipPrice (the price AND
//   its printed reason, before any payment) → a provider session
//   through StripePaymentsAdapter carrying exactly that amount →
//   the provider outcome (paid / declined) → settlement by a
//   properly SIGNED Stripe-shaped webhook payload, verified by
//   the Adapter's own signature check → the engine's settlement
//   path → the account statement (accountStatement) saying what
//   the buyer now owns.
//
// SEAMS, stated plainly (found while building this slice — the
// engine was NOT modified to close them):
//   - Flagship doors settle through checkout-flow's receiveWebhook
//     end to end: beginCheckout mints the attempt, and the signed
//     webhook runs applySettlement → runSettlementEffects (credit
//     spend, referral count, bridge grant) inside the engine.
//   - Membership and Starter have NO CheckoutBook attempt: the
//     checkout book's attempts are flagship-only (beginCheckout
//     takes a FlagshipProduct). Their sessions are therefore
//     created through the Adapter directly by this driver, their
//     signed webhooks are verified and parsed by the Adapter here,
//     and settlement calls the engine's own settlement entries for
//     those products — enrolMember (membership-flows.ts),
//     recordStarterPurchase (resolver.ts), and startStarter
//     (spine.ts). A declined MEMBERSHIP payment opens a failure
//     case in the book under this driver's own attempt key — the
//     same `declined` state a declined Flagship payment opens,
//     granting nothing, closed by a later settled membership
//     purchase (checkout-flow's
//     resolveOpenDeclinedCasesForAttempts). A declined Starter
//     payment opens no case; it simply grants nothing, which the
//     tests pin.

import { createHmac } from "./node-hmac";
import { PURCHASE_CONFIG as C, catalogueProduct, membershipTier } from "./config";
import {
  beginCheckout, createCheckoutBook, openFailureCase, receiveWebhook,
  resolveOpenDeclinedCasesForAttempts,
  type CheckoutBook,
} from "./checkout-flow";
import { accountStatement } from "./referral";
import {
  enrolMember, resolveMembershipPrice,
  type EnrolmentRequest, type MembershipResolved,
} from "./membership-flows";
import {
  StripePaymentsAdapter, type StripeTransport,
} from "./payments";
import { directBuySurface, recordStarterPurchase, resolvePrice } from "./resolver";
import { createAccount, createRegistry, getPerson, startStarter } from "./spine";
import type {
  FlagshipProduct, MembershipTierId, Person, ProductKind, Registry,
} from "./types";

// ——— Fixture identity (clearly fake; authenticates to nothing) ———

export const PREVIEW_FAKE_SECRET_KEY = "sk_test_preview_fixture_not_a_key";
export const PREVIEW_FAKE_WEBHOOK_SECRET = "whsec_preview_fixture_not_a_secret";
export const PREVIEW_CHECKOUT_NOW = new Date("2026-12-15T15:00:00Z").getTime();
export const PREVIEW_BASE_URL = "https://preview.example.test";
export const PREVIEW_PERSON_EMAIL = "walker@preview.example.test";

// ——— The in-process transport double ———
// Implements the Adapter's StripeTransport seam. It answers session
// creation the way Stripe's API does (an id, a hosted-page url, a
// status), records every request so tests can read exactly what the
// Adapter sent, and — acting as the provider — produces properly
// signed webhook payloads for the outcome a walk chooses. Purely
// in-process: no fetch, no network, no timers.

export interface PreviewTransportSession {
  provider_session_id: string;
  amount_minor: number;
  currency: string;
  metadata: Record<string, string>;
}

export class PreviewStripeTransport {
  readonly requests: Parameters<StripeTransport>[0][] = [];
  readonly sessions = new Map<string, PreviewTransportSession>();
  private seq = 0;
  private eventSeq = 0;
  private readonly webhookSecret: string;

  constructor(webhookSecret: string) {
    this.webhookSecret = webhookSecret;
  }

  /** The StripeTransport this double exposes to the Adapter. */
  readonly transport: StripeTransport = async (req) => {
    this.requests.push(req);
    if (req.method === "POST" && req.path === "/checkout/sessions") {
      const id = `cs_preview_${++this.seq}`;
      const session: PreviewTransportSession = {
        provider_session_id: id,
        amount_minor: Number(req.form["line_items[0][price_data][unit_amount]"] ?? "0"),
        currency: (req.form["line_items[0][price_data][currency]"] ?? "usd").toUpperCase(),
        metadata: Object.fromEntries(
          Object.entries(req.form)
            .filter(([k]) => k.startsWith("metadata["))
            .map(([k, v]) => [k.slice("metadata[".length, -1), v]),
        ),
      };
      this.sessions.set(id, session);
      return {
        status: 200,
        body: { id, url: `https://pay.preview.invalid/session/${this.seq}`, status: "open" },
      };
    }
    if (req.method === "POST" && req.path === "/refunds") {
      // S-B2b: the refund rail runs through the same Adapter, so the
      // double serves refunds the way Stripe does — an id and a
      // succeeded status — and the request stays in `requests` for
      // the walks to inspect (amount, payment intent, idempotency).
      const id = `re_preview_${++this.seq}`;
      return { status: 200, body: { id, status: "succeeded" } };
    }
    if (req.method === "GET" && req.path.startsWith("/checkout/sessions/")) {
      const id = decodeURIComponent(req.path.slice("/checkout/sessions/".length));
      const session = this.sessions.get(id);
      if (!session) return { status: 404, body: { error: { message: "no such session" } } };
      return {
        status: 200,
        body: { id, status: "open", payment_status: "unpaid", amount_total: session.amount_minor, currency: session.currency.toLowerCase() },
      };
    }
    return { status: 400, body: { error: { message: `preview transport does not serve ${req.method} ${req.path}` } } };
  };

  /** Stripe's documented signing scheme, applied by the "provider":
   *  HMAC-SHA256 over "<unix seconds>.<raw body>", header
   *  "t=<ts>,v1=<hex>" — the exact scheme the Adapter verifies. */
  sign(rawBody: string, now: number): string {
    const t = Math.floor(now / 1000);
    const v1 = createHmac("sha256", this.webhookSecret).update(`${t}.${rawBody}`, "utf8").digest("hex");
    return `t=${t},v1=${v1}`;
  }

  /** The webhook payload the provider would POST for an outcome. */
  webhookFor(
    providerSessionId: string, outcome: "paid" | "declined", now: number,
  ): { rawBody: string; signatureHeader: string } {
    const session = this.sessions.get(providerSessionId);
    if (!session) throw new Error(`preview transport has no session ${providerSessionId}`);
    const eventId = `evt_preview_${++this.eventSeq}`;
    const body = outcome === "paid"
      ? {
          id: eventId,
          type: "checkout.session.completed",
          data: {
            object: {
              id: providerSessionId,
              payment_status: "paid",
              payment_intent: `pi_preview_${providerSessionId}`,
              amount_total: session.amount_minor,
              currency: session.currency.toLowerCase(),
              metadata: session.metadata,
            },
          },
        }
      : {
          id: eventId,
          type: "checkout.session.async_payment_failed",
          data: { object: { id: providerSessionId, payment_status: "unpaid" } },
        };
    const rawBody = JSON.stringify(body);
    return { rawBody, signatureHeader: this.sign(rawBody, now) };
  }
}

// ——— Doors ———

export type PreviewDoorId =
  | "flagship_package"
  | "flagship_program_only"
  | "starter"
  | "membership_core"
  | "membership_top"
  | "membership_founding";

export interface PreviewDoorOption {
  door: PreviewDoorId;
  label: string;
  price: number;
  list_price: number | null;
  /** The resolver's one-sentence reason — printed BEFORE paying. */
  reason: string;
  note: string;
}

const FLAGSHIP_PRODUCT: Partial<Record<PreviewDoorId, FlagshipProduct>> = {
  flagship_package: "package",
  flagship_program_only: "program_only",
};

const MEMBERSHIP_TIER: Partial<Record<PreviewDoorId, MembershipTierId>> = {
  membership_core: "core",
  membership_top: "top",
  membership_founding: "founding",
};

function membershipRequest(tier: MembershipTierId, paymentIdentityId: string): EnrolmentRequest {
  return { road: "direct", tier, billing_form: "cycle", payment_identity_id: paymentIdentityId };
}

/** Every door the walk offers, priced by the engine's own resolvers
 *  at `now`, each with the reason the buyer reads before paying. */
export function previewDoorOptions(walk: PreviewWalk, now: number): PreviewDoorOption[] {
  const person = getPerson(walk.registry, walk.person_id);
  const options: PreviewDoorOption[] = [];
  for (const door of ["flagship_package", "flagship_program_only"] as const) {
    const product = FLAGSHIP_PRODUCT[door]!;
    // directBuySurface is the surface a buyer at this door sees:
    // the resolver's price + reason, plus the doors beside it.
    const surface = directBuySurface(person, product, now);
    options.push({
      door,
      label: catalogueProduct(door).label,
      price: surface.resolved.price,
      list_price: surface.resolved.list_price,
      reason: surface.resolved.reason,
      note: door === "flagship_package"
        ? "The package: the program, 3 premium months free, credit for what you pay toward your first annual premium, and a free side plan of your choice."
        : "Program only: the program, 3 premium months free, and credit for what you pay toward your first annual premium. No free side plan on this door.",
    });
  }
  options.push({
    door: "starter",
    label: catalogueProduct("starter").label,
    price: C.starter_price,
    list_price: C.starter_price,
    reason: `Starter is $${C.starter_price}, once — finishing it earns the completer price on Flagship, with no clock on it.`,
    note: "Starter on its own. (The $37 first premium month is a different door — it is a membership price, never Starter's price.)",
  });
  for (const door of ["membership_core", "membership_top", "membership_founding"] as const) {
    const tier = MEMBERSHIP_TIER[door]!;
    const resolved = resolveMembershipPrice(
      walk.registry, person, membershipRequest(tier, walk.payment_identity_id), now,
    );
    const row = membershipTier(resolved.tier);
    options.push({
      door,
      label: `Membership — ${row.descriptor} tier, one 4-week cycle`,
      price: resolved.price,
      list_price: resolved.list_price,
      reason: resolved.reason,
      note: resolved.founding
        ? "Founding: the top tier at $92 a cycle, 20 spots — the cap is the engine's, checked again at settlement."
        : door === "membership_founding"
          ? "Founding is $92 a cycle for the top tier, 20 spots — but only while its offer window is open. It has not opened (no launch date is set), so this door today is the top tier at its own price, with the reason above. The engine resolves it; nothing here invents a founding price."
          : `One 4-week cycle of the ${row.descriptor} tier. It bills every 4 weeks while it runs, and you can cancel any time.`,
    });
  }
  return options;
}

// ——— The walk state ———

interface DirectSession {
  provider_session_id: string;
  attempt_key: string; // this driver's own attempt key (the session's metadata key; not a CheckoutBook attempt)
  door: PreviewDoorId;
  price: number;
  reason: string;
  membership?: { req: EnrolmentRequest; resolved: MembershipResolved };
}

export interface PreviewWalk {
  registry: Registry;
  book: CheckoutBook;
  adapter: StripePaymentsAdapter;
  transport: PreviewStripeTransport;
  person_id: string;
  email: string;
  payment_identity_id: string;
  base_url: string;
  direct_sessions: Map<string, DirectSession>;
  private_seq: number;
}

/** A fresh walk: one synthetic person who arrived through the
 *  account-creation door (so their first-week window is open, the
 *  way a real buyer's would be), the engine's registry and checkout
 *  book, and the Stripe Adapter wired to the fake transport. */
export function createPreviewWalk(now: number = PREVIEW_CHECKOUT_NOW): PreviewWalk {
  const registry = createRegistry();
  const person = createAccount(registry, "acct-preview-walker", PREVIEW_PERSON_EMAIL, now);
  const transport = new PreviewStripeTransport(PREVIEW_FAKE_WEBHOOK_SECRET);
  const adapter = new StripePaymentsAdapter({
    secret_key: PREVIEW_FAKE_SECRET_KEY,
    webhook_secret: PREVIEW_FAKE_WEBHOOK_SECRET,
    transport: transport.transport,
  });
  return {
    registry,
    book: createCheckoutBook(),
    adapter,
    transport,
    person_id: person.person_id,
    email: PREVIEW_PERSON_EMAIL,
    payment_identity_id: "card-preview-walker",
    base_url: PREVIEW_BASE_URL,
    direct_sessions: new Map(),
    private_seq: 0,
  };
}

export function previewPerson(walk: PreviewWalk): Person {
  return getPerson(walk.registry, walk.person_id);
}

// ——— Begin: price, reason, provider session ———

export interface PreviewCheckout {
  door: PreviewDoorId;
  label: string;
  price: number;
  list_price: number | null;
  /** Printed BEFORE paying — the fairness constitution's line. */
  price_reason: string;
  provider_session_id: string;
  session_url: string | null;
  attempt_id: string | null; // flagship attempts live in the checkout book; other doors have none (see the seam note)
  status: "awaiting_payment" | "settled" | "payment_failed" | "rejected_unverified";
  detail: string;
  purchase_id: string | null;
  failure_case_state: string | null; // the engine failure case's state, where one opened
  statement: PreviewStatement | null; // set once settled
}

export async function beginPreviewCheckout(
  walk: PreviewWalk, door: PreviewDoorId, now: number,
): Promise<PreviewCheckout> {
  const option = previewDoorOptions(walk, now).find((o) => o.door === door);
  if (!option) throw new Error(`unknown preview door ${door}`);
  const person = previewPerson(walk);

  const flagship = FLAGSHIP_PRODUCT[door];
  if (flagship) {
    // The engine's own session path: ONE resolver call inside
    // beginCheckout prices the buyer, snapshots it on the attempt,
    // and the Adapter opens the session for exactly that amount.
    const { attempt, session_url } = await beginCheckout(
      walk.book, walk.registry, walk.adapter, walk.person_id, flagship, now,
      { base_url: walk.base_url },
    );
    return {
      door, label: option.label,
      price: attempt.resolved.price, list_price: attempt.resolved.list_price,
      price_reason: attempt.resolved.reason,
      provider_session_id: attempt.provider_session_id,
      session_url, attempt_id: attempt.attempt_id,
      status: "awaiting_payment",
      detail: "Your price is set and shown above. Paying is the next thing that happens — nothing is yours yet, and nothing has been charged.",
      purchase_id: null, failure_case_state: null, statement: null,
    };
  }

  // Membership / Starter: no CheckoutBook attempt exists for these
  // kinds (see the seam note), so the session is created through
  // the Adapter directly, for the resolver's amount, with this
  // driver's own attempt key in the metadata.
  const attemptKey = `preview-${door}-${++walk.private_seq}`;
  let membership: DirectSession["membership"];
  let productKind: ProductKind = "starter";
  if (door === "starter") {
    productKind = "starter";
  } else {
    const tier = MEMBERSHIP_TIER[door]!;
    const req = membershipRequest(tier, walk.payment_identity_id);
    const resolved = resolveMembershipPrice(walk.registry, person, req, now);
    membership = { req, resolved };
    productKind = "membership_cycle";
  }
  const session = await walk.adapter.createCheckoutSession({
    business_id: walk.registry.business_id,
    attempt_id: attemptKey,
    idempotency_key: `${walk.registry.business_id}:${attemptKey}`,
    account_id: person.account_ids[0],
    person_id: person.person_id,
    product_kind: productKind,
    door: "none",
    amount: option.price,
    currency: "USD",
    base_url: walk.base_url,
  });
  walk.direct_sessions.set(session.provider_session_id, {
    provider_session_id: session.provider_session_id,
    attempt_key: attemptKey,
    door, price: option.price, reason: option.reason, membership,
  });
  return {
    door, label: option.label,
    price: option.price, list_price: option.list_price, price_reason: option.reason,
    provider_session_id: session.provider_session_id,
    session_url: session.url, attempt_id: null,
    status: "awaiting_payment",
    detail: "Your price is set and shown above. Paying is the next thing that happens — nothing is yours yet, and nothing has been charged.",
    purchase_id: null, failure_case_state: null, statement: null,
  };
}

// ——— The statement: what the buyer owns ———

export type AccountStatement = ReturnType<typeof accountStatement>;

export interface PreviewStatement {
  account: AccountStatement;
  owns: string[]; // one plain line per entitlement the buyer now holds
  credit_basis: number | null; // the Flagship credit basis standing on the latest Flagship purchase
  bridge_covered_cycles: number; // cycles the bridge covers (the free premium months)
  next_cycle_charge: { amount: number; starts_at: string } | null; // the first cycle the member pays for themselves
}

/** The settled state, read from the engine's own statement
 *  (accountStatement) plus the membership cycle records. */
export function previewStatement(walk: PreviewWalk, now: number): PreviewStatement {
  const person = previewPerson(walk);
  const account = accountStatement(person, now);
  const flagshipBuys = person.purchases.filter(
    (b) => b.product_kind === "flagship_package" || b.product_kind === "flagship_program_only",
  );
  const latest = flagshipBuys[flagshipBuys.length - 1] ?? null;
  const m = person.membership;
  const nextPaid = m?.cycles.find((cy) => cy.covered_by === "member" && cy.charge_amount > 0) ?? null;
  return {
    account,
    owns: account.entitlement_lines.map((l) => `${l.label} — ${l.status_word}: ${l.detail}`),
    credit_basis: latest?.credit_basis ?? null,
    bridge_covered_cycles: m ? m.cycles.filter((cy) => cy.covered_by === "bridge").length : 0,
    next_cycle_charge: nextPaid ? { amount: nextPaid.charge_amount, starts_at: nextPaid.starts_at } : null,
  };
}

// ——— Pay: the provider outcome, settled by signed webhook ———

/**
 * Complete (or decline) the payment for a begun checkout. The
 * transport — acting as the provider — reports the outcome as a
 * signed webhook payload; settlement runs ONLY through the
 * Adapter's signature verification into the engine's settlement
 * entries. `tamper: true` corrupts the signature: the delivery is
 * rejected and nothing settles.
 */
export async function completePreviewPayment(
  walk: PreviewWalk, checkout: PreviewCheckout,
  outcome: "paid" | "declined", now: number,
  opts: { tamper?: boolean } = {},
): Promise<PreviewCheckout> {
  const delivery = walk.transport.webhookFor(checkout.provider_session_id, outcome, now);
  const signatureHeader = opts.tamper
    ? delivery.signatureHeader.replace(/v1=[0-9a-f]/, (m) => `v1=${m.endsWith("0") ? "1" : "0"}`)
    : delivery.signatureHeader;

  // Flagship doors: the engine's webhook is the whole settlement
  // path — verification, matching, the record, and
  // runSettlementEffects (credit spend, referral, bridge grant).
  if (checkout.attempt_id) {
    const res = await receiveWebhook(
      walk.book, walk.registry, walk.adapter, delivery.rawBody, signatureHeader, now,
    );
    const attempt = walk.book.attempts.find((a) => a.attempt_id === checkout.attempt_id);
    const failureCase = walk.book.failure_cases.find(
      (c) => c.attempt_id === checkout.attempt_id && c.resolved_at === null,
    ) ?? walk.book.failure_cases.filter((c) => c.attempt_id === checkout.attempt_id).at(-1) ?? null;
    if (res.outcome === "settled") {
      return {
        ...checkout, status: "settled", purchase_id: res.purchase?.purchase_id ?? null,
        detail: "Paid and settled — everything below is on your account now.",
        statement: previewStatement(walk, now),
      };
    }
    if (res.outcome === "payment_failed") {
      return {
        ...checkout, status: "payment_failed",
        failure_case_state: failureCase?.state ?? "declined",
        detail: "Your payment didn't go through — no charge was made, and nothing was added to your account. You can try again at the same price.",
      };
    }
    void attempt;
    return {
      ...checkout,
      status: res.outcome === "rejected_unverified" ? "rejected_unverified" : checkout.status,
      detail: res.outcome === "rejected_unverified"
        ? "That payment report could not be verified, so it was rejected — nothing settled, and no charge was recorded against your account from it."
        : res.detail,
    };
  }

  // Membership / Starter doors: verify and parse through the
  // Adapter here (the checkout book has no attempt to match), then
  // settle through the engine's own entry for the product.
  const direct = walk.direct_sessions.get(checkout.provider_session_id);
  if (!direct) throw new Error(`no preview session ${checkout.provider_session_id}`);
  if (!walk.adapter.verifyWebhookSignature(delivery.rawBody, signatureHeader, now)) {
    return {
      ...checkout, status: "rejected_unverified",
      detail: "That payment report could not be verified, so it was rejected — nothing settled, and no charge was recorded against your account from it.",
    };
  }
  const event = walk.adapter.parseWebhookEvent(delivery.rawBody);
  if (!event || event.provider_session_id !== checkout.provider_session_id) {
    return { ...checkout, detail: "That payment report did not match this checkout — nothing settled." };
  }
  if (event.kind === "payment_failed") {
    // A declined MEMBERSHIP payment opens a failure case in the
    // checkout book, the same way a declined Flagship payment does
    // (checkout-flow's webhook path): the case stands open in
    // `declined` — the retry-at-the-same-price remedy — until a
    // settled membership purchase closes it, and the decline
    // grants nothing: no record, no membership, no charge. The
    // case is keyed to this driver's own attempt key (the book's
    // attempts are flagship-only). A declined Starter payment
    // opens no case; it simply grants nothing.
    let failureCaseState: string | null = null;
    if (direct.membership) {
      const person = previewPerson(walk);
      const failureCase = openFailureCase(walk.book, walk.registry.business_id, {
        state: "declined",
        person_id: walk.person_id,
        account_id: person.account_ids[0],
        attempt_id: direct.attempt_key,
        expected_amount: direct.price,
        note: "the membership payment was declined at the provider — no charge was made",
      }, now);
      failureCaseState = failureCase.state;
    }
    return {
      ...checkout, status: "payment_failed",
      failure_case_state: failureCaseState,
      detail: "Your payment didn't go through — no charge was made, and nothing was added to your account. You can try again at the same price.",
    };
  }
  if (event.kind !== "settlement" || event.amount_minor !== Math.round(direct.price * 100)) {
    return { ...checkout, detail: "That payment report did not settle this checkout — nothing was added to your account." };
  }

  const person = previewPerson(walk);
  let purchaseId: string | null = null;
  if (direct.membership) {
    // enrolMember is the membership settlement entry: it re-checks
    // the founding cap at settlement, records the purchase, starts
    // (or converts) the membership, and materializes its cycles.
    const enrolled = enrolMember(
      walk.registry, walk.person_id, direct.membership.req, direct.membership.resolved,
      now, undefined, event.provider_transaction_id,
    );
    purchaseId = enrolled.purchase.purchase_id;
    // A settled membership purchase closes the buyer's open
    // declined cases from earlier membership attempts — the
    // declined state's remedy (try again at the same price) has
    // run its course, exactly as a flagship settlement closes
    // its own.
    const membershipAttemptKeys = new Set(
      [...walk.direct_sessions.values()].filter((s) => s.membership).map((s) => s.attempt_key),
    );
    resolveOpenDeclinedCasesForAttempts(walk.book, walk.person_id, membershipAttemptKeys, now);
  } else {
    // Starter's settlement pair: the purchase record (resolver.ts's
    // recordStarterPurchase — the starter kind's builder) and the
    // spine record (startStarter), the same record-then-start
    // pairing enrolMember runs for membership.
    const purchase = recordStarterPurchase(walk.registry, person, {
      paymentIdentityId: walk.payment_identity_id,
      providerTransactionId: event.provider_transaction_id,
      priceReason: direct.reason,
    }, now);
    startStarter(walk.registry, person, now, "standalone");
    purchaseId = purchase.purchase_id;
  }
  return {
    ...checkout, status: "settled", purchase_id: purchaseId,
    detail: "Paid and settled — everything below is on your account now.",
    statement: previewStatement(walk, now),
  };
}

/** The resolver's price for a Flagship product, exposed for the
 *  page's door list so it never re-prices on its own. */
export function previewFlagshipPrice(walk: PreviewWalk, product: FlagshipProduct, now: number) {
  return resolvePrice(previewPerson(walk), product, now);
}
