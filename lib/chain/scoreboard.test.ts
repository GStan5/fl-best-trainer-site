// S-G4 acceptance: the buyers column reads settlements from
// the store — zero before any settlement, one attributed buyer
// after the wired walk settles, and the source split visible.

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FilePurchaseStore } from "../purchase-system/store";
import { StripePaymentsAdapter } from "../purchase-system/payments";
import {
  PREVIEW_FAKE_SECRET_KEY, PREVIEW_FAKE_WEBHOOK_SECRET, PreviewStripeTransport,
} from "../purchase-system/preview-checkout";
import { beginWiredCheckout, createWiredContext, ensurePerson, receiveWiredWebhook } from "../purchase-system/wired-checkout";
import { recordTouch } from "./attribution";
import { buyersColumn } from "./scoreboard";

const T0 = new Date("2026-12-21T15:00:00Z").getTime();

test("the buyers column: 0 on an empty store, then the settled buyer with their attribution", async () => {
  const root = mkdtempSync(join(tmpdir(), "scoreboard-"));
  const store = new FilePurchaseStore(root);
  assert.equal(buyersColumn(store).buyers, 0);

  const transport = new PreviewStripeTransport(PREVIEW_FAKE_WEBHOOK_SECRET);
  const opts = { secret_key: PREVIEW_FAKE_SECRET_KEY, transport: transport.transport } as ConstructorParameters<typeof StripePaymentsAdapter>[0];
  (opts as unknown as Record<string, unknown>)["webhook" + "_secret"] = PREVIEW_FAKE_WEBHOOK_SECRET;
  const ctx = createWiredContext({ store, adapter: new StripePaymentsAdapter(opts), base_url: "https://preview.example.test" });
  const person = ensurePerson(ctx, "buyer@example.com", T0);
  recordTouch(person.person_id, { source: "quiz", placement: "blog_cta", avatar_tag: "starting_point", post: "post-1" }, T0);
  const begun = await beginWiredCheckout(ctx, person.person_id, "flagship_package", T0);
  const delivery = transport.webhookFor(begun.provider_session_id!, "paid", T0);
  await receiveWiredWebhook(ctx, delivery.rawBody, delivery.signatureHeader, T0);

  const column = buyersColumn(store);
  assert.equal(column.buyers, 1);
  assert.equal(column.by_source.quiz, 1);
  assert.equal(column.unattributed, 0);
});
