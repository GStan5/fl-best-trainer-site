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
