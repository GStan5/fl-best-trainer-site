// DP-1 scan (membership-flows spec §11) — the decided record lists
// the tier customer names "Keep Showing Up / Keep Building / Never
// Miss a Block" without mapping them to tiers unambiguously, so
// until Gavin rules DP-1 NO customer-facing rendered text may print
// any of them: a name printed against the wrong tier would be the
// wrong name on a customer's statement. Surfaces print the tier
// rows' plain descriptors instead, and the rows' customer_name
// values are null so no future surface can print a name by accident.
// This test renders the statement, the cycle reasons, and the
// hero-flow surfaces for every tier and scans the lot.
// Run: npx tsc lib/purchase-system/*.ts lib/hero-flow/*.ts lib/workout-skeleton/*.ts --module commonjs --target es2020 --esModuleInterop --skipLibCheck --outDir /tmp/ps-test-build && node --test /tmp/ps-test-build/purchase-system/tier-names.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import { MEMBERSHIP_TIERS } from "./config";
import { createAccount, createRegistry } from "./spine";
import { materializeCycles, startMembership } from "./membership";
import { accountStatement } from "./referral";
import { priceBoardLines, starterOfferLines } from "../hero-flow/flow";
import type { Registry } from "./types";

const T0 = new Date("2026-12-10T15:00:00Z").getTime();
const DAY = 24 * 3600_000;

const UNMAPPED_NAMES = ["Keep Showing Up", "Keep Building", "Never Miss a Block"];

test("DP-1: tier rows carry no customer name until the mapping is ruled", () => {
  for (const t of MEMBERSHIP_TIERS) {
    assert.equal(t.customer_name, null, `tier ${t.id} customer_name must stay null until DP-1 lands`);
    assert.ok(t.descriptor.length > 0, `tier ${t.id} must carry a plain descriptor for surfaces to print`);
    for (const name of UNMAPPED_NAMES) {
      assert.ok(!t.descriptor.includes(name), `tier ${t.id} descriptor must not smuggle in an unmapped name`);
    }
  }
});

test("DP-1: statement, cycle reasons, and flow surfaces print descriptors, never the unmapped names", () => {
  const rendered: string[] = [];
  for (const tier of ["core", "top", "founding"] as const) {
    const r: Registry = createRegistry();
    const p = createAccount(r, `acct-${tier}@example.com`, `${tier}@example.com`, T0);
    const m = startMembership(r, p, tier, T0);
    materializeCycles(m, T0 + 70 * DAY);
    const reasons = m.cycles.map((c) => c.reason);
    rendered.push(...reasons);
    rendered.push(...accountStatement(p, T0 + DAY).membership_lines);
    // Positive check: the descriptor is what the surfaces actually print.
    const descriptor = MEMBERSHIP_TIERS.find((t) => t.id === tier)!.descriptor;
    assert.ok(
      reasons.some((x) => x.includes(`Your ${descriptor} cycle`)),
      `${tier}: the member-charge cycle reason must print the descriptor`,
    );
    assert.ok(
      accountStatement(p, T0 + DAY).membership_lines.some((x) => x.includes(`Your ${descriptor} membership`)),
      `${tier}: the statement membership line must print the descriptor`,
    );
  }
  rendered.push(...priceBoardLines(), ...starterOfferLines());

  const text = rendered.join("\n");
  for (const name of UNMAPPED_NAMES) {
    assert.ok(!text.includes(name), `customer-facing text printed the unmapped tier name "${name}" (DP-1)`);
  }
});
