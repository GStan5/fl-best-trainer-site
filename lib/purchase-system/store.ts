// S2 — durable persistence for the purchase system (spec Part A,
// owed item 1), behind the shapes S1 completed.
//
// THE INTERFACE is the deliverable's fixed half: the engine
// (spine / resolver / guarantee / referral / promo) works on the
// Registry aggregate exactly as before, and a PurchaseStore owns
// getting that aggregate to durable storage and back. Nothing in the
// engine imports this file.
//
// THE INFRASTRUCTURE DETERMINATION (build plan §4): this repo's only
// database is the production Neon instance behind DATABASE_URL —
// there is no preview database in the repo's conventions, and §4
// forbids the production database as a target. So S2 does NOT wire
// the store to Neon. The production tables are written and waiting
// in database/add-purchase-system-tables.sql (NOT run — the separate
// schema gate owns running it). Until that gate opens, the store
// below is the preview-local implementation of the interface:
//
//   FilePurchaseStore — one directory per instance (business_id):
//     snapshot.json  the latest registry + guarantee book (rewritten
//                    atomically on each save — this is working state)
//     events.jsonl   APPEND-ONLY: one line per purchase event, ever
//     credits.jsonl  APPEND-ONLY: credit creations + lifecycle
//                    transitions, one line per write, ever
//     meta.json      the id counter's high-water mark + log lengths
//
// APPEND-ONLY IS ENFORCED, not just intended (spec §5.1.2): save()
// diffs the registry against the last persisted state and REFUSES
// (AppendOnlyViolation) if any persisted purchase event was edited or
// dropped, any entitlement state history shrank or changed, any
// credit's identity fields (type, amount, created_at, pair keys)
// changed, or any credit was removed. Credit lifecycle fields
// (status, vested_at, the printed reason) may move — but only by
// appending a transition line to credits.jsonl, so the ledger's
// history is the log, never an edit. The .jsonl files only ever grow:
// save() appends lines; nothing in this file rewrites them.
//
// PER-INSTANCE FROM THE FIRST WRITE (§5.1.1): the store is bound to
// one business_id; its directory is that instance's alone, load()
// returns that instance's state or an empty registry FOR that
// instance, and save() refuses a registry of any other business.
//
// DURABLE IDS (§5.1): the registry's seq counter is persisted in
// meta.json and restored on load, and save() refuses a counter that
// moves backwards — an id, once minted, is never minted again.
//
// GATE 1 UPDATE (2026-12-21, Gavin-approved): a separate PREVIEW
// Neon database (flbt_preview) now exists, and NeonPurchaseStore
// (bottom of this file) implements this same interface against it —
// the production database remains forbidden as a target, exactly as
// §4 requires. The aggregate this interface carries (the whole
// Registry + guarantee book) is persisted as JSONB in
// purchase_system_store_snapshots (database/
// add-purchase-system-store-snapshot-table.sql): the normalized
// purchase_system_* tables predate several current record fields
// (the membership record, payment composition, guarantee payout
// fields), so a normalized mapping would silently drop data. The
// interface is synchronous and the Neon driver is async, so each
// operation runs through a short-lived Node child process speaking
// to the driver — the same sync-I/O posture the FileStore takes
// with the filesystem. FilePurchaseStore is unchanged and remains
// the store the test suites run against.

import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { INSTANCE_CONFIG } from "./config";
import { createRegistry } from "./spine";
import type { GuaranteeBook } from "./guarantee";
import type {
  CreditEntry, Person, PurchaseRecord, Registry,
} from "./types";

export interface PurchaseStore {
  readonly business_id: string;
  /** Hydrate this instance's registry (an empty one if never saved). */
  loadRegistry(): Registry;
  /** Persist the registry, enforcing append-only history. Throws
   *  AppendOnlyViolation on any history rewrite. */
  saveRegistry(reg: Registry): void;
  loadGuaranteeBook(): GuaranteeBook;
  saveGuaranteeBook(book: GuaranteeBook): void;
}

export class AppendOnlyViolation extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AppendOnlyViolation";
  }
}

// ——— small helpers ———

/** Key-order-insensitive stringify, so a state reloaded from JSON
 *  compares equal to the same state built in memory. */
function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
}

const deepEqual = (a: unknown, b: unknown) => canonical(a) === canonical(b);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

interface StoreMeta {
  business_id: string;
  seq: number;
  event_lines: number;
  credit_lines: number;
}

interface Snapshot {
  business_id: string;
  registry: Registry;
  guarantee_book: GuaranteeBook;
}

// Fields of a purchase record that are written once, at purchase, and
// never change afterwards. Lifecycle fields (guarantee_state,
// fulfilment_state, credit window/state, guarantee_claim_id) are NOT
// here — they move, and their movements ride as events on the record.
const PURCHASE_IMMUTABLE_FIELDS = [
  "purchase_id", "business_id", "account_id", "person_id", "purchased_at",
  "currency", "amount_paid", "list_price", "product_kind", "door",
  "price_reason", "window_reference", "payment_identity_id",
] as const;

// Fields of a credit entry that are written once, at creation. The
// lifecycle fields (status, vested_at, reason, expires_at) move only
// through appended transition lines. S4 added source_ref and the
// authority citation (authority_tier, issued_by) to the identity
// set: where a credit came from, and under whose authority a manual
// credit was issued, are facts of its creation — they never change.
// The reconciliation slice added restricted_to to the same set: a
// credit's spend restriction is fixed at issuance, never widened.
const CREDIT_IMMUTABLE_FIELDS = [
  "credit_id", "type", "amount", "created_at", "pair_person_id", "pair_event_key",
  "source_ref", "authority_tier", "issued_by", "restricted_to",
] as const;

export class FilePurchaseStore implements PurchaseStore {
  readonly business_id: string;
  private readonly dir: string;
  private snapshotCache: Snapshot | null = null;
  private lastRegistry: Registry | null = null;
  private metaCache: StoreMeta | null = null;

  constructor(rootDir: string, businessId: string = INSTANCE_CONFIG.business_id) {
    this.business_id = businessId;
    this.dir = path.join(rootDir, businessId);
  }

  /** The default preview-local root (env-overridable). */
  static previewRoot(): string {
    return process.env.PURCHASE_SYSTEM_STORE_DIR
      ?? path.join(process.cwd(), ".purchase-system-store");
  }

  static openPreview(businessId: string = INSTANCE_CONFIG.business_id): FilePurchaseStore {
    return new FilePurchaseStore(FilePurchaseStore.previewRoot(), businessId);
  }

  // ——— file plumbing ———

  private file(name: string): string {
    return path.join(this.dir, name);
  }

  private ensureDir(): void {
    fs.mkdirSync(this.dir, { recursive: true });
  }

  private readJson<T>(name: string): T | null {
    try {
      return JSON.parse(fs.readFileSync(this.file(name), "utf8")) as T;
    } catch {
      return null;
    }
  }

  private writeJsonAtomic(name: string, value: unknown): void {
    this.ensureDir();
    const tmp = this.file(`${name}.tmp`);
    fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`);
    fs.renameSync(tmp, this.file(name));
  }

  private appendLines(name: string, lines: string[]): void {
    if (lines.length === 0) return;
    this.ensureDir();
    fs.appendFileSync(this.file(name), `${lines.join("\n")}\n`);
  }

  private countLines(name: string): number {
    try {
      const raw = fs.readFileSync(this.file(name), "utf8");
      return raw.split("\n").filter((l) => l.trim() !== "").length;
    } catch {
      return 0;
    }
  }

  private loadMeta(): StoreMeta {
    if (this.metaCache) return this.metaCache;
    const stored = this.readJson<StoreMeta>("meta.json");
    // The logs are the ground truth for their own lengths: if a save
    // was interrupted between appending and writing meta, the counts
    // rebuild from the files rather than trusting a stale meta.
    this.metaCache = {
      business_id: this.business_id,
      seq: stored?.seq ?? 0,
      event_lines: this.countLines("events.jsonl"),
      credit_lines: this.countLines("credits.jsonl"),
    };
    return this.metaCache;
  }

  private loadSnapshot(): Snapshot {
    if (this.snapshotCache) return this.snapshotCache;
    const stored = this.readJson<Snapshot>("snapshot.json");
    if (stored) {
      if (stored.business_id !== this.business_id) {
        throw new Error(
          `store directory holds business ${stored.business_id}, not ${this.business_id} — instances never share a store`,
        );
      }
      this.snapshotCache = stored;
    } else {
      const registry = createRegistry();
      registry.business_id = this.business_id;
      registry.seq = this.loadMeta().seq; // ids resume where they left off
      this.snapshotCache = {
        business_id: this.business_id,
        registry,
        guarantee_book: { claims: {} },
      };
    }
    this.lastRegistry = clone(this.snapshotCache.registry);
    return this.snapshotCache;
  }

  private writeSnapshot(): void {
    const snap = this.loadSnapshot();
    this.writeJsonAtomic("snapshot.json", snap);
  }

  // ——— the append-only diff ———

  private verifyPurchaseHistory(oldBuy: PurchaseRecord, newBuy: PurchaseRecord): void {
    for (const f of PURCHASE_IMMUTABLE_FIELDS) {
      if (!deepEqual(oldBuy[f], newBuy[f])) {
        throw new AppendOnlyViolation(
          `purchase ${oldBuy.purchase_id}: field ${f} changed after it was persisted — corrections are new events, never edits`,
        );
      }
    }
    // Fill-once fields: may be set once, never changed or cleared.
    // S6 added credit_basis here, deliberately: a normal record is
    // born with its basis set (so for it this guard is exactly the
    // old immutability), but an amount_mismatch record is born with
    // NO basis — nothing was granted — and its one recorded remedy
    // (complete at the entitled price) sets the basis exactly once.
    // The consumption slice added payment_composition to the same
    // list: a normal record is born with its composition (or null,
    // where no credit touched it — an amount_mismatch record is the
    // one born null that a completion remedy later sets, exactly
    // once, like its credit_basis).
    for (const f of ["provider_transaction_id", "refunded_at", "ownership_ended_at", "credit_basis", "payment_composition"] as const) {
      if (oldBuy[f] !== null && oldBuy[f] !== newBuy[f]) {
        throw new AppendOnlyViolation(
          `purchase ${oldBuy.purchase_id}: field ${f} was already set and cannot change`,
        );
      }
    }
    // Events: the persisted list must survive as an exact prefix.
    if (newBuy.events.length < oldBuy.events.length) {
      throw new AppendOnlyViolation(
        `purchase ${oldBuy.purchase_id}: a persisted event was dropped — history is append-only`,
      );
    }
    for (let i = 0; i < oldBuy.events.length; i++) {
      if (!deepEqual(oldBuy.events[i], newBuy.events[i])) {
        throw new AppendOnlyViolation(
          `purchase ${oldBuy.purchase_id}: persisted event ${oldBuy.events[i].event_id} was edited — history is append-only`,
        );
      }
    }
    // Entitlement rows: never dropped; state history only grows.
    for (const oldRow of oldBuy.entitlements) {
      const newRow = newBuy.entitlements.find((x) => x.entitlement_id === oldRow.entitlement_id);
      if (!newRow) {
        throw new AppendOnlyViolation(
          `purchase ${oldBuy.purchase_id}: entitlement ${oldRow.entitlement_id} was dropped`,
        );
      }
      if (newRow.state_history.length < oldRow.state_history.length) {
        throw new AppendOnlyViolation(
          `entitlement ${oldRow.entitlement_id}: state history shrank — it is append-only`,
        );
      }
      for (let i = 0; i < oldRow.state_history.length; i++) {
        if (!deepEqual(oldRow.state_history[i], newRow.state_history[i])) {
          throw new AppendOnlyViolation(
            `entitlement ${oldRow.entitlement_id}: a persisted state change was edited`,
          );
        }
      }
    }
  }

  private verifyCreditHistory(personId: string, oldEntry: CreditEntry, newEntry: CreditEntry): void {
    for (const f of CREDIT_IMMUTABLE_FIELDS) {
      if (!deepEqual(oldEntry[f], newEntry[f])) {
        throw new AppendOnlyViolation(
          `credit ${oldEntry.credit_id} (person ${personId}): field ${f} changed after it was persisted — a credit's amount and identity never change; its lifecycle moves through transitions`,
        );
      }
    }
  }

  // ——— PurchaseStore ———

  loadRegistry(): Registry {
    const snap = this.loadSnapshot();
    this.lastRegistry = clone(snap.registry);
    return clone(snap.registry);
  }

  saveRegistry(reg: Registry): void {
    if (reg.business_id !== this.business_id) {
      throw new Error(
        `registry belongs to business ${reg.business_id}; this store is ${this.business_id} — instances never share a store`,
      );
    }
    const meta = this.loadMeta();
    if (reg.seq < meta.seq) {
      throw new AppendOnlyViolation(
        `the id counter moved backwards (${reg.seq} < ${meta.seq}) — ids must never be reused`,
      );
    }
    const snap = this.loadSnapshot();
    const old = this.lastRegistry;
    const eventLines: string[] = [];
    const creditLines: string[] = [];

    if (old) {
      // Everything persisted before must still be there, unedited.
      for (const oldPerson of Object.values(old.persons)) {
        const newPerson: Person | undefined = reg.persons[oldPerson.person_id];
        if (!newPerson) {
          throw new AppendOnlyViolation(`person ${oldPerson.person_id} was removed — records are never deleted`);
        }
        for (const oldBuy of oldPerson.purchases) {
          const newBuy = newPerson.purchases.find((x) => x.purchase_id === oldBuy.purchase_id);
          if (!newBuy) {
            throw new AppendOnlyViolation(`purchase ${oldBuy.purchase_id} was removed — records are never deleted`);
          }
          this.verifyPurchaseHistory(oldBuy, newBuy);
        }
        for (const oldCredit of oldPerson.credits) {
          const newCredit = newPerson.credits.find((x) => x.credit_id === oldCredit.credit_id);
          if (!newCredit) {
            throw new AppendOnlyViolation(`credit ${oldCredit.credit_id} was removed — the ledger is append-only`);
          }
          this.verifyCreditHistory(oldPerson.person_id, oldCredit, newCredit);
        }
      }
    }

    // Collect what is new, as log lines.
    for (const person of Object.values(reg.persons)) {
      const oldPerson = old?.persons[person.person_id];
      for (const buy of person.purchases) {
        const oldBuy = oldPerson?.purchases.find((x) => x.purchase_id === buy.purchase_id);
        const alreadyLogged = oldBuy?.events.length ?? 0;
        for (let i = alreadyLogged; i < buy.events.length; i++) {
          eventLines.push(JSON.stringify({
            purchase_id: buy.purchase_id, person_id: person.person_id, event: buy.events[i],
          }));
        }
      }
      for (const credit of person.credits) {
        const oldCredit = oldPerson?.credits.find((x) => x.credit_id === credit.credit_id);
        if (!oldCredit) {
          creditLines.push(JSON.stringify({ kind: "created", person_id: person.person_id, entry: credit }));
        } else if (
          oldCredit.status !== credit.status
          || oldCredit.vested_at !== credit.vested_at
          || oldCredit.reason !== credit.reason
          || oldCredit.expires_at !== credit.expires_at
          // The consumption slice's lifecycle fields ride the same
          // transition lines: a hold placed, a hold released, a
          // spend — each is a ledger transition, logged, never an
          // unlogged edit.
          || (oldCredit.held_amount ?? 0) !== (credit.held_amount ?? 0)
          || (oldCredit.held_attempt_id ?? null) !== (credit.held_attempt_id ?? null)
          || (oldCredit.spent_amount ?? 0) !== (credit.spent_amount ?? 0)
        ) {
          creditLines.push(JSON.stringify({
            kind: "transition", person_id: person.person_id, credit_id: credit.credit_id,
            status: credit.status, vested_at: credit.vested_at, reason: credit.reason,
            expires_at: credit.expires_at,
            held_amount: credit.held_amount ?? 0, held_attempt_id: credit.held_attempt_id ?? null,
            spent_amount: credit.spent_amount ?? 0,
          }));
        }
      }
    }

    this.appendLines("events.jsonl", eventLines);
    this.appendLines("credits.jsonl", creditLines);
    snap.registry = clone(reg);
    this.writeSnapshot();
    const nextMeta: StoreMeta = {
      business_id: this.business_id,
      seq: reg.seq,
      event_lines: meta.event_lines + eventLines.length,
      credit_lines: meta.credit_lines + creditLines.length,
    };
    this.metaCache = nextMeta;
    this.writeJsonAtomic("meta.json", nextMeta);
    this.lastRegistry = clone(reg);
  }

  loadGuaranteeBook(): GuaranteeBook {
    return clone(this.loadSnapshot().guarantee_book);
  }

  saveGuaranteeBook(book: GuaranteeBook): void {
    const snap = this.loadSnapshot();
    snap.guarantee_book = clone(book);
    this.writeSnapshot();
  }
}

// ——— NeonPurchaseStore: the interface against the PREVIEW database ———
//
// Gate 1 (2026-12-21). Bound to the preview Neon database only, via
// DATABASE_URL in the preview env (.env.local — gitignored, never
// committed). One row per business instance in
// purchase_system_store_snapshots: the registry aggregate and the
// guarantee book as JSONB, plus the seq high-water mark — the exact
// counterpart of the FileStore's snapshot.json + meta.json.
//
// Append-only is enforced here the same way the FileStore enforces
// it: save() diffs against the last persisted registry and refuses
// (AppendOnlyViolation) any removed person/purchase/credit, any
// changed immutable purchase or credit field, any dropped or edited
// purchase event, any shrunk entitlement history, and any seq
// regression. The production database is never a target: this store
// connects only to the connection string the preview env hands it.

const NEON_HELPER = `
const { neon } = require("@neondatabase/serverless");
let input = "";
process.stdin.on("data", (d) => { input += d; });
process.stdin.on("end", async () => {
  try {
    const req = JSON.parse(input);
    const sql = neon(process.env.DATABASE_URL);
    await sql.query(
      "CREATE TABLE IF NOT EXISTS purchase_system_store_snapshots (" +
      "business_id VARCHAR(64) NOT NULL, registry JSONB NOT NULL, " +
      "guarantee_book JSONB NOT NULL, seq BIGINT NOT NULL DEFAULT 0, " +
      "updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), " +
      "PRIMARY KEY (business_id))"
    );
    if (req.op === "load") {
      const rows = await sql.query(
        "SELECT registry, guarantee_book FROM purchase_system_store_snapshots WHERE business_id = $1",
        [req.business_id],
      );
      process.stdout.write(JSON.stringify(rows[0] ?? null));
    } else if (req.op === "save") {
      await sql.query(
        "INSERT INTO purchase_system_store_snapshots (business_id, registry, guarantee_book, seq, updated_at) " +
        "VALUES ($1, $2, $3, $4, now()) " +
        "ON CONFLICT (business_id) DO UPDATE SET registry = EXCLUDED.registry, " +
        "guarantee_book = EXCLUDED.guarantee_book, seq = EXCLUDED.seq, updated_at = now()",
        [req.business_id, JSON.stringify(req.registry), JSON.stringify(req.guarantee_book), req.registry.seq],
      );
      process.stdout.write(JSON.stringify({ ok: true }));
    } else {
      console.error("unknown op " + req.op);
      process.exit(1);
    }
  } catch (e) {
    console.error(e && e.message ? e.message : String(e));
    process.exit(1);
  }
});
`;

interface NeonLoadResult {
  registry: Registry;
  guarantee_book: GuaranteeBook;
}

export class NeonPurchaseStore implements PurchaseStore {
  readonly business_id: string;
  private readonly connectionString: string;
  private snapshotCache: Snapshot | null = null;
  private lastRegistry: Registry | null = null;

  constructor(connectionString: string, businessId: string = INSTANCE_CONFIG.business_id) {
    if (!connectionString) {
      throw new Error("NeonPurchaseStore needs a connection string — the preview env's DATABASE_URL");
    }
    this.business_id = businessId;
    this.connectionString = connectionString;
  }

  /** Open the preview store from env (DATABASE_URL — preview only). */
  static openPreview(businessId: string = INSTANCE_CONFIG.business_id): NeonPurchaseStore {
    return new NeonPurchaseStore(process.env.DATABASE_URL ?? "", businessId);
  }

  // ——— the sync bridge to the async driver ———

  private runHelper(req: Record<string, unknown>): string {
    try {
      return execFileSync(process.execPath, ["-e", NEON_HELPER], {
        input: JSON.stringify(req),
        env: { ...process.env, DATABASE_URL: this.connectionString },
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
        stdio: ["pipe", "pipe", "pipe"],
      });
    } catch (e) {
      const err = e as { stderr?: string; message: string };
      const detail = (err.stderr ?? "").trim() || err.message;
      throw new Error(`Neon preview store operation failed: ${detail}`);
    }
  }

  private loadSnapshot(): Snapshot {
    if (this.snapshotCache) return this.snapshotCache;
    const out = this.runHelper({ op: "load", business_id: this.business_id });
    const row = JSON.parse(out) as NeonLoadResult | null;
    if (row) {
      if (row.registry.business_id !== this.business_id) {
        throw new Error(
          `preview store holds business ${row.registry.business_id}, not ${this.business_id} — instances never share a store`,
        );
      }
      this.snapshotCache = {
        business_id: this.business_id,
        registry: row.registry,
        guarantee_book: row.guarantee_book,
      };
    } else {
      const registry = createRegistry();
      registry.business_id = this.business_id;
      this.snapshotCache = {
        business_id: this.business_id,
        registry,
        guarantee_book: { claims: {} },
      };
    }
    this.lastRegistry = clone(this.snapshotCache.registry);
    return this.snapshotCache;
  }

  private persistSnapshot(): void {
    const snap = this.loadSnapshot();
    this.runHelper({
      op: "save",
      business_id: this.business_id,
      registry: snap.registry,
      guarantee_book: snap.guarantee_book,
    });
  }

  // ——— the append-only diff (the FileStore's rules, same fields) ———

  private verifyAppendOnly(old: Registry, reg: Registry): void {
    for (const oldPerson of Object.values(old.persons)) {
      const newPerson: Person | undefined = reg.persons[oldPerson.person_id];
      if (!newPerson) {
        throw new AppendOnlyViolation(`person ${oldPerson.person_id} was removed — records are never deleted`);
      }
      for (const oldBuy of oldPerson.purchases) {
        const newBuy = newPerson.purchases.find((x) => x.purchase_id === oldBuy.purchase_id);
        if (!newBuy) {
          throw new AppendOnlyViolation(`purchase ${oldBuy.purchase_id} was removed — records are never deleted`);
        }
        for (const f of PURCHASE_IMMUTABLE_FIELDS) {
          if (!deepEqual(oldBuy[f], newBuy[f])) {
            throw new AppendOnlyViolation(
              `purchase ${oldBuy.purchase_id}: field ${f} changed after it was persisted — corrections are new events, never edits`,
            );
          }
        }
        for (const f of ["provider_transaction_id", "refunded_at", "ownership_ended_at", "credit_basis", "payment_composition"] as const) {
          if (oldBuy[f] !== null && oldBuy[f] !== newBuy[f]) {
            throw new AppendOnlyViolation(
              `purchase ${oldBuy.purchase_id}: field ${f} was already set and cannot change`,
            );
          }
        }
        if (newBuy.events.length < oldBuy.events.length) {
          throw new AppendOnlyViolation(
            `purchase ${oldBuy.purchase_id}: a persisted event was dropped — history is append-only`,
          );
        }
        for (let i = 0; i < oldBuy.events.length; i++) {
          if (!deepEqual(oldBuy.events[i], newBuy.events[i])) {
            throw new AppendOnlyViolation(
              `purchase ${oldBuy.purchase_id}: persisted event ${oldBuy.events[i].event_id} was edited — history is append-only`,
            );
          }
        }
        for (const oldRow of oldBuy.entitlements) {
          const newRow = newBuy.entitlements.find((x) => x.entitlement_id === oldRow.entitlement_id);
          if (!newRow) {
            throw new AppendOnlyViolation(
              `purchase ${oldBuy.purchase_id}: entitlement ${oldRow.entitlement_id} was dropped`,
            );
          }
          if (newRow.state_history.length < oldRow.state_history.length) {
            throw new AppendOnlyViolation(
              `entitlement ${oldRow.entitlement_id}: state history shrank — it is append-only`,
            );
          }
          for (let i = 0; i < oldRow.state_history.length; i++) {
            if (!deepEqual(oldRow.state_history[i], newRow.state_history[i])) {
              throw new AppendOnlyViolation(
                `entitlement ${oldRow.entitlement_id}: a persisted state change was edited`,
              );
            }
          }
        }
      }
      for (const oldCredit of oldPerson.credits) {
        const newCredit = newPerson.credits.find((x) => x.credit_id === oldCredit.credit_id);
        if (!newCredit) {
          throw new AppendOnlyViolation(`credit ${oldCredit.credit_id} was removed — the ledger is append-only`);
        }
        for (const f of CREDIT_IMMUTABLE_FIELDS) {
          if (!deepEqual(oldCredit[f], newCredit[f])) {
            throw new AppendOnlyViolation(
              `credit ${oldCredit.credit_id} (person ${oldPerson.person_id}): field ${f} changed after it was persisted — a credit's amount and identity never change; its lifecycle moves through transitions`,
            );
          }
        }
      }
    }
  }

  // ——— PurchaseStore ———

  loadRegistry(): Registry {
    const snap = this.loadSnapshot();
    this.lastRegistry = clone(snap.registry);
    return clone(snap.registry);
  }

  saveRegistry(reg: Registry): void {
    if (reg.business_id !== this.business_id) {
      throw new Error(
        `registry belongs to business ${reg.business_id}; this store is ${this.business_id} — instances never share a store`,
      );
    }
    const snap = this.loadSnapshot();
    const persistedSeq = snap.registry.seq;
    if (reg.seq < persistedSeq) {
      throw new AppendOnlyViolation(
        `the id counter moved backwards (${reg.seq} < ${persistedSeq}) — ids must never be reused`,
      );
    }
    if (this.lastRegistry) this.verifyAppendOnly(this.lastRegistry, reg);
    snap.registry = clone(reg);
    this.persistSnapshot();
    this.lastRegistry = clone(reg);
  }

  loadGuaranteeBook(): GuaranteeBook {
    return clone(this.loadSnapshot().guarantee_book);
  }

  saveGuaranteeBook(book: GuaranteeBook): void {
    const snap = this.loadSnapshot();
    snap.guarantee_book = clone(book);
    this.persistSnapshot();
  }
}
