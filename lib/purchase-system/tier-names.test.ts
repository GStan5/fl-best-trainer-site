// DP-1 RULED, then REVISED (membership-flows spec §11; G1 plan
// Decision 5) — Gavin, 2026-12-21: the 18:02 mapping (Keep
// Building = top · Never Miss a Block = founding) was SUPERSEDED
// at 18:05 by: Keep Showing Up = core · Never Miss a Block = top
// · Founding Member = founding, with "Keep Building" retired
// unused. Rationale of record: Never Miss a Block names what the
// top tier rewards (Train 12, Get 4 Free — finishing blocks);
// founding is a status and gets a status name. The names live
// in config (the membership_tiers rows' customer_name), so they
// swap without a code change. DISPLAY RULE (Gavin, 2026-12-21
// 18:01 EST): founding is offer-only — public pricing shows core
// and top only; the founding name and price appear only in the
// offer/invite context and in a founding member's own account.
// This test pins the mapping, the config seam, and the display
// scopes across the statement, the cycle reasons, and the
// hero-flow price board.

import { test } from "node:test";
import assert from "node:assert/strict";
import { MEMBERSHIP_TIERS, tierDisplayName } from "./config";
import { createAccount, createRegistry } from "./spine";
import { materializeCycles, startMembership } from "./membership";
import { accountStatement } from "./referral";
import { priceBoardLines, starterOfferLines } from "../hero-flow/flow";
import type { Registry } from "./types";

const T0 = new Date("2026-12-10T15:00:00Z").getTime();
const DAY = 24 * 3600_000;

const MAPPING = { core: "Keep Showing Up", top: "Never Miss a Block", founding: "Founding Member" } as const;

test("Decision 5: the config rows carry the ruled mapping", () => {
  for (const t of MEMBERSHIP_TIERS) {
    assert.equal(t.customer_name, MAPPING[t.id], `tier ${t.id} customer_name is the ruled name`);
  }
});

test("the display rule at the accessor: public scope never names founding; offer and own-account do", () => {
  assert.equal(tierDisplayName("core", "public"), "Keep Showing Up");
  assert.equal(tierDisplayName("top", "public"), "Never Miss a Block");
  assert.equal(tierDisplayName("founding", "public"), null);
  assert.equal(tierDisplayName("founding", "offer"), "Founding Member");
  assert.equal(tierDisplayName("founding", "own_account"), "Founding Member");
});

test("public surfaces (the price board) print the two public names and never the founding name or price", () => {
  const text = [...priceBoardLines(), ...starterOfferLines()].join("\n");
  assert.ok(text.includes("Keep Showing Up"), "the board names core");
  assert.ok(text.includes("Never Miss a Block"), "the board names top");
  assert.ok(!text.includes("Founding Member"), "the board never names founding");
  assert.ok(!text.includes("Keep Building"), "the retired name appears nowhere");
  assert.ok(!text.includes("$92"), "the board never prices founding");
});

test("a member's own statement and cycle reasons print THEIR tier's name — a founding member sees theirs", () => {
  for (const tier of ["core", "top", "founding"] as const) {
    const r: Registry = createRegistry();
    const p = createAccount(r, `acct-${tier}@example.com`, `${tier}@example.com`, T0);
    const m = startMembership(r, p, tier, T0);
    materializeCycles(m, T0 + 70 * DAY);
    const name = MAPPING[tier];
    assert.ok(
      m.cycles.some((c) => c.reason.includes(`Your ${name} cycle`)),
      `${tier}: the cycle reason prints the member's own tier name`,
    );
    assert.ok(
      accountStatement(p, T0 + DAY).membership_lines.some((x) => x.includes(`Your ${name} membership`)),
      `${tier}: the statement prints the member's own tier name`,
    );
  }
});
