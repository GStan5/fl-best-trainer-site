// S9 tests — the Profile config rows + criterion 22's proof
// (spec §4, §7 criterion 22; build plan slice S9).
//
// Criterion 22: all prices, the credit-window length, and every
// other tunable are read from Profile config rows; changing a row
// changes behaviour with NO code change. Proven here per class —
// price, window length, credit — by loading MODIFIED ROWS through
// the same loader config.ts uses and running the real machinery
// against the assembled config. No test edits a code constant;
// the only thing that changes between the paired runs is data.
//
// The rows' discipline is also under test: every value the system
// reads is exactly one row; every row names its decided source;
// working values are labelled working values, and no price is one.
// Run: npx tsc lib/purchase-system/*.ts lib/workout-skeleton/*.ts --module commonjs --target es2020 --esModuleInterop --skipLibCheck --outDir /tmp/ps-test-build && node --test /tmp/ps-test-build/purchase-system/config.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  loadProfileConfig, PROFILE_CONFIG_ROWS, profileConfigRow, workingValueKeys,
  type ProfileConfigRow,
} from "./profile-config";
import {
  MANUAL_CREDIT_AUTHORITY, PURCHASE_CONFIG as C,
  type CreditTypeConfig,
} from "./config";
import {
  completeStarter, createAccount, createRegistry, downloadGuide, iso, startStarter,
} from "./spine";
import { completerPriceFor, resolvePrice } from "./resolver";
import { checkout } from "./resolver";
import { grantBridgeEntitlements, openCreditWindowAtFirstRetest } from "./bridge";
import { issueCredit, issueManualCredit } from "./ledger";
import { activePromoWindow } from "./promo";
import type { Person, Registry } from "./types";

const T0 = new Date("2026-12-10T15:00:00Z").getTime();
const DAY = 24 * 3600_000;

/** The rows, with some values replaced — data only, no code. */
const rowsWith = (patch: Record<string, unknown>): ProfileConfigRow[] =>
  PROFILE_CONFIG_ROWS.map((row) =>
    Object.prototype.hasOwnProperty.call(patch, row.key) ? { ...row, value: patch[row.key] } : row);

const listBuyer = (r: Registry, email: string) => {
  const p = createAccount(r, `acct-${email}`, email, T0);
  p.window = null; p.lock = null;
  return p;
};

// ——— The rows' discipline ———

test("the shipped rows load, and config.ts's exports ARE the rows' values", () => {
  const loaded = loadProfileConfig(PROFILE_CONFIG_ROWS); // must not throw
  for (const row of PROFILE_CONFIG_ROWS) {
    if (row.key in loaded.purchase) {
      assert.deepEqual(
        (C as unknown as Record<string, unknown>)[row.key], row.value,
        `PURCHASE_CONFIG.${row.key} must be the row's value, not a code constant`,
      );
    }
  }
  assert.deepEqual(MANUAL_CREDIT_AUTHORITY, loaded.manual_credit_authority);
});

test("the loader refuses a duplicate, a missing, an unknown, an unsourced, and a mistyped row", () => {
  const good = PROFILE_CONFIG_ROWS;
  assert.throws(
    () => loadProfileConfig([...good, { ...good[0] }]),
    /duplicate row/,
  );
  assert.throws(
    () => loadProfileConfig(good.filter((x) => x.key !== "credit_window_days")),
    /missing row for key "credit_window_days"/,
  );
  assert.throws(
    () => loadProfileConfig([...good, { key: "nonsense_key", value: 1, source: "nowhere", status: "decided" }]),
    /unknown row key/,
  );
  assert.throws(
    () => loadProfileConfig(rowsWith({}).map((x) => x.key === "starter_price" ? { ...x, source: " " } : x)),
    /has no source/,
  );
  assert.throws(
    () => loadProfileConfig(rowsWith({ package_list_price: "1200" })),
    /must be a number/,
  );
});

test("working values are labelled, and they are exactly the values with no decided record", () => {
  assert.deepEqual(workingValueKeys().sort(), [
    "checkout_attempt_expires_minutes",
    "checkout_paths",
    // The credit-consumption build's row: the DP-1..DP-6 defaults
    // are DECIDED (2026-12-23, Gavin's tap — Decision 10), but the
    // row also carries the A.5 DRAFT copy, which has not passed
    // the wording gate — a working value on the copy's account
    // alone, by its row's own source text.
    "credit_consumption",
    // The membership-flows build's remaining one: the founding
    // window's launch timestamp (not yet declared). The §11 DP-2 /
    // DP-6 values left this list on the Decision 10 ruling
    // (2026-12-23) — decided, as their rows now record.
    "founding_window_opens_at",
    "manual_credit_authority",
    "payment_confirming_recheck_minutes",
    "promo_calendar",
    "webhook_tolerance_seconds",
  ]);
  // The §5.13 authority amounts are the owner's to set — the row
  // says so, in the config, where no surface can miss it.
  const authority = profileConfigRow("manual_credit_authority");
  assert.equal(authority.status, "working_value");
  assert.match(authority.source, /owner sets/);
  // And no price, window, or credit-rule row hides behind the label:
  for (const key of [
    "package_list_price", "window_package_price", "completer_package_price",
    "credit_window_days", "credit_type_config", "bridge_premium_months",
  ]) {
    assert.equal(profileConfigRow(key).status, "decided", `${key} is decided record`);
    assert.ok(profileConfigRow(key).source.length > 0, `${key} names its source`);
  }
});

// ——— Criterion 22, price class ———

test("price class: changing the list-price rows changes the resolver's price — no code change", () => {
  const r = createRegistry();
  const p = listBuyer(r, "price@example.com");
  // Decided rows: the list prices stand.
  assert.equal(resolvePrice(p, "package", T0).price, 1200);
  assert.equal(resolvePrice(p, "program_only", T0).price, 900);
  // The same machinery, fed rows whose list prices differ:
  const cfg = loadProfileConfig(rowsWith({
    package_list_price: 1150, program_only_list_price: 850,
  })).purchase;
  const pkg = resolvePrice(p, "package", T0, cfg);
  assert.equal(pkg.price, 1150);
  assert.equal(pkg.list_price, 1150);
  assert.equal(pkg.state, "list");
  assert.equal(resolvePrice(p, "program_only", T0, cfg).price, 850);
});

test("price class: the completer pair and the window price are rows too", () => {
  const r = createRegistry();
  const p = downloadGuide(r, "completer@example.com", T0);
  startStarter(r, p, T0 + 30 * DAY);
  completeStarter(r, p, T0 + 72 * DAY);
  const cfg = loadProfileConfig(rowsWith({
    completer_package_price: 601, completer_program_only_price: 301,
  })).purchase;
  assert.equal(completerPriceFor(p, "package"), 651); // decided rows
  assert.equal(completerPriceFor(p, "package", cfg), 601); // changed rows
  assert.equal(completerPriceFor(p, "program_only", cfg), 301);
  // And the resolved completer price follows the rows end-to-end:
  assert.equal(resolvePrice(p, "package", T0 + 300 * DAY, cfg).price, 601);
});

// ——— Criterion 22, window-length class ———

test("window-length class: changing the credit_window_days row changes the computed close — no code change", () => {
  const build = () => {
    const r = createRegistry();
    const p = listBuyer(r, "window@example.com");
    const buy = checkout(r, p.person_id, "package", "card-1", T0).purchase;
    grantBridgeEntitlements(r, p.person_id, buy.purchase_id, T0);
    return { p, buy };
  };
  const retestAt = iso(T0 + 100 * DAY); // late enough that the premium-months floor cannot mask the length

  const a = build();
  assert.equal(openCreditWindowAtFirstRetest(a.p, a.buy, retestAt), true);
  assert.equal(a.buy.credit_window_closes_at, iso(T0 + 190 * DAY)); // 100 + 90 (D2, decided)

  const cfg = loadProfileConfig(rowsWith({ credit_window_days: 30 })).purchase;
  const b = build();
  assert.equal(openCreditWindowAtFirstRetest(b.p, b.buy, retestAt, cfg), true);
  assert.equal(b.buy.credit_window_closes_at, iso(T0 + 130 * DAY)); // 100 + 30 (the changed row)
});

// ——— Criterion 22, credit class ———

test("credit class: a credit type's expiry and the authority caps are rows — changed rows change issuance", () => {
  const r = createRegistry();
  const p: Person = listBuyer(r, "credit@example.com");

  // Decided rows: referral credit never expires, and the desk may
  // issue up to its working-value cap.
  const plain = issueCredit(r, p, {
    type: "referral", amount: 10, reason: "A decided-rows referral credit.", source_ref: "cfg-test-1",
  }, T0);
  assert.equal(plain.expires_at, null);

  const loaded = loadProfileConfig(rowsWith({
    credit_type_config: {
      ...loadProfileConfig(PROFILE_CONFIG_ROWS).credit_type_config,
      referral: { label: "Referral credit", expires_days: 365 },
    },
    manual_credit_authority: [
      { tier: "desk", max_amount: 5 },
      { tier: "manager", max_amount: 250 },
      { tier: "owner", max_amount: null },
    ],
  }));

  const expiring = issueCredit(r, p, {
    type: "referral", amount: 10, reason: "A changed-rows referral credit.", source_ref: "cfg-test-2",
  }, T0, loaded.credit_type_config as CreditTypeConfig);
  assert.equal(expiring.expires_at, iso(T0 + 365 * DAY));

  // The desk's cap is the row's number: $20 issues under the shipped
  // rows and is refused under the changed rows; $5 issues under both.
  assert.throws(
    () => issueManualCredit(r, p.person_id, {
      amount: 20, reason: "Above the changed desk cap.",
      authority: { tier: "desk", issued_by: "test", ticket_ref: "cfg-test-ticket" },
    }, T0, loaded.manual_credit_authority),
    /above the desk tier's \$5 limit/,
  );
  const ok = issueManualCredit(r, p.person_id, {
    amount: 5, reason: "Inside the changed desk cap.",
    authority: { tier: "desk", issued_by: "test", ticket_ref: "cfg-test-ticket" },
  }, T0, loaded.manual_credit_authority);
  assert.equal(ok.amount, 5);
  assert.equal(ok.authority_tier, "desk");
});

// ——— The promo calendar is a row ———

test("promo calendar: the active window is read from the calendar rows", () => {
  const during = new Date("2027-01-14T12:00:00Z").getTime();
  // The shipped calendar's January window closed on the 11th:
  assert.equal(activePromoWindow(during), null);
  // Rows whose January window runs a week later make the same
  // instant fall inside a window — the calendar is data.
  const shifted = loadProfileConfig(rowsWith({
    promo_calendar: [
      { id: "promo-2027-01", opens_at: "2027-01-13T00:00:00Z", closes_at: "2027-01-20T00:00:00Z" },
      { id: "promo-2027-05", opens_at: "2027-05-03T00:00:00Z", closes_at: "2027-05-10T00:00:00Z" },
    ],
  })).promo_calendar;
  assert.equal(activePromoWindow(during, shifted)?.id, "promo-2027-01");
});
