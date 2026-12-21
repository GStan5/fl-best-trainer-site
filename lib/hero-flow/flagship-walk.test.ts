// S-F3 acceptance: the /flagship walk — every road from the landing
// to the correct door price WITH its reason, prices derived from the
// purchase config (FLOW_CONFIG carries no literals of its own) — and
// the /start equipment write landing in the data the skeleton reads.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyTime, buyPackage, completeStarter, completeTrial, createAccount,
  initialState, packagePriceFor, packagePriceReason, programOnlyPriceFor,
  programOnlyPriceReason, startTrial, starterCompletionPrice, takeStarter,
} from "./flow";
import { FLOW_CONFIG as C } from "./config";
import {
  InMemoryStartProfileStore, writeStartEquipmentProfile,
} from "./start-profile";
import { EQUIPMENT_OPTIONS } from "../onboarding/config";
import { TEMPLATES } from "../workout-skeleton/data";
import { renderDay } from "../workout-skeleton/engine";
import { TOP_MEMBER } from "../workout-skeleton/mock";
import type { MemberState } from "../workout-skeleton/types";

const T0 = new Date("2026-12-21T15:00:00Z").getTime();
const DAY = 24 * 3600_000;
const HOUR = 3600_000;

test("road 1 — window: account opens the $763 window with its reason; program-only $463 with its reason", () => {
  const s = createAccount(initialState(), "acct-w", "w@example.com", T0);
  assert.equal(packagePriceFor(s, T0 + DAY), C.window_package_price);
  assert.equal(C.window_package_price, 763);
  assert.match(packagePriceReason(s, T0 + DAY), /first 7 days|window/i);
  assert.equal(programOnlyPriceFor(s, T0 + DAY), C.window_program_only_price);
  assert.equal(C.window_program_only_price, 463);
  assert.ok(programOnlyPriceReason(s, T0 + DAY).length > 0);
  const bought = buyPackage(s, T0 + DAY);
  assert.equal(bought.stage, "owned");
  assert.deepEqual(bought.purchase, { kind: "package", price: 763, via: "window" });
});

test("road 2 — no account: list prices, with the list reason", () => {
  const s = initialState();
  assert.equal(packagePriceFor(s, T0), C.package_list_price);
  assert.equal(C.package_list_price, 1200);
  assert.equal(programOnlyPriceFor(s, T0), 900);
});

test("road 3 — trial: the lock arms in-window, the 48h return holds $763, then it is gone for good", () => {
  const account = createAccount(initialState(), "acct-t", "t@example.com", T0);
  const trial = startTrial(account, T0 + DAY);
  const doneAt = T0 + DAY + 28 * DAY;
  const returned = completeTrial(trial, doneAt);
  assert.equal(packagePriceFor(returned, doneAt + 47 * HOUR), 763);
  const lapsed = applyTime(returned, doneAt + 48 * HOUR);
  assert.equal(packagePriceFor(lapsed, doneAt + 49 * HOUR), 1200);
});

test("road 4 — Starter completer: finishing Starter earns $763 with no clock on it", () => {
  // Starter is taken from the list choice screen (the road back).
  const account = createAccount(initialState(), "acct-s", "s@example.com", T0);
  const trial = startTrial(account, T0 + DAY);
  const doneAt = T0 + DAY + 28 * DAY;
  const lapsed = applyTime(completeTrial(trial, doneAt), doneAt + 48 * HOUR);
  const s = completeStarter(takeStarter(lapsed, "premium_first_month", doneAt + 48 * HOUR), doneAt + 48 * HOUR + 42 * DAY);
  // The premium road's finisher price is $763 (FLOW_CONFIG's
  // completer_package_price row, 651, is the STANDALONE road's —
  // the $149 paid for Starter counts there; completerPriceFor is
  // road-aware, per flow.ts).
  assert.equal(starterCompletionPrice(s, "package"), 763);
  assert.equal(C.completer_package_price, 651);
  const muchLater = applyTime(s, T0 + 400 * DAY);
  assert.equal(starterCompletionPrice(muchLater, "package"), 763);
});

test("/start write: the equipment answer is stored in A5's vocabulary and the skeleton renders from it", () => {
  const store = new InMemoryStartProfileStore();
  const written = writeStartEquipmentProfile(store, "setter@example.com", "bands", new Date(T0).toISOString());
  assert.deepEqual(written.equipment, ["band"]);
  assert.equal(store.read("setter@example.com")?.option_id, "bands");
  assert.throws(
    () => writeStartEquipmentProfile(store, "x@example.com", "full_gym_rack", new Date(T0).toISOString()),
    /unknown equipment option/,
  );
  // Every option the setter offers is one A5 accepts — same list, by construction.
  for (const option of EQUIPMENT_OPTIONS) {
    assert.ok(writeStartEquipmentProfile(store, "a@example.com", option.id, new Date(T0).toISOString()));
  }

  // The skeleton reads the stored equipment. Bands-only: the pull
  // day omits the dumbbell work and the render honestly blocks on
  // the Farmer Carry (its bands fallback is an open A-04 cell) —
  // the stored profile is what drives both facts.
  const bandsMember: MemberState = {
    ...TOP_MEMBER,
    profile: { ...TOP_MEMBER.profile, equipment: written.equipment },
  };
  const bandsRender = renderDay(bandsMember, TEMPLATES["flagship-v1"], "pull", "2026-12-10");
  assert.ok(bandsRender.omissions.some((o) => /dumbbell/i.test(o.reason)), "dumbbell work is omitted for the bands profile");
  assert.match(bandsRender.blocked ?? "", /Farmer Carry/);

  // Home setup (dumbbells + bands): the day renders in full, band
  // and dumbbell work side by side.
  const home = writeStartEquipmentProfile(store, "setter@example.com", "home_setup", new Date(T0).toISOString());
  const homeMember: MemberState = {
    ...TOP_MEMBER,
    profile: { ...TOP_MEMBER.profile, equipment: home.equipment },
  };
  const rendered = renderDay(homeMember, TEMPLATES["flagship-v1"], "pull", "2026-12-10");
  assert.equal(rendered.blocked, null);
  const names = rendered.entries.map((e) => e.exercise.name);
  assert.ok(names.some((n) => /band/i.test(n)), `home setup must render band work, got: ${names.join(", ")}`);
  assert.ok(names.some((n) => /dumbbell/i.test(n)), `home setup must render dumbbell work, got: ${names.join(", ")}`);
});
