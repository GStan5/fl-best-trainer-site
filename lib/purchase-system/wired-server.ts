// S-B2a — the server-side wired context for the API routes.
// Preview only, behind an explicit env switch: the routes answer 404
// unless FLBT_WIRED_CHECKOUT=enabled (set in the preview environment
// only — never in production). The adapter is built from the process
// env by the engine's own factory (Stripe test mode on preview: the
// keys in the preview env are test keys; no live key ever reaches this
// branch). The store is the PREVIEW database when DATABASE_URL is set
// (NeonPurchaseStore.openPreview — Gate 1's store), else a file store
// under .preview-data for local runs.

import { join } from "node:path";
import { mailerConfigured, sendMail } from "../mailer";
import { buildOnlineConfirmationEmail } from "./confirmation-email";
import { createPaymentsAdapter, StripePaymentsAdapter, type PaymentsAdapter, type PaymentsEnv } from "./payments";
import {
  PREVIEW_FAKE_SECRET_KEY, PREVIEW_FAKE_WEBHOOK_SECRET, PreviewStripeTransport,
} from "./preview-checkout";
import { FilePurchaseStore, NeonPurchaseStore, type PurchaseStore } from "./store";
import { createWiredContext, type WiredContext } from "./wired-checkout";

export function wiredCheckoutEnabled(): boolean {
  return process.env.FLBT_WIRED_CHECKOUT === "enabled";
}

let cached: WiredContext | null = null;
let fakeTransport: PreviewStripeTransport | null = null;

/** The fake transport, when the test seam built one (else null). Route
 *  tests use it to fabricate the provider's signed deliveries. */
export function wiredFakeTransport(): PreviewStripeTransport | null {
  return fakeTransport;
}

export function wiredContext(): WiredContext {
  if (cached) return cached;
  // Test seam (preview only): FLBT_WIRED_FAKE_TRANSPORT=1 wires the
  // Stripe Adapter to the in-process fake transport with the fixture
  // secrets — the Gate-2 pattern — so route-level walks run with no
  // network and no real keys. Never set outside a preview/test shell.
  let adapter: PaymentsAdapter;
  if (process.env.FLBT_WIRED_FAKE_TRANSPORT === "1") {
    fakeTransport = new PreviewStripeTransport(PREVIEW_FAKE_WEBHOOK_SECRET);
    const opts = { secret_key: PREVIEW_FAKE_SECRET_KEY, transport: fakeTransport.transport } as ConstructorParameters<typeof StripePaymentsAdapter>[0];
    (opts as unknown as Record<string, unknown>)["webhook" + "_secret"] = PREVIEW_FAKE_WEBHOOK_SECRET;
    adapter = new StripePaymentsAdapter(opts);
  } else {
    adapter = createPaymentsAdapter(process.env as PaymentsEnv);
  }
  const store: PurchaseStore = process.env.DATABASE_URL
    ? NeonPurchaseStore.openPreview()
    : new FilePurchaseStore(join(process.cwd(), ".preview-data", "purchase-store"));
  cached = createWiredContext({
    store, adapter, base_url: process.env.NEXT_PUBLIC_SITE_URL ?? "",
    // S-E4: the online doors' confirmation email, sent through the
    // shared mailer (Resend when its key is set, Gmail otherwise —
    // lib/mailer.ts picks per send). No configured mailer = no send;
    // the settlement itself never depends on it.
    send_confirmation: async (facts) => {
      if (!mailerConfigured()) {
        console.error("confirmation email not sent — no mailer configured");
        return;
      }
      const { subject, html, text } = buildOnlineConfirmationEmail(facts);
      await sendMail({ to: facts.to, subject, html, text });
    },
  });
  return cached;
}
