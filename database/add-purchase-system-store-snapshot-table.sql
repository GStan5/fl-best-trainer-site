-- Purchase system — preview store aggregate table (Gate 1, 2026-12-21).
--
-- The PurchaseStore interface (lib/purchase-system/store.ts) persists
-- the whole Registry aggregate + guarantee book — the same snapshot
-- the FilePurchaseStore keeps in snapshot.json. The normalized
-- purchase_system_* tables (add-purchase-system-tables.sql) predate
-- several current record fields (the membership record, payment
-- composition, guarantee payout fields), so a normalized mapping
-- would silently drop data. This table is the database home of the
-- aggregate for the preview database (flbt_preview): one row per
-- business instance, the registry and guarantee book as JSONB, and
-- the id counter's high-water mark. The NeonPurchaseStore in
-- store.ts reads and writes it; append-only history is enforced by
-- that store's save-time verification, as with the file store.

CREATE TABLE IF NOT EXISTS purchase_system_store_snapshots (
    business_id VARCHAR(64) NOT NULL,
    registry JSONB NOT NULL,
    guarantee_book JSONB NOT NULL,
    seq BIGINT NOT NULL DEFAULT 0,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    PRIMARY KEY (business_id)
);
