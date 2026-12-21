// S-B2a route-level walk: the actual Next API route handlers for
// /api/checkout-live, driven with mock req/res objects — doors →
// session → the provider's signed webhook → statement — with the fake
// transport seam on (no network, no real keys) and the file store in a
// temp cwd. Run via run-route-test.sh (compiles pages/api + lib under
// one root); not part of the lib suites.

import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
// @ts-ignore — route handlers live outside the lib tree; the route-test
// compile maps them beside it.
import doorsHandler from "../pages/api/checkout-live/doors";
// @ts-ignore
import sessionHandler from "../pages/api/checkout-live/session";
// @ts-ignore
import statementHandler from "../pages/api/checkout-live/statement";
// @ts-ignore
import webhookHandler from "../pages/api/checkout-live/webhook";
import { wiredFakeTransport } from "../lib/purchase-system/wired-server";

process.env.FLBT_WIRED_CHECKOUT = "enabled";
process.env.FLBT_WIRED_FAKE_TRANSPORT = "1";
delete process.env.DATABASE_URL;

interface MockRes {
  statusCode: number; body: unknown;
  status(code: number): MockRes; json(b: unknown): MockRes;
}
function mockRes(): MockRes {
  return {
    statusCode: 0, body: null,
    status(code: number) { this.statusCode = code; return this; },
    json(b: unknown) { this.body = b; return this; },
  };
}
const get = (query: Record<string, string>) => ({ method: "GET", query, headers: {}, body: null });
const post = (body: unknown) => ({
  method: "POST", query: {}, headers: { host: "preview.example.test", "x-forwarded-proto": "https" }, body,
});

test("routes end to end: doors price the buyer, the session opens, the signed webhook settles, the statement shows ownership", async () => {
  const email = "route-walker@example.com";
  const doorsRes = mockRes();
  doorsHandler(get({ email }) as never, doorsRes as never);
  assert.equal(doorsRes.statusCode, 200);
  const doors = (doorsRes.body as { doors: { door: string; price: number; reason: string }[] }).doors;
  const pkg = doors.find((d) => d.door === "flagship_package")!;
  assert.equal(pkg.price, 763);
  assert.match(pkg.reason, /first 7 days/);

  const sessionRes = mockRes();
  await sessionHandler(post({ email, door: "flagship_package" }) as never, sessionRes as never);
  assert.equal(sessionRes.statusCode, 200);
  const begun = sessionRes.body as { provider_session_id: string; session_url: string; status: string };
  assert.equal(begun.status, "awaiting_payment");
  assert.ok(begun.session_url);

  const transport = wiredFakeTransport();
  assert.ok(transport, "the fake transport seam must be live");
  const delivery = transport.webhookFor(begun.provider_session_id, "paid", Date.now());
  const req = new EventEmitter() as EventEmitter & { method: string; headers: Record<string, string> };
  req.method = "POST";
  req.headers = { "stripe-signature": delivery.signatureHeader };
  const webhookRes = mockRes();
  const pending = webhookHandler(req as never, webhookRes as never);
  req.emit("data", Buffer.from(delivery.rawBody, "utf8"));
  req.emit("end");
  await pending;
  assert.equal(webhookRes.statusCode, 200);
  assert.equal((webhookRes.body as { outcome: string }).outcome, "settled");

  const stmtRes = mockRes();
  statementHandler(get({ email }) as never, stmtRes as never);
  const stmt = stmtRes.body as { credit_basis: number | null; bridge_covered_cycles: number; owns: string[] };
  assert.equal(stmt.credit_basis, 763);
  assert.equal(stmt.bridge_covered_cycles, 3);
  assert.ok(stmt.owns.length > 0);
});

test("routes stay closed when the env switch is off", () => {
  process.env.FLBT_WIRED_CHECKOUT = "off";
  try {
    const res = mockRes();
    doorsHandler(get({ email: "x@example.com" }) as never, res as never);
    assert.equal(res.statusCode, 404);
  } finally {
    process.env.FLBT_WIRED_CHECKOUT = "enabled";
  }
});
