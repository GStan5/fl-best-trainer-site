// Purchase-system record shapes — these shapes mirror the real tables
// (identity spine, window, price_lock, purchases, credit ledger,
// referral counters, guarantee claims, promo windows). S2 (store.ts)
// persists them durably behind the PurchaseStore interface —
// preview-local today; the production tables are written in
// database/add-purchase-system-tables.sql, gated, not yet run.
//
// S1 (2026-12-18) completed the record model to the Stan spec
// (stan-spec-purchase-persistence-and-checkout-DRAFT.md §5): the purchase
// record carries every §5.2 field, an entitlement-row model, append-only
// post-fulfilment events, the config-defined product catalogue, the
// spec's door taxonomy, the instance's business identity on every
// record, and the guarantee state on the record itself. Persistence
// (S2) and provider wiring (S5) build on these shapes unchanged.
// S3 adds the minimal membership-cycle surface (MembershipRecord) the
// bridge grants against, on the person next to their purchases.
// S4 completes the credit ledger's entry model (see CreditEntry):
// every type the decided record names, a source on every entry, and
// the per-type expiry the statement prints.
// S6 adds the record-level failure states (see PurchaseFailureState)
// and the bridge window's expiry transition; the attempt/case-level
// failure machinery lives in checkout-flow.ts and failures.ts.
// S7 adds the refund rail's record-side facts: the chargeback record
// on the purchase (see ChargebackRecord), the guarantee claim's
// payout fields (see GuaranteeClaim), and the bridge credit's
// `voided` state (see CreditState) — the rail itself lives in
// refunds.ts, executing through the payments Adapter (payments.ts).

// The Profile's product catalogue (spec §5.2): a config-defined set
// (PRODUCT_CATALOGUE in config.ts), not a code list. The record carries
// one of these kinds; the resolver prices only the flagship kinds.
export type ProductKind =
  | "flagship_package"
  | "flagship_program_only"
  | "starter"
  | "side_plan"
  | "membership_cycle"
  | "membership_annual";

// The two flagship products the resolver prices today. Pages and the
// hero flow speak in these; checkout maps them onto catalogue kinds
// for the record (package → flagship_package, etc.).
export type FlagshipProduct = "package" | "program_only";

export const flagshipKind = (product: FlagshipProduct): ProductKind =>
  product === "package" ? "flagship_package" : "flagship_program_only";

export const isFlagshipKind = (kind: ProductKind): boolean =>
  kind === "flagship_package" || kind === "flagship_program_only";

// The price states the resolver can return. PROMO is Phase 4; the rest are
// the decided fairness states. "list" is the absence of any entitlement.
// This is the resolver's internal vocabulary — the finer of the two
// taxonomies (see Door).
export type PriceState =
  | "window"
  | "lock_return"
  | "trial_early"
  | "completer"
  | "promo"
  | "list";

// The DOOR recorded on the purchase record (spec §5.2): the entitlement
// state the price came from. Fairness is auditable only if the reason
// for every price survives, so the record carries the spec's canonical
// door, not the resolver's finer internal state.
//
// S1 MAPPING DECISION (build plan §5, item 3 — explicit, not a rename
// by habit): the spec's `trial_lock` is ONE door — the 48-hour finisher
// lock — and the preview's two internal states are its two moments:
// `trial_early` (buying during the trial at the armed lock) and
// `lock_return` (buying inside the 48-hour return) both record as
// `trial_lock`. The moment itself is preserved in the record's
// `window_reference`. Every other state maps by identity. `none` is
// for catalogue products with no door pricing (starter, side plan,
// membership) — the resolver never returns it. The mapping itself is
// `doorForPriceState` in resolver.ts, and it is total.
export type Door =
  | "list"
  | "window"
  | "trial_lock"
  | "completer"
  | "promo"
  | "none";

export type WindowDoor = "guide_download" | "account_creation";

// ——— Identity spine ———
// One PERSON, possibly several accounts. The window, the completer price,
// promo eligibility, and referral counting all key to the person, never to
// an account — a second account for the same human finds the same record.
export interface Person {
  person_id: string;
  business_id: string; // the instance this record lives in (spec §5.1.1)
  account_ids: string[];
  emails: string[];
  // Payment identities (card fingerprints) this person has paid with.
  payment_identity_ids: string[];
  window: WindowRecord | null;
  lock: LockRecord | null;
  starter: StarterRecord | null;
  trial: TrialRecord | null;
  membership: MembershipRecord | null; // S3's minimal cycle surface (see MembershipRecord)
  purchases: PurchaseRecord[];
  credits: CreditEntry[];
  referral: ReferralMemberState;
  // First-touch attribution: set once, by the first referral link touch,
  // and never overwritten (Stan slice rule).
  referred_by_person_id: string | null;
  referred_via_code: string | null;
  // Grand Slam buyers hold the founder price with unlimited spots,
  // never stated publicly, and never count toward the founding 20
  // (decided record; membership-flows spec §8.1 / Flow F4). Set by
  // the Grand Slam purchase path; the membership flows only read it.
  grand_slam_founder: boolean;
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

// Which road the buyer took into Starter (decided record 2026-11-28;
// the vocabulary mirrors hero-flow's FlowState.starter_via, which
// carries the same fact on its side of the adapter): "standalone" —
// the buyer bought Starter itself for $149; "premium_first_month" —
// Starter came free with the first premium month ($37). The completer
// price branches on it (config carries both pairs); both paths total
// $800 / $500 all-in.
export type StarterVia = "standalone" | "premium_first_month";

export interface StarterRecord {
  started_at: string;
  completed_at: string | null; // completer price is live from this moment, no clock on it
  // Null only on records written before the path was modelled (S2).
  // The resolver treats null as the standalone path: on that road the
  // $149 was paid, so the $149 counts.
  via: StarterVia | null;
}

export interface TrialRecord {
  started_at: string;
  completes_at: string;
  completed_at: string | null;
}

// ——— Entitlement rows (spec §5.2, S1) ———
// Each entitlement a purchase grants is a row on the record, with its
// own state machine (granted → active / banked / redeemed / paused /
// revoked / expired) and the timestamps of each change. S1 defines the
// model and records the program-ownership row at purchase; the bridge
// rows (premium months, free side plan, host unlock) are granted by
// S3's grant step, keyed to this same record.
export type EntitlementKind =
  | "program_ownership" // lifetime ownership of the program bought
  | "premium_months" // the bridge's 3 free premium months (S3)
  | "free_side_plan" // package doors only; banked until chosen (S3)
  | "host_unlock"; // side-plan unlocks while the host is active (S3)

export type EntitlementState =
  | "granted"
  | "active"
  | "banked"
  | "redeemed"
  | "paused"
  | "revoked"
  | "expired";

export interface EntitlementStateChange {
  state: EntitlementState;
  at: string; // ISO
}

export interface EntitlementRow {
  entitlement_id: string;
  kind: EntitlementKind;
  state: EntitlementState;
  state_history: EntitlementStateChange[]; // every change, in order
  detail: string; // one line naming what the row is
  plan_id: string | null; // free side plan: the chosen plan; null while unchosen
}

// ——— Post-fulfilment events (spec §5.2 / §5.18, S1) ———
// Append-only: a purchase record is never edited in place and never
// deleted; corrections and lifecycle changes are new events on the
// record, each dated, each with its one-sentence reason, each linked
// to its support ticket where one exists. This is the raw material
// §5.18's chargeback evidence packs assemble from.
export type PurchaseEventType =
  | "purchased"
  | "bridge_granted" // S3's grant step ran against this record
  | "grant_pending" // S6: settled, but the grant step failed — retrying (spec §6.4)
  | "grant_completed" // S6: a retried grant finished; the purchase is fully set up
  | "amount_mismatch" // S6: the settled amount differed from the order total (§6.4)
  | "amount_mismatch_resolved" // S6: the mismatch's recorded remedy (§6.4)
  | "duplicate_charge_detected" // S6: a second charge for this purchase was refunded in full (§6.4)
  | "credit_window_expired" // S6: the bridge credit window closed unused (S4 open item 5)
  | "credit_window_opened" // the buyer's first retest opened the bridge credit window
  | "credit_redeemed" // the bridge credit was spent toward an annual premium
  | "window_price_voided" // a window price refused at payment (criterion 20)
  | "problem_reported"
  | "resolution_pending"
  | "refunded"
  | "refund_executed" // S7: a provider refund tied to this record ran on the rail (duplicate excess, mismatch excess, guarantee payout)
  | "bridge_credit_voided" // S7: a full refund ended this purchase's unspent bridge credit with it (S4 open item 4)
  | "replaced"
  | "credited"
  | "ownership_ended"
  | "guarantee_claimed"
  | "guarantee_settled"
  | "chargeback_opened"
  | "chargeback_won"
  | "chargeback_lost"
  | "closed";

export interface PurchaseEvent {
  event_id: string;
  type: PurchaseEventType;
  at: string; // ISO (UTC)
  reason: string; // one sentence
  ticket_ref: string | null; // support ticket link, where one exists
}

// The record's current post-fulfilment state (spec §5.18's chain:
// fulfilled → problem_reported → resolution_pending → refunded /
// replaced / credited → closed). Chargebacks ride as events above
// AND as the structured record below (S7 gives the deadline its
// proper home — before S7 it lived in the event's reason).
export type FulfilmentState =
  | "fulfilled"
  | "problem_reported"
  | "resolution_pending"
  | "refunded"
  | "replaced"
  | "credited"
  | "closed";

// The bridge credit's state on a flagship record (spec §5.2). Null on
// products that carry no credit basis. `voided` is S7's addition for
// the S4 open item 4 ruling (see bridge.ts,
// voidBridgeCreditForRefundedPurchase): a purchase refunded IN FULL
// (settled guarantee claim, chargeback lost) ends its UNSPENT bridge
// credit with it — the buyer has their cash back, so the credit the
// purchase carried cannot also be spent. A redeemed credit is never
// clawed back (the D6 no-clawback line).
export type CreditState = "pending_retest" | "open" | "redeemed" | "expired" | "voided";

// ——— Chargebacks (spec §5.18 / §6.2.6, S7) ———
// The provider's dispute against this purchase, as a structured
// record on the purchase itself: the dispute's own id, when it
// opened, the provider's evidence deadline (stored at intake —
// criterion 18), and how it closed. The dated narrative rides as
// events (chargeback_opened / chargeback_won / chargeback_lost);
// this record is what the evidence pack and the monthly close read.
export interface ChargebackRecord {
  dispute_id: string; // the provider's dispute identifier
  provider_transaction_id: string; // the charge disputed (matches the purchase's)
  opened_at: string; // ISO
  deadline: string | null; // ISO — the provider's evidence deadline, stored at intake
  status: "open" | "won" | "lost";
  closed_at: string | null; // ISO
}

// The failure state a purchase record can stand in (spec §6.4, S6).
// Null in the normal course. `grant_pending`: the payment settled and
// the record stands, but the entitlement grant has not completed —
// the system's loudest alarm, retried until it completes.
// `amount_mismatch`: the provider settled a different amount than
// the resolver's; the record exists to carry the case, and NOTHING
// was granted from it. Both clear only by recorded events (the grant
// retry, the mismatch's recorded remedy) — never by an edit.
export type PurchaseFailureState = "grant_pending" | "amount_mismatch";

// The guarantee state ON the purchase record (spec §5.2). The detailed
// claim lives in the GuaranteeBook (guarantee.ts) and is formally
// linked by guarantee_claim_id; this field mirrors the claim's status
// whenever the guarantee machinery writes it, so the record alone
// shows where the guarantee stands. The vocabulary is the preview's
// GuaranteeStatus, which refines the spec's chain (armed ≈ in_block /
// awaiting_retest; the spec's claimable ≈ eligible here). Products the
// guarantee does not cover record "not_applicable".
export type PurchaseGuaranteeState = GuaranteeStatus | "not_applicable";

// ——— Payment composition (credit-consumption spec A.4) ———
// How a settled purchase was PAID, line by line: one line per credit
// entry spent (its id, type, restriction, and the dollars it paid),
// plus the provider portion and its transaction id. Stored on the
// record at settlement so the statement, the monthly close, and any
// later refund (A.6) read the split from the record — never
// re-derived from the ledger. Null on purchases no credit touched
// (their composition is the provider portion alone, which
// amount_paid and provider_transaction_id already state).
export interface PaymentCompositionLine {
  credit_id: string;
  type: CreditType;
  amount: number; // dollars this entry paid toward the purchase
  restricted_to: "side_plans" | "flagship" | null; // the entry's restriction, as spent
}

export interface PaymentComposition {
  credit_lines: PaymentCompositionLine[];
  provider_amount: number; // dollars the provider settled (0 on a credit-only purchase)
  provider_transaction_id: string | null; // the settled charge; the credit-only marker on a zero-remainder purchase
}

// ——— The purchase record (spec §5.2, completed by S1) ———
export interface PurchaseRecord {
  purchase_id: string;
  business_id: string; // the instance's business identity (§5.1.1)
  // Both keys, deliberately (build plan §5, item 7): the ACCOUNT is
  // the record's identity spine (spec §5.2); the PERSON is the
  // fairness key — one window per person is enforced against it.
  account_id: string;
  person_id: string;
  // The provider's identifier for the settled charge. Null only on
  // the preview's synchronous checkout() seam; S5's settlement
  // webhook fills it from the provider's signed event, always.
  provider_transaction_id: string | null;
  purchased_at: string; // ISO (UTC)
  currency: string;
  amount_paid: number; // what the buyer actually paid
  list_price: number; // the undiscounted price of the item, at purchase time
  product_kind: ProductKind;
  door: Door; // the entitlement state the price came from (see Door)
  // The one-sentence reason the resolver printed on the order summary
  // before payment, stored verbatim. A record with no reason is a
  // defect (spec §5.2).
  price_reason: string;
  // Where a door price was used, the entitlement it rested on (window
  // opened at / lock armed at / completer earned at / promo window
  // id), so one-window-per-person enforcement is provable from
  // records, not memory. Null at list and for door-less products.
  window_reference: string | null;
  payment_identity_id: string;
  entitlements: EntitlementRow[];
  // Credit basis (flagship purchases): the amount actually paid —
  // never list, never counted twice. Null where no basis exists.
  credit_basis: number | null;
  credit_window_opens_at: string | null; // set at the first retest result (S3)
  credit_window_closes_at: string | null; // computed by S3 from the config length
  credit_state: CreditState | null;
  // How much of this record's bridge basis has been redeemed toward
  // annual premiums, cumulative (credit-consumption spec DP-6: a
  // redemption smaller than the basis leaves the remainder standing
  // as bridge credit in its window state). 0 until a redemption;
  // credit_basis itself never moves (it is the store's fill-once
  // fact of what the purchase carried).
  credit_redeemed_amount: number;
  // How this purchase was paid (credit-consumption spec A.4): the
  // credit lines spent against it plus the provider portion. Null
  // where no credit touched the purchase.
  payment_composition: PaymentComposition | null;
  guarantee_state: PurchaseGuaranteeState;
  guarantee_claim_id: string | null;
  // S6 (§6.4): the failure state this record stands in, or null. A
  // lifecycle field — it moves, and its movements ride as events on
  // the record (grant_pending / grant_completed / amount_mismatch /
  // amount_mismatch_resolved). An amount_mismatch record carries NO
  // entitlements, no credit basis, and guarantee_state
  // "not_applicable": nothing was granted, so nothing armed.
  failure_state: PurchaseFailureState | null;
  fulfilment_state: FulfilmentState;
  // S7 (§5.18): the provider dispute standing against this purchase,
  // or null. Set at chargeback intake; its deadline is stored here
  // at intake, and its closing applies the reversal consequences in
  // refunds.ts.
  chargeback: ChargebackRecord | null;
  events: PurchaseEvent[]; // append-only
  refunded_at: string | null; // full refund only; a guarantee CREDIT is not a refund
  // Guarantee bookkeeping (Phase 2): set when the purchase's Flagship
  // ownership has ended via a settled cash-guarantee claim.
  ownership_ended_at: string | null;
}

// ——— Membership (S3 — the minimal membership-cycle surface) ———
// Criteria 11, 12 and spec §5.4 presuppose a membership with 4-week
// cycles, cycle charges, and tenure counting; none existed anywhere in
// the preview (build plan §5, item 8). S3 builds the MINIMAL surface
// the bridge needs, here on the person next to their purchases:
// tier + cycle records + bridge coverage + tenure counters. It is a
// cycle/charge surface, not a membership product: enrolment sales,
// tier changes, and cancellation flows are other build units.
export type MembershipTierId = "core" | "top" | "founding";

export type MembershipState =
  | "active" // paid billing in force
  | "bridge_free" // running on bridge-granted premium time; converts to
  // paid billing only under the terms presented at purchase (§5.4)
  | "lapsed" // no cycle currently covers the member
  | "cancelled";

export type CycleCoveredBy =
  | "member" // the member's own charge pays for this cycle
  | "bridge" // a flagship purchase's bridge grant covers it (§5.4)
  | "tenure_free"; // an earned Train-12-Get-4-Free cycle

export interface MembershipCycle {
  index: number; // 0-based, in order, never reused
  starts_at: string; // ISO
  ends_at: string; // starts_at + one cycle (config: 28 days)
  // The tier whose time this cycle delivers. A bridge cycle for a
  // lower-tier member records the PREMIUM tier — the months land as
  // premium time (D3) — while a premium member's bridge cycles keep
  // their own tier.
  tier: MembershipTierId;
  tier_price: number; // the cycle price of `tier` (what the member would have paid)
  charge_amount: number; // what the member is actually charged (0 when covered)
  covered_by: CycleCoveredBy;
  reason: string; // one sentence; a bridge cycle carries the grant as its reason
  bridge_purchase_id: string | null; // the purchase whose grant covers this cycle
}

/** Bridge coverage granted but not yet attached to a materialized
 *  cycle — consumed in order as cycles generate. */
export interface BridgeCoverageIntent {
  purchase_id: string;
  cycles_remaining: number;
  reason: string;
}

export interface TenureRecord {
  // Counted from TRAINING records (spec §5.4), never from payments:
  // bridge-covered cycles neither earn nor reset these counters.
  worked_weeks: number; // worked weeks banked toward the next payout (< required, or gates unmet)
  free_weeks_banked: number; // earned free weeks not yet consumed by a cycle
  // The flows' survival facts (membership-flows spec §7.3): the
  // streak of consecutive complete weeks RESETS when the membership
  // ends; the progress above does not. The "Free Month Earner" label
  // is earned the first time free weeks bank and survives forever.
  streak_weeks: number;
  free_month_earner: boolean;
}

// ——— Membership product flows (membership-flows spec, F1–F5) ———
// S3 built the cycle surface above; the flows build (2026-12-18)
// adds the product layer the spec names: enrolment roads, pending
// tier changes, cancellation, the founding spot records, and the
// guarantee-window evaluation. The flow state rides ON the
// membership record (pending change / pending cancel / ending) and
// in the registry (founding spots), so the survival table (§7.3) is
// a read of records, never a reconstruction.

/** A tier change recorded now, effective at the next boundary
 *  (the next cycle start, or the annual renewal — spec §6.2/§6.3).
 *  Reversible free until the boundary; last instruction wins. */
export interface PendingTierChange {
  from_tier: MembershipTierId;
  to_tier: MembershipTierId;
  requested_at: string; // ISO
  effective_at: string; // ISO — the boundary moment it takes effect
}

export type MembershipEventType =
  | "enrolled" // F1 settlement created or converted the membership
  | "membership_returned" // F3 return: a former member enrolled again
  | "tier_change_requested"
  | "tier_change_undone"
  | "tier_change_applied"
  | "tier_change_voided" // the boundary arrived and the change could not apply (e.g. founding cap full)
  | "cancel_requested"
  | "cancel_undone"
  | "membership_ended" // cancel or lapse took effect; the cause is on the record
  | "founding_spot_held"
  | "founding_spot_released" // DP-2 flag ON: the spot returned to the pool
  | "founding_spot_retired"; // DP-2 flag OFF (the default): the spot left the pool for good

export interface MembershipEvent {
  event_id: string;
  type: MembershipEventType;
  at: string; // ISO
  reason: string; // one sentence
}

/** A founding spot is a RECORD, not a count (spec §8.2): created
 *  only by a settlement that creates a founding membership — never
 *  by a page view, a checkout start, or an operator action. Grand
 *  Slam founder-price holders never create one. Whether an ended
 *  member's spot returns to the pool is DP-2 (spec §11), carried by
 *  the founding_spot_release_on_end config flag: `released` spots
 *  return to the pool; `retired` spots never do. */
/** S-C8 launch-required subset — the founding wall's consent
 *  record (the C-08 design owns it): a founder's name is listed
 *  only with consent; the record is captured at founding
 *  settlement (explicit opt-in, default off) and is changeable by
 *  the member at any time. A name listing is not a testimonial
 *  (the design's reasoning of record), so the consent record —
 *  not a testimonial-display record — governs the wall. */
export interface WallConsentRecord {
  person_id: string;
  consent: "granted" | "refused" | "revoked";
  captured_at: string; // ISO
  source: "founding_settlement" | "member_account";
  /** The name as it would appear — captured with the consent. */
  display_name: string | null;
}

export interface FoundingSpotRecord {
  spot_id: string;
  person_id: string;
  // The settlement the spot rests on: the enrolment purchase, or
  // the tier-change event that applied into founding at a boundary.
  source_ref: string;
  state: "held" | "released" | "retired";
  created_at: string; // ISO
  ended_at: string | null; // ISO — when the founding membership ended or left the tier
}

export interface MembershipRecord {
  membership_id: string;
  state: MembershipState;
  tier: MembershipTierId; // the member's own tier (bridge cycles may deliver premium time without changing it)
  anchor_at: string; // ISO — the first cycle's start
  // When a lapsed membership reactivates (bridge), new cycles never
  // start before this floor; it is the reactivation purchase's time.
  reanchor_at: string | null;
  cycles: MembershipCycle[]; // materialized in order; generation is sequential
  bridge_coverage: BridgeCoverageIntent[]; // granted coverage awaiting cycles
  tenure: TenureRecord;
  // The state to return to when bridge time runs out (a bridge
  // membership created for a non-member returns to "lapsed" unless it
  // converts to paid billing under the purchase terms — §5.4).
  resume_state: MembershipState | null;
  created_at: string; // ISO
  // ——— The flows layer (F1–F4) ———
  billing_form: "cycle" | "annual"; // how the member pays; a tier change never converts one into the other (§6.3)
  paid_through_at: string | null; // annual members: the renewal moment; credit extends it (§5.3 / F5)
  enrolment_purchase_id: string | null; // the F1 purchase that created, converted, or returned this membership
  pending_tier_change: PendingTierChange | null;
  pending_cancel: { requested_at: string; effective_at: string } | null; // cancel recorded, effective at the boundary (§7.1)
  ended: { cause: "cancelled" | "lapsed"; at: string } | null; // the ONLY record difference between cancel and lapse (§7.7 F3-2)
  founding_spot_id: string | null; // the held founding spot, while this membership holds one
  events: MembershipEvent[]; // append-only
}

// ——— Flow F5: the membership-guarantee window ———
// The evaluation the S4 issuance path waits on (spec §9): a retest
// every 3 cycles; did-the-work (12 complete weeks, the tenure
// completeness definition) AND nothing improved → one cycle back as
// credit at the member's own tier value. The window record carries
// the verdict's legs, so a not-payable outcome names WHICH leg
// failed, and the honest-flag rule (a flat retest with progressing
// logs still pays) is a flag on the window, never a block.
export type MembershipGuaranteeWindowState =
  | "open" // window running, no retest yet
  | "evaluating" // a retest was recorded but is incomplete — the window waits, never guesses
  | "claimable" // did the work AND nothing improved
  | "not_payable" // either leg failed; the failing leg is recorded
  | "claimed" // the member's one tap issued the credit
  | "closed_unclaimed" // the claim window lapsed, or the membership ended with the window still open (DP-5)
  | "no_retest"; // the window closed with no retest recorded — no credit, no flag

export interface MembershipGuaranteeVariable {
  name: string; // the ability's name, in the member's own words (printed back to them)
  direction: "higher" | "lower"; // which way is better
  baseline: number;
  retest: number | null; // null = this variable was not in the recorded retest (partial)
}

/** The training system's feed for one window (spec §9.3): values
 *  and counts only — never the training system's internal shapes.
 *  `complete_weeks` is counted under the tenure completeness
 *  definition; `log_progress` is the signal the monthly close's
 *  cross-check flag reads when it disagrees with a flat retest. */
export interface MembershipWindowFeed {
  baseline_ref: string;
  retest_ref: string | null;
  retest_at: string | null; // ISO — the claim clock runs from the result
  variables: MembershipGuaranteeVariable[];
  complete_weeks: number;
  log_progress: boolean;
}

export interface MembershipGuaranteeWindow {
  window_id: string;
  person_id: string;
  membership_id: string;
  window_index: number; // 0-based, per membership
  opened_at: string; // ISO
  closes_at: string; // ISO — opened + cycles_per_window cycles
  state: MembershipGuaranteeWindowState;
  baseline_ref: string | null;
  retest_ref: string | null;
  variables: MembershipGuaranteeVariable[];
  complete_weeks: number | null;
  failing_leg: "work" | "progress" | null; // set on not_payable, and only there
  improved_variable: string | null; // the member's own variable that improved (printed back to them)
  // The payout, fixed at evaluation time from the tier held AT THE
  // RETEST (DP-3): cycle members at the tier's cycle price, annual
  // members at the tier's annual per-cycle value (spec §4).
  payout_amount: number | null;
  payout_tier: MembershipTierId | null;
  claim_opens_at: string | null; // = the retest result time
  claim_closes_at: string | null; // opens + membership_guarantee_claim_days (DP-6)
  claimed_at: string | null;
  credit_id: string | null;
  log_progress: boolean | null; // the feed's signal, as recorded
  cross_check_flag: boolean; // flat retest + progressing logs: pays in full, flagged for the close (§9.1)
}

export interface MembershipGuaranteeBook {
  windows: Record<string, MembershipGuaranteeWindow>; // by window_id
}

// ——— Credit ledger (G71 machinery; referral credit is the adopted new type) ———
// S4 (2026-12-18) completed the ledger to spec §5.3: every credit type
// the decided record names has an entry type and an issuance path
// (ledger.ts) — bridge, membership-guarantee, price-protection,
// referral, completion, first-block, and manual credits under the
// resolution authority matrix (Manager Plan §5.13). Every entry
// carries its source purchase or event, and its expiry (a per-type
// config value — CREDIT_TYPE_CONFIG in config.ts; the standing rule
// is never-expires, so every type's value is null today).
export type CreditType =
  | "bridge" // the flagship bridge credit toward the first annual premium (§5.2/§5.3)
  | "membership_guarantee" // one cycle back as credit (membership guarantee)
  | "completion" // side-plan completion credit-back
  | "side_plan_guarantee" // side-plan guarantee credit on a claim (shelf spec §5.3.3)
  | "side_plan_promo" // side-plan completion-promo credit, restricted to side plans (shelf spec §5.6.4)
  | "price_protection" // winback price protection, as credit (G71)
  | "referral" // the $10 thank-you, pending → vested on the friend's first buy
  | "first_block" // the $147 first-block credit, credited once (spec §4)
  | "refund_credit" // a refunded purchase's card portion, returned as general credit (credit-consumption spec A.6.1 / DP-4)
  | "manual"; // issued by the desk under the resolution authority matrix (§5.13)

// The general credits move pending → vested (or revoked). The bridge
// entry mirrors its purchase record's credit_state instead — it is
// spendable only toward the first annual premium, only inside its
// window, so it never carries the general "vested" status and never
// counts in the statement's spendable balances.
export type CreditStatus =
  | "pending"
  | "vested"
  | "held" // consumption spec A.1.4: the entry's remaining balance is held under a checkout attempt
  | "spent" // consumption spec A.1.5: fully spent at a settlement — history, never spendable again
  | "revoked"
  | "pending_retest" // bridge: recorded, waiting for the first retest
  | "open" // bridge: window open
  | "redeemed" // bridge: spent toward the annual premium
  | "expired" // bridge: window closed unused
  | "voided"; // bridge: the purchase was refunded in full — the credit ended with it (S7)

export interface CreditEntry {
  credit_id: string;
  type: CreditType;
  amount: number;
  status: CreditStatus;
  reason: string; // one sentence, printed on the account statement
  created_at: string; // ISO
  vested_at: string | null;
  // The source purchase or event this entry came from (spec §5.3:
  // every entry carries it). A purchase id, a claim id, a ticket ref,
  // or the referral pair's event key — whatever names the source.
  source_ref: string | null;
  // When this credit stops being usable, or null — credit never
  // expires (standing rule) unless a per-type config value says
  // otherwise; the value is printed on the statement (spec §5.3).
  // The bridge entry's is its credit-window close, set when the
  // window opens.
  expires_at: string | null;
  // Manual credits only: the resolution authority matrix citation —
  // the tier the credit was issued under and who issued it (§5.13's
  // Pre-Authorisation Record is citable for every desk resolution).
  // Null on every system-issued entry.
  authority_tier: string | null;
  issued_by: string | null;
  // The spend restriction, as data (shelf spec §5.6.4: the ledger's
  // per-type surface restriction carries it): "side_plans" means the
  // credit spends toward side-plan purchases only; "flagship" means
  // Flagship purchases only (the first-block $147 — credit-consumption
  // spec A.3 step 1); null means it spends anywhere general credit
  // spends. Set once at issuance — from the type's config row unless
  // the issuance path overrides — and enforced by the ledger's spend
  // guard (ledger.ts assertCreditSpendable). The bridge entry's
  // restriction is NOT modelled here: it lives in the credit window
  // on the purchase record and the entry never carries the general
  // "vested" status.
  restricted_to: "side_plans" | "flagship" | null;
  // ——— Consumption lifecycle (credit-consumption spec A.1/A.4) ———
  // Lifecycle fields, like status: they move only through the
  // ledger's hold / spend / release operations (ledger.ts), and the
  // store logs every move as a transition line. The entry's AMOUNT
  // never changes (it is an identity field): a partial spend is
  // spent_amount rising, a hold is held_amount standing under one
  // attempt, and the spendable remainder is always
  // amount − spent_amount − held_amount.
  held_amount: number; // dollars of the remainder currently held (0 when unheld)
  held_attempt_id: string | null; // the checkout attempt holding it, or null
  spent_amount: number; // dollars of this entry spent at settlements, cumulative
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
  // ——— The payout (S7 — spec §6.5; D4) ———
  // Settling the claim (the decision) and PAYING it (the money) are
  // distinct steps, the way granting is distinct from settlement:
  // claimGuarantee settles the claim and leaves the payout
  // `pending`; refunds.ts executeGuaranteePayout runs the rail —
  // a provider refund against the original transaction, its
  // reference stored here — or, when the provider cannot refund
  // the original instrument, D4's fallback: cash by the fastest
  // traceable route, its reference recorded here. The fallback is
  // NEVER credit: the guarantee promises cash.
  payout_status: "pending" | "paid" | "fallback_paid" | null; // null until claimed
  payout_rail: "provider_refund" | "fallback_cash" | null;
  payout_ref: string | null; // the provider refund reference, or the fallback's traceable reference
  payout_at: string | null; // ISO
  payout_note: string | null; // one line: how the money went, or why it hasn't yet
  // ——— The DP-5 split (credit-consumption spec A.6.2) ———
  // On a claim against a credit-paid purchase, refund_amount above
  // is the CASH leg only (the provider-paid portion). The credit
  // portion is restored to the ledger as credit, like-for-like, at
  // the claim — and the split is recorded here and printed on the
  // claim screen BEFORE the buyer confirms (guarantee.ts
  // guaranteeClaimPreview), so nothing about it is silent (D4).
  // Null on claims whose purchase no credit touched.
  payout_split: {
    cash_amount: number; // = refund_amount on a split claim
    credit_restored_amount: number;
    credit_lines: { credit_id: string; type: CreditType; amount: number }[];
  } | null;
}

// ——— The registry (the spine, in memory) ———
export interface Registry {
  business_id: string; // every record in this registry lives in this instance (§5.1.1)
  persons: Record<string, Person>;
  account_to_person: Record<string, string>;
  email_to_person: Record<string, string>;
  payment_to_person: Record<string, string>; // payment identity -> FIRST person who paid with it
  referral_touches: ReferralTouch[];
  founding_spots: FoundingSpotRecord[]; // Flow F4: spots are records, created only by settlement
  wall_consents: Record<string, WallConsentRecord>; // S-C8: founding-wall consent, by person
  seq: number; // id counter (mock persistence seam)
}

// ——— Resolver output ———
export interface ResolvedPrice {
  product: FlagshipProduct;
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
