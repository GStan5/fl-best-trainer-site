// S-A6b acceptance (per the S-A6a spec): a completed check is
// recorded, timestamped, and readable by the guarantee's feed; a
// pain-flagged check writes the engine-read pain event and
// surfaces the boundary wording; a missed check blocks nothing.

import { test } from "node:test";
import assert from "node:assert/strict";
import { InMemoryAccountOverlayStore } from "./account";
import {
  InMemorySelfCheckStore, completeSelfCheck, selfCheckFeed,
} from "./selfcheck";

const EMAIL = "checker@example.com";
const AT = "2026-12-28T09:00:00.000Z";

test("a completed check is recorded with its timestamp and reads back through the guarantee feed", () => {
  const store = new InMemorySelfCheckStore();
  const overlay = new InMemoryAccountOverlayStore();
  const { check, boundary_wording } = completeSelfCheck(store, overlay, EMAIL, {
    week_index: 1, sessions: "most", body: "fine",
    daily_life: { item: "Climbing the stairs", change: "easier" },
    dateISO: "2026-12-28", atISO: AT,
  });
  assert.equal(check.recorded_at, AT);
  assert.equal(boundary_wording, null);
  const feed = selfCheckFeed(store, EMAIL, 3);
  assert.deepEqual(feed.completed_weeks, [1]);
  assert.deepEqual(feed.missed_weeks, [2]);
  assert.deepEqual(feed.daily_life, [{ week_index: 1, item: "Climbing the stairs", change: "easier" }]);
});

test("the pain answer is a boundary event: the pain event lands for the engine and the wording surfaces", () => {
  const store = new InMemorySelfCheckStore();
  const overlay = new InMemoryAccountOverlayStore();
  const { check, boundary_wording } = completeSelfCheck(store, overlay, EMAIL, {
    week_index: 1, sessions: "some", body: "sharp_pain",
    daily_life: null, pain_exercise_id: "dumbbell-floor-press",
    dateISO: "2026-12-28", atISO: AT,
  });
  assert.match(boundary_wording ?? "", /Stop and get checked/);
  assert.equal(check.boundary_shown_at, AT);
  const events = overlay.read(EMAIL).pain_events;
  assert.equal(events.length, 1);
  assert.equal(events[0].kind, "sharp/boundary");
  assert.equal(events[0].exercise_id, "dumbbell-floor-press");
});

test("one check per week: a second completion for the same week is refused, the record stands", () => {
  const store = new InMemorySelfCheckStore();
  const overlay = new InMemoryAccountOverlayStore();
  completeSelfCheck(store, overlay, EMAIL, {
    week_index: 1, sessions: "all", body: "fine", daily_life: null, dateISO: "2026-12-28", atISO: AT,
  });
  assert.throws(
    () => completeSelfCheck(store, overlay, EMAIL, {
      week_index: 1, sessions: "none", body: "fine", daily_life: null, dateISO: "2026-12-28", atISO: AT,
    }),
    /already has its check/,
  );
});

// ——— S-A6c: the two triggers the first build could not surface,
// and day-level suppression for unnamed pain ———

test("S-A6c: unnamed sharp pain writes ONE day-level event and takes the boundary path", () => {
  const store = new InMemorySelfCheckStore();
  const overlay = new InMemoryAccountOverlayStore();
  const { check, boundary_wording } = completeSelfCheck(store, overlay, EMAIL, {
    week_index: 2, sessions: "some", body: "sharp_pain",
    daily_life: null, dateISO: "2027-01-04", atISO: AT,
  });
  assert.match(boundary_wording ?? "", /Stop and get checked/);
  assert.deepEqual(check.boundary_triggers, ["sharp_pain"]);
  const events = overlay.read(EMAIL).pain_events;
  assert.equal(events.length, 1);
  assert.equal(events[0].exercise_id, "day-level");
  assert.equal(events[0].kind, "sharp/boundary");
  assert.equal(events[0].date, "2027-01-04");
});

test("S-A6c: dizziness is a boundary trigger wired to the same path", () => {
  const store = new InMemorySelfCheckStore();
  const overlay = new InMemoryAccountOverlayStore();
  const { check, boundary_wording } = completeSelfCheck(store, overlay, EMAIL, {
    week_index: 2, sessions: "most", body: "fine", dizziness: true,
    daily_life: null, dateISO: "2027-01-04", atISO: AT,
  });
  assert.match(boundary_wording ?? "", /Stop and get checked/);
  assert.deepEqual(check.boundary_triggers, ["dizziness"]);
  const events = overlay.read(EMAIL).pain_events;
  assert.equal(events.length, 1);
  assert.equal(events[0].exercise_id, "day-level");
});

test("S-A6c: a failed form check is a boundary trigger; all three together still write one day-level event", () => {
  const store = new InMemorySelfCheckStore();
  const overlay = new InMemoryAccountOverlayStore();
  const { check, boundary_wording } = completeSelfCheck(store, overlay, EMAIL, {
    week_index: 2, sessions: "some", body: "sharp_pain", dizziness: true, form_check_failed: true,
    daily_life: null, dateISO: "2027-01-04", atISO: AT,
  });
  assert.match(boundary_wording ?? "", /Stop and get checked/);
  assert.deepEqual(check.boundary_triggers, ["sharp_pain", "dizziness", "form_check"]);
  const events = overlay.read(EMAIL).pain_events;
  assert.equal(events.length, 1, "one day-level event however many day-level triggers fired");
  assert.equal(events[0].exercise_id, "day-level");
});

test("S-A6c: an ordinary check carries no triggers and writes no pain events", () => {
  const store = new InMemorySelfCheckStore();
  const overlay = new InMemoryAccountOverlayStore();
  const { check, boundary_wording } = completeSelfCheck(store, overlay, EMAIL, {
    week_index: 2, sessions: "all", body: "soreness_settled",
    daily_life: null, dateISO: "2027-01-04", atISO: AT,
  });
  assert.equal(boundary_wording, null);
  assert.deepEqual(check.boundary_triggers, []);
  assert.equal(overlay.read(EMAIL).pain_events.length, 0);
});
