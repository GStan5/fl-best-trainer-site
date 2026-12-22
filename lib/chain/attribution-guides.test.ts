// S-NG0 acceptance (PLAN-006 §14.5): record-level — a record
// carrying guide_id + variation IDs + share_origin is written and
// read back through the persistent store, including a reload read
// after in-memory state is cleared (proving it is not the map).

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  __clearAttributionForTest,
  attributionFor,
  guideView,
  persistAttribution,
  recordLead,
  recordSettlement,
  recordTouch,
  restoreAttribution,
} from "./attribution";

const T0 = new Date("2026-12-22T10:00:00Z").getTime();

test("guide attribution survives a persist → clear → restore cycle", () => {
  __clearAttributionForTest();
  recordTouch(
    "v-ng1",
    {
      source: "guide",
      placement: null,
      avatar_tag: "balance",
      post: null,
      guide_id: "guide-02",
      variation_ids: ["NG-BAL-H1-A", "NG-BAL-IMG-A", "NG-BAL-SUB-A"],
      share_origin: "email-3c",
    },
    T0,
  );
  recordLead("v-ng1");
  recordSettlement("v-ng1");

  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "attr-")), "store.json");
  persistAttribution(file);

  __clearAttributionForTest();
  assert.equal(attributionFor("v-ng1"), null);
  assert.equal(guideView().length, 0);

  assert.equal(restoreAttribution(file), true);
  const rec = attributionFor("v-ng1");
  assert.equal(rec?.guide_id, "guide-02");
  assert.deepEqual(rec?.variation_ids, ["NG-BAL-H1-A", "NG-BAL-IMG-A", "NG-BAL-SUB-A"]);
  assert.equal(rec?.share_origin, "email-3c");
  const row = guideView().find((g) => g.guide_id === "guide-02")!;
  assert.equal(row.visitors, 1);
  assert.equal(row.leads, 1);
  assert.equal(row.buyers, 1);
  assert.equal(row.lead_to_buyer_rate, 1);
  __clearAttributionForTest();
});
