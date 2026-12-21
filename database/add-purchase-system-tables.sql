-- Purchase system (Stan spec, Part A) — instance store for Profile 1.
--
-- STATUS: NOT RUN. This migration is a GATED artifact (build plan §4):
-- the production database is never a target without the separate
-- schema gate, and this file has not been executed against any
-- database. The preview build runs on the preview-local store behind
-- the PurchaseStore interface (lib/purchase-system/store.ts); these
-- tables are the production shape that interface persists when the
-- gate opens.
--
-- Conventions follow database/schema.sql and the add-*.sql files:
-- CREATE TABLE IF NOT EXISTS, TIMESTAMPTZ defaults, plain indexes.
-- Table names carry the purchase_system_ prefix: the inherited
-- `purchases` table belongs to the in-person class business and is a
-- different system — it is not repurposed or extended here.
--
-- Append-only (spec §5.1.2): purchase events, entitlement state
-- history, and credit transitions are history. The trigger at the end
-- makes UPDATE/DELETE on those tables raise, at the database level —
-- corrections are new rows, never edits.

-- ——— Identity spine: one PERSON, possibly several accounts ———

CREATE TABLE IF NOT EXISTS purchase_system_persons (
    business_id VARCHAR(64) NOT NULL,
    person_id VARCHAR(64) NOT NULL,
    emails TEXT[] NOT NULL DEFAULT '{}',
    payment_identity_ids TEXT[] NOT NULL DEFAULT '{}',
    referred_by_person_id VARCHAR(64),
    referred_via_code VARCHAR(64),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (business_id, person_id)
);

CREATE TABLE IF NOT EXISTS purchase_system_accounts (
    business_id VARCHAR(64) NOT NULL,
    account_id VARCHAR(64) NOT NULL,
    person_id VARCHAR(64) NOT NULL,
    PRIMARY KEY (business_id, account_id)
);

CREATE INDEX IF NOT EXISTS idx_ps_accounts_person
    ON purchase_system_accounts (business_id, person_id);

-- ——— Door state on the person: window, lock, Starter, trial ———

CREATE TABLE IF NOT EXISTS purchase_system_windows (
    business_id VARCHAR(64) NOT NULL,
    person_id VARCHAR(64) NOT NULL,
    opened_at TIMESTAMP WITH TIME ZONE NOT NULL,
    closes_at TIMESTAMP WITH TIME ZONE NOT NULL,
    door VARCHAR(32) NOT NULL, -- guide_download | account_creation
    consumed_at TIMESTAMP WITH TIME ZONE,
    PRIMARY KEY (business_id, person_id)
);

CREATE TABLE IF NOT EXISTS purchase_system_locks (
    business_id VARCHAR(64) NOT NULL,
    person_id VARCHAR(64) NOT NULL,
    locked_package_price DECIMAL(10,2) NOT NULL,
    armed_at TIMESTAMP WITH TIME ZONE,
    return_opens_at TIMESTAMP WITH TIME ZONE,
    return_closes_at TIMESTAMP WITH TIME ZONE,
    status VARCHAR(32) NOT NULL,
    PRIMARY KEY (business_id, person_id)
);

CREATE TABLE IF NOT EXISTS purchase_system_starter_records (
    business_id VARCHAR(64) NOT NULL,
    person_id VARCHAR(64) NOT NULL,
    started_at TIMESTAMP WITH TIME ZONE NOT NULL,
    completed_at TIMESTAMP WITH TIME ZONE,
    -- standalone | premium_first_month (decided record 2026-11-28):
    -- the completer price pair branches on it.
    via VARCHAR(32),
    PRIMARY KEY (business_id, person_id)
);

CREATE TABLE IF NOT EXISTS purchase_system_trials (
    business_id VARCHAR(64) NOT NULL,
    person_id VARCHAR(64) NOT NULL,
    started_at TIMESTAMP WITH TIME ZONE NOT NULL,
    completes_at TIMESTAMP WITH TIME ZONE NOT NULL,
    completed_at TIMESTAMP WITH TIME ZONE,
    PRIMARY KEY (business_id, person_id)
);

-- ——— The purchase record (spec §5.2) ———

CREATE TABLE IF NOT EXISTS purchase_system_purchases (
    business_id VARCHAR(64) NOT NULL,
    purchase_id VARCHAR(64) NOT NULL,
    account_id VARCHAR(64) NOT NULL,
    person_id VARCHAR(64) NOT NULL,
    -- Unique across the instance once set (idempotency, spec §6.3);
    -- NULL until the settlement webhook creates/fills the record (S5).
    provider_transaction_id VARCHAR(255),
    purchased_at TIMESTAMP WITH TIME ZONE NOT NULL,
    currency VARCHAR(3) NOT NULL,
    amount_paid DECIMAL(10,2) NOT NULL, -- what actually moved (§5.1.3)
    list_price DECIMAL(10,2) NOT NULL,
    product_kind VARCHAR(32) NOT NULL,
    door VARCHAR(32) NOT NULL, -- list | window | trial_lock | completer | promo | none
    price_reason TEXT NOT NULL, -- the resolver's sentence, verbatim
    window_reference TEXT,
    payment_identity_id VARCHAR(255) NOT NULL,
    credit_basis DECIMAL(10,2),
    credit_window_opens_at TIMESTAMP WITH TIME ZONE,
    credit_window_closes_at TIMESTAMP WITH TIME ZONE,
    credit_state VARCHAR(32),
    guarantee_state VARCHAR(32) NOT NULL,
    guarantee_claim_id VARCHAR(64),
    fulfilment_state VARCHAR(32) NOT NULL,
    refunded_at TIMESTAMP WITH TIME ZONE,
    ownership_ended_at TIMESTAMP WITH TIME ZONE,
    PRIMARY KEY (business_id, purchase_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ps_purchases_provider_txn
    ON purchase_system_purchases (business_id, provider_transaction_id)
    WHERE provider_transaction_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ps_purchases_person
    ON purchase_system_purchases (business_id, person_id);

CREATE INDEX IF NOT EXISTS idx_ps_purchases_payment_identity
    ON purchase_system_purchases (business_id, payment_identity_id);

-- Entitlement rows on the purchase (spec §5.2), each with its own
-- state; the state HISTORY is the append-only table below it.
CREATE TABLE IF NOT EXISTS purchase_system_entitlements (
    business_id VARCHAR(64) NOT NULL,
    entitlement_id VARCHAR(64) NOT NULL,
    purchase_id VARCHAR(64) NOT NULL,
    kind VARCHAR(32) NOT NULL,
    state VARCHAR(32) NOT NULL,
    detail TEXT NOT NULL,
    plan_id VARCHAR(64),
    PRIMARY KEY (business_id, entitlement_id)
);

CREATE INDEX IF NOT EXISTS idx_ps_entitlements_purchase
    ON purchase_system_entitlements (business_id, purchase_id);

CREATE TABLE IF NOT EXISTS purchase_system_entitlement_history (
    business_id VARCHAR(64) NOT NULL,
    entitlement_id VARCHAR(64) NOT NULL,
    state VARCHAR(32) NOT NULL,
    at TIMESTAMP WITH TIME ZONE NOT NULL,
    seq BIGINT GENERATED ALWAYS AS IDENTITY,
    PRIMARY KEY (business_id, entitlement_id, seq)
);

-- Post-fulfilment events (spec §5.2 / §5.18): append-only, dated,
-- ticket-linked. The raw material chargeback evidence packs read.
CREATE TABLE IF NOT EXISTS purchase_system_purchase_events (
    business_id VARCHAR(64) NOT NULL,
    event_id VARCHAR(64) NOT NULL,
    purchase_id VARCHAR(64) NOT NULL,
    person_id VARCHAR(64) NOT NULL,
    type VARCHAR(32) NOT NULL,
    at TIMESTAMP WITH TIME ZONE NOT NULL,
    reason TEXT NOT NULL,
    ticket_ref VARCHAR(255),
    seq BIGINT GENERATED ALWAYS AS IDENTITY,
    PRIMARY KEY (business_id, event_id)
);

CREATE INDEX IF NOT EXISTS idx_ps_events_purchase
    ON purchase_system_purchase_events (business_id, purchase_id, seq);

-- ——— Credit ledger (spec §5.3) ———
-- The entry row carries identity + amount (immutable); its lifecycle
-- (status, vested_at, printed reason) moves only through the
-- append-only transitions table.
CREATE TABLE IF NOT EXISTS purchase_system_credits (
    business_id VARCHAR(64) NOT NULL,
    credit_id VARCHAR(64) NOT NULL,
    person_id VARCHAR(64) NOT NULL,
    type VARCHAR(32) NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    status VARCHAR(32) NOT NULL,
    reason TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    vested_at TIMESTAMP WITH TIME ZONE,
    pair_person_id VARCHAR(64),
    pair_event_key VARCHAR(128),
    PRIMARY KEY (business_id, credit_id)
);

CREATE INDEX IF NOT EXISTS idx_ps_credits_person
    ON purchase_system_credits (business_id, person_id);

CREATE TABLE IF NOT EXISTS purchase_system_credit_transitions (
    business_id VARCHAR(64) NOT NULL,
    credit_id VARCHAR(64) NOT NULL,
    status VARCHAR(32) NOT NULL,
    vested_at TIMESTAMP WITH TIME ZONE,
    reason TEXT NOT NULL,
    seq BIGINT GENERATED ALWAYS AS IDENTITY,
    PRIMARY KEY (business_id, credit_id, seq)
);

-- ——— Referral state ———

CREATE TABLE IF NOT EXISTS purchase_system_referral_state (
    business_id VARCHAR(64) NOT NULL,
    person_id VARCHAR(64) NOT NULL,
    code VARCHAR(64) NOT NULL,
    referred_buyers INTEGER NOT NULL DEFAULT 0,
    pending_thank_you_keys TEXT[] NOT NULL DEFAULT '{}',
    owned_plan_ids TEXT[] NOT NULL DEFAULT '{}',
    PRIMARY KEY (business_id, person_id)
);

CREATE TABLE IF NOT EXISTS purchase_system_side_plan_grants (
    business_id VARCHAR(64) NOT NULL,
    grant_id VARCHAR(64) NOT NULL,
    person_id VARCHAR(64) NOT NULL, -- the referrer who holds the grant
    plan_id VARCHAR(64),
    banked BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(32) NOT NULL,
    source_purchase_id VARCHAR(64) NOT NULL,
    granted_at TIMESTAMP WITH TIME ZONE NOT NULL,
    redeemed_at TIMESTAMP WITH TIME ZONE,
    PRIMARY KEY (business_id, grant_id)
);

CREATE TABLE IF NOT EXISTS purchase_system_referral_touches (
    business_id VARCHAR(64) NOT NULL,
    code VARCHAR(64) NOT NULL,
    referrer_person_id VARCHAR(64) NOT NULL,
    visitor_key VARCHAR(255) NOT NULL,
    touched_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (business_id, visitor_key)
);

-- ——— Guarantee claims (detail behind the record's guarantee_state) ———

CREATE TABLE IF NOT EXISTS purchase_system_guarantee_claims (
    business_id VARCHAR(64) NOT NULL,
    claim_id VARCHAR(64) NOT NULL,
    purchase_id VARCHAR(64) NOT NULL,
    status VARCHAR(32) NOT NULL,
    refund_amount DECIMAL(10,2),
    claim_opens_at TIMESTAMP WITH TIME ZONE,
    claim_closes_at TIMESTAMP WITH TIME ZONE,
    claimed_at TIMESTAMP WITH TIME ZONE,
    settled_at TIMESTAMP WITH TIME ZONE,
    effects TEXT[] NOT NULL DEFAULT '{}',
    PRIMARY KEY (business_id, claim_id)
);

-- ——— Durable id generation: a persisted counter, never reused ———

CREATE TABLE IF NOT EXISTS purchase_system_counters (
    business_id VARCHAR(64) NOT NULL,
    counter_name VARCHAR(64) NOT NULL,
    value BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (business_id, counter_name)
);

-- ——— Append-only enforcement (spec §5.1.2) ———

CREATE OR REPLACE FUNCTION purchase_system_forbid_history_change()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'purchase system history is append-only: corrections are new rows, never edits';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS ps_events_no_update ON purchase_system_purchase_events;
CREATE TRIGGER ps_events_no_update
    BEFORE UPDATE OR DELETE ON purchase_system_purchase_events
    FOR EACH ROW EXECUTE FUNCTION purchase_system_forbid_history_change();

DROP TRIGGER IF EXISTS ps_entitlement_history_no_update ON purchase_system_entitlement_history;
CREATE TRIGGER ps_entitlement_history_no_update
    BEFORE UPDATE OR DELETE ON purchase_system_entitlement_history
    FOR EACH ROW EXECUTE FUNCTION purchase_system_forbid_history_change();

DROP TRIGGER IF EXISTS ps_credit_transitions_no_update ON purchase_system_credit_transitions;
CREATE TRIGGER ps_credit_transitions_no_update
    BEFORE UPDATE OR DELETE ON purchase_system_credit_transitions
    FOR EACH ROW EXECUTE FUNCTION purchase_system_forbid_history_change();
