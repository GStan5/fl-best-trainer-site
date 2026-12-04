// Frontend preview checks: seams, contrast, target size, zero-contact,
// no invented prices/claims. Reads the static preview + view-models.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  SCREENS,
  PALETTE,
  screeningView,
  lockedView,
  sessionView,
} from "./view-model.mjs";

const html = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "preview", "index.html"),
  "utf8",
);

function luminance(hex) {
  const channel = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("preview screens + seams", () => {
  test("all 7 screens exist in view-model and html", () => {
    assert.equal(SCREENS.length, 7);
    for (const screen of SCREENS) {
      assert.ok(html.includes(`"${screen.id}"`), screen.id);
    }
  });
  test("screening screen flags proposed package, invents no questions", () => {
    const view = screeningView();
    assert.equal(view.status, "proposed-not-adopted");
    assert.equal(view.questions, null);
    assert.match(view.flagLabel, /not decided yet/);
    assert.match(html, /does not clear anyone/);
  });
  test("locked preview and session render seams, no price value", () => {
    assert.match(lockedView().price, /content seam/);
    assert.equal(lockedView().shapeStatus, "open");
    assert.match(sessionView().rows[0].lastTime.weight, /content seam/);
    assert.ok(!/\$\s?\d/.test(html), "no dollar price in preview");
  });
  test("zero-contact: no call/message/reply affordance", () => {
    for (const banned of ["mailto:", "tel:", "reply to", "book a call", "message us"]) {
      assert.ok(!html.toLowerCase().includes(banned), banned);
    }
  });
  test("no network or persistence in the static preview", () => {
    for (const banned of ["fetch(", "XMLHttpRequest", "localStorage", "http://", "https://"]) {
      assert.ok(!html.includes(banned), banned);
    }
  });
});

describe("visual gate basics", () => {
  test("text contrast pairs are >= 4.5:1", () => {
    const pairs = [
      [PALETTE.ink, PALETTE.bg],
      [PALETTE.ink, PALETTE.card],
      [PALETTE.muted, PALETTE.bg],
      [PALETTE.muted, PALETTE.card],
      ["#FFFFFF", PALETTE.navy],
      [PALETTE.navy, PALETTE.amber],
      [PALETTE.seamInk, PALETTE.seamBg],
    ];
    for (const [fg, bg] of pairs) {
      assert.ok(contrast(fg, bg) >= 4.5, `${fg} on ${bg}: ${contrast(fg, bg).toFixed(2)}`);
    }
    // The html palette must match the tested palette.
    for (const value of Object.values(PALETTE)) {
      assert.ok(html.includes(value), value);
    }
  });
  test("large targets: every button rule is at least 56px tall", () => {
    const heights = [...html.matchAll(/min-height:(\d+)px/g)].map((m) => +m[1]);
    assert.ok(heights.length >= 5);
    assert.ok(heights.every((h) => h >= 56), heights.join(","));
  });
  test("base type is large and focus is visible", () => {
    assert.match(html, /font-size:19px/);
    assert.match(html, /button:focus-visible\{outline:4px/);
    assert.match(html, /aria-pressed/);
  });
});
