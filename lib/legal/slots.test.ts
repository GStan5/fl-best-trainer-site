// S-D5a acceptance: every surface the safety package names
// renders its slot; no slot carries invented legal text; the
// §6 legal line reports itself unpassable until counsel's text
// lands (S-D5b).

import { test } from "node:test";
import assert from "node:assert/strict";
import { LEGAL_SLOTS, legalChecklistState, slotById } from "./slots";

test("every named surface has its slot, structured by kind", () => {
  const kinds = new Map(LEGAL_SLOTS.map((s) => [s.id, s.kind]));
  assert.equal(kinds.get("disclaimer-line-plan-pages"), "disclaimer_line");
  assert.equal(kinds.get("disclaimer-line-checkout"), "disclaimer_line");
  assert.equal(kinds.get("disclaimer-line-first-workout"), "disclaimer_line");
  assert.equal(kinds.get("disclaimer-page"), "full_page");
  assert.equal(kinds.get("waiver-checkout"), "waiver");
  assert.equal(kinds.get("parq-notice"), "parq_surface");
  assert.equal(LEGAL_SLOTS.length, 6);
});

test("no slot ships invented legal text — every text is null until counsel", () => {
  for (const slot of LEGAL_SLOTS) {
    assert.equal(slot.text, null, `${slot.id} must not carry invented legal text`);
  }
  const state = legalChecklistState();
  assert.equal(state.pass, false);
  assert.equal(state.empty_slots.length, 6, "the §6 legal line names every empty slot");
  assert.throws(() => slotById("nope"), /unknown legal slot/);
});
