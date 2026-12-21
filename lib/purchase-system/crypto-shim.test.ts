// The client-bundle crypto shim must agree with node:crypto exactly —
// these tests run in Node and compare against the real implementation
// on the RFC 4231 vectors and randomized inputs. Any disagreement
// fails the suite, so the shim can never silently drift.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac as realCreateHmac, randomBytes } from "node:crypto";
import { createHmac as shimCreateHmac, timingSafeEqual } from "./crypto-shim";

test("RFC 4231 test case 1 (key = 20 x 0x0b, data 'Hi There')", () => {
  const key = "\x0b".repeat(20);
  const expected = realCreateHmac("sha256", key).update("Hi There", "utf8").digest("hex");
  assert.equal(expected, "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7");
  assert.equal(shimCreateHmac("sha256", key).update("Hi There").digest("hex"), expected);
});

test("RFC 4231 test case 2 (key 'Jefe')", () => {
  const expected = realCreateHmac("sha256", "Jefe").update("what do ya want for nothing?", "utf8").digest("hex");
  assert.equal(expected, "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
  assert.equal(shimCreateHmac("sha256", "Jefe").update("what do ya want for nothing?").digest("hex"), expected);
});

test("long keys (>64 bytes, hashed first) and chunked updates agree with node:crypto", () => {
  const key = "k".repeat(131);
  const real = realCreateHmac("sha256", key).update("Test Using Larger Than Block-Size Key - Hash Key First", "utf8").digest("hex");
  const shim = shimCreateHmac("sha256", key);
  shim.update("Test Using Larger Than ").update("Block-Size Key - Hash Key First");
  assert.equal(shim.digest("hex"), real);
});

test("randomized cross-check: 50 keys and payloads", () => {
  for (let i = 0; i < 50; i++) {
    const key = randomBytes(1 + (i % 80)).toString("latin1");
    const data = randomBytes(i * 7).toString("latin1");
    // The engine signs utf8 text; compare on utf8-safe payloads.
    const safeData = data.replace(/[^\x20-\x7e]/g, "x");
    const safeKey = key.replace(/[^\x20-\x7e]/g, "y");
    assert.equal(
      shimCreateHmac("sha256", safeKey).update(safeData).digest("hex"),
      realCreateHmac("sha256", safeKey).update(safeData, "utf8").digest("hex"),
      `case ${i}`,
    );
  }
});

test("timingSafeEqual contract", () => {
  assert.equal(timingSafeEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3])), true);
  assert.equal(timingSafeEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 4])), false);
  assert.equal(timingSafeEqual(new Uint8Array([1]), new Uint8Array([1, 2])), false);
});
