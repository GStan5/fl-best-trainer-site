// S-G4 (G1 plan Stage 5, item 28b) — the scoreboard's buyers
// column wired to settlements: the count reads REAL settled
// purchases from the purchase store (with G-02's attribution
// riding each buyer's record), so it starts reading real buyers
// from the first settlement instead of a hard-coded 0. A
// purchase counts when its fulfilment state is settled; a
// refunded purchase stops counting (it is not a buyer the blog
// won and kept).

import type { PurchaseStore } from "../purchase-system/store";
import { attributionFor } from "./attribution";

export interface BuyersColumn {
  buyers: number;
  by_source: Record<string, number>;
  unattributed: number;
}

export function buyersColumn(store: PurchaseStore): BuyersColumn {
  const registry = store.loadRegistry();
  let buyers = 0;
  const by_source: Record<string, number> = {};
  let unattributed = 0;
  for (const person of Object.values(registry.persons)) {
    const settled = person.purchases.filter(
      (p) => p.fulfilment_state === "settled" || p.fulfilment_state === "fulfilled",
    );
    if (settled.length === 0) continue;
    buyers += 1; // the column counts buyers (people), not purchases
    const attribution = attributionFor(person.person_id) ?? attributionFor(person.emails[0]);
    const source = attribution?.source ?? "unattributed";
    by_source[source] = (by_source[source] ?? 0) + 1;
    if (source === "unattributed") unattributed += 1;
  }
  return { buyers, by_source, unattributed };
}
