import { test } from "node:test";
import assert from "node:assert/strict";
import * as vm from "./view-model.mjs";

test("all price/claim/content seams are null — nothing invented", () => {
  assert.equal(vm.CONFIG.prices, null);
  assert.equal(vm.CONFIG.copyClaims, null);
  assert.equal(vm.CONFIG.exerciseContent, null);
  assert.match(vm.keepYourPlanView().price, /content seam/);
});

test("six shell screens, plain labels", () => {
  assert.deepEqual(vm.SCREENS.map((s) => s.id),
    ["today", "workout", "keep", "tracker", "install", "offline"]);
});

test("workout duration toggle seam only allows 30/60", () => {
  assert.equal(vm.workoutView({ durationMin: 60 }).durationMin, 60);
  assert.equal(vm.workoutView({ durationMin: 45 }).durationMin, 30);
  assert.equal(vm.workoutView().durationMin, 30);
});

test("last-time weight/reps/days-ago are seams until data exists", () => {
  const row = vm.workoutView().rows[0];
  assert.match(row.lastTime.weight, /seam/);
  assert.match(row.lastTime.reps, /seam/);
  assert.match(row.lastTime.daysAgo, /seam/);
  const filled = vm.workoutView({ exercises: [{ name: "X", lastWeight: "10 lb", lastReps: 8, lastDaysAgo: 3 }] }).rows[0];
  assert.equal(filled.lastTime.weight, "10 lb");
});

test("offline queue counts waiting items, empty means all saved", () => {
  assert.equal(vm.offlineView().status, "All saved");
  assert.equal(vm.offlineView({ queued: [{}, {}] }).status, "2 waiting to sync");
});

// WCAG contrast for the palette used in index.html
function lum(hex) {
  const c = hex.match(/\w\w/g).map((h) => parseInt(h, 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test("palette contrast >= 4.5:1 for all text pairs", () => {
  const pairs = [
    ["0A1A3F", "FFFFFF"], // navy text on white
    ["FFFFFF", "0A1A3F"], // white on navy (buttons/nav)
    ["33415C", "FFFFFF"], // secondary text
    ["0A1A3F", "F5F7FA"], // navy on page bg
    ["0A1A3F", "F59E0B"], // navy on amber accent
    ["7A4A00", "FFF4E0"], // seam label text on seam bg
  ];
  for (const [fg, bg] of pairs) {
    assert.ok(ratio(fg, bg) >= 4.5, `#${fg} on #${bg} = ${ratio(fg, bg).toFixed(2)}`);
  }
});
