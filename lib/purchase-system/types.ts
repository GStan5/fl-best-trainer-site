// Purchase-system record shapes — preview/mock only: state lives in memory
// behind these shapes, which mirror the real tables the launch build will
// persist (identity spine, window, price_lock, purchases, credit ledger,
// referral counters, guarantee claims, promo windows). No database.

export type ProductKind = "package" | "program_only";

// The price states the resolver can return. PROMO is Phase 4; the rest are
// the decided fairness states. "list" is the absence of any entitlement.
export type PriceState =
  | "window"
  | "lock_return"
  | "trial_early"
  | "completer"
  | "promo"
  | "list";

export type WindowDoor = "guide_download" | "account_creation";

// ——— Identity spine ———
// One PERSON, possibly several accounts. The window, the completer price,
// promo eligibility, and referral counting all key to the person, never to
// an account — a second account for the same human finds the same record.
export interface Person {
  person_id: string;
  account_ids: string[];
  emails: string[];
  // Payment identities (card fingerprints) this person has paid with.
  payment_identity_ids: string[];
  window: WindowRecord | null;
  lock: LockRecord | null;
  starter: StarterRecord | null;
  trial: TrialRecord | null;
  purchases: PurchaseRecord[];
  credits: CreditEntry[];
  referral: ReferralMemberState;
  // First-touch attribution: set once, by the first referral link touch,
  // and never overwritten (Stan slice rule).
  referred_by_person_id: string | null;
  referred_via_code: string | null;
  created_at: string; // ISO
}

export interface WindowRecord {
  opened_at: string; // ISO
  closes_at: string; // ISO (opened_at + window_days)
  door: WindowDoor; // recorded for measurement only; never prices anything
  consumed_at: string | null; // set when a purchase is made under it
}

export type LockStatus = "claimed_unarmed" | "armed" | "return_open" | "spent" | "closed";

export interface LockRecord {
  locked_package_price: number; // stored ON the record — honored across later price changes
  armed_at: string | null;
  return_opens_at: string | null;
  return_closes_at: string | null;
  status: LockStatus;
}

export interface StarterRecord {
  started_at: string;
  completed_at: string | null; // completer price is live from this moment, no clock on it
}

export interface TrialRecord {
  started_at: string;
  completes_at: string;
  completed_at: string | null;
}

export interface PurchaseRecord {
  purchase_id: string;
  product: ProductKind;
  price_paid: number;
  price_state: PriceState;
  purchased_at: string; // ISO
  payment_identity_id: string;
  refunded_at: string | null; // full refund only; a guarantee CREDIT is not a refund
  // Guarantee bookkeeping (Phase 2): set when the purchase's Flagship
  // ownership has ended via a settled cash-guarantee claim.
  ownership_ended_at: string | null;
}

// ——— Credit ledger (G71 machinery; referral credit is the adopted new type) ———
export type CreditType =
  | "membership_guarantee"
  | "completion"
  | "price_protection"
  | "referral";

export type CreditStatus = "pending" | "vested" | "revoked";

export interface CreditEntry {
  credit_id: string;
  type: CreditType;
  amount: number;
  status: CreditStatus;
  reason: string; // one sentence, printed on the account statement
  created_at: string; // ISO
  vested_at: string | null;
  // For pending referral thank-yous: the other side of the pair, so vesting
  // and step-back always move both entries together.
  pair_person_id: string | null;
  pair_event_key: string | null;
}

// ——— Referral (Phase 3) ———
export interface SidePlanGrant {
  grant_id: string;
  // The plan granted, or null while banked (member owns the whole shelf —
  // the unlock waits for a future plan, per the adopted design).
  plan_id: string | null;
  banked: boolean;
  status: "granted" | "redeemed" | "revoked";
  source_purchase_id: string; // the friend's purchase that earned it
  granted_at: string;
  redeemed_at: string | null;
}

export interface ReferralMemberState {
  code: string; // the member's standing referral link code
  referred_buyers: number; // counted purchases (first Flagship buys by new people)
  pending_thank_you_keys: string[]; // event keys with a $10 still pending
  grants: SidePlanGrant[];
  owned_plan_ids: string[]; // side plans this person owns (any source)
}

export interface ReferralTouch {
  code: string;
  referrer_person_id: string;
  visitor_key: string; // spine visitor signal (email when known)
  touched_at: string;
}

// ——— Guarantee (Phase 2) ———
export type GuaranteeStatus =
  | "no_purchase"
  | "in_block" // hoop not yet met (baseline and/or 12 satisfied sessions)
  | "awaiting_retest" // hoop met, Day-42 retest not yet submitted
  | "not_first_retest" // a retest was submitted, but it is not the FIRST one — later retests never create a claim (§8)
  | "eligible" // nothing improved; inside the 30-day claim window
  | "progress_made" // any variable improved — no claim, ever, on this purchase
  | "claim_window_lapsed" // 30 days passed unclaimed; the guarantee closed
  | "claimed"
  | "settled";

export interface GuaranteeClaim {
  claim_id: string;
  purchase_id: string;
  status: GuaranteeStatus;
  refund_amount: number | null; // amount actually paid for the version held
  claim_opens_at: string | null; // = retest result timestamp
  claim_closes_at: string | null; // opens + 30 days
  claimed_at: string | null;
  settled_at: string | null;
  // What claiming did, recorded so the account can say it plainly.
  effects: string[];
}

// ——— The registry (the spine, in memory) ———
export interface Registry {
  persons: Record<string, Person>;
  account_to_person: Record<string, string>;
  email_to_person: Record<string, string>;
  payment_to_person: Record<string, string>; // payment identity -> FIRST person who paid with it
  referral_touches: ReferralTouch[];
  seq: number; // id counter (mock persistence seam)
}

// ——— Resolver output ———
export interface ResolvedPrice {
  product: ProductKind;
  price: number;
  list_price: number;
  state: PriceState;
  // The one-sentence reason, generated by the resolver — the single source
  // every surface quotes verbatim.
  reason: string;
}

export interface CheckoutResult {
  purchase: PurchaseRecord;
  resolved: ResolvedPrice;
  // Set when the one-per-person payment check voided a claimed window price:
  // the price was corrected BEFORE payment, with this reason.
  window_voided_reason: string | null;
  // Set when identity signals conflicted and the buyer got the benefit of
  // the doubt (household/shared-card case) — flagged for review, price held.
  benefit_of_doubt_note: string | null;
}
