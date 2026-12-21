// S-A11a/b acceptance: consent captured at retest submission
// (first-name or anonymous; "none" keeps nothing displayable);
// no display renders without BOTH a consent record and a
// display record; the empty slot renders empty — never invented
// proof.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  captureRetestConsent, displaysFor, emptySlot, registerDisplay, renderDisplay,
} from "./proof-sharing";

const T0 = new Date("2027-02-22T10:00:00Z").getTime();

test("consent at submission: first-name choice carries the name; anonymous carries none; none records nothing", () => {
  const named = captureRetestConsent({ person_id: "p-a", retest_ref: "rt-1", choice: "first_name", first_name: "Marilyn", now: T0 });
  assert.equal(named?.first_name, "Marilyn");
  const anon = captureRetestConsent({ person_id: "p-b", retest_ref: "rt-1", choice: "anonymous", now: T0 });
  assert.equal(anon?.first_name, null);
  const none = captureRetestConsent({ person_id: "p-c", retest_ref: "rt-1", choice: "none", now: T0 });
  assert.equal(none, null);
  assert.throws(
    () => captureRetestConsent({ person_id: "p-d", retest_ref: "rt-1", choice: "first_name", now: T0 }),
    /needs the first name/,
  );
});

test("no display without consent; with consent + display record, the render attributes exactly as consented", () => {
  assert.throws(
    () => registerDisplay({ person_id: "p-c", retest_ref: "rt-1", what_shown: "chair stands 8 → 12", where: "flagship page", now: T0 }),
    /no display without a consent record/,
  );
  const record = registerDisplay({ person_id: "p-a", retest_ref: "rt-1", what_shown: "chair stands 8 → 12", where: "flagship page", now: T0 });
  assert.match(record.basis, /member consent captured/);
  const rendered = renderDisplay(record.display_id, ["Chair stands: 8 → 12 in 6 weeks"]);
  assert.equal(rendered?.attribution, "Marilyn");
  const anonRecord = registerDisplay({ person_id: "p-b", retest_ref: "rt-1", what_shown: "balance 12s → 20s", where: "flagship page", now: T0 });
  assert.equal(renderDisplay(anonRecord.display_id, ["Balance: 12s → 20s"])?.attribution, "A member");
  assert.equal(displaysFor("p-a").length, 1);
});

test("the empty slot: an unregistered display renders nothing, and the slot reports itself empty", () => {
  assert.equal(renderDisplay("display-nobody-rt-x-flagship page", ["anything"]), null);
  const slot = emptySlot("flagship page");
  assert.equal(slot.state, "empty");
  assert.deepEqual(slot.lines, []);
});
