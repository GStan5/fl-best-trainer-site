// S-C4 — the member account's server seam (preview): builds the
// AccountView for an email from the three stores — the purchase
// store (statement, via the wired driver), the onboarding store
// (the member's record), and the account overlay store (pain
// events + swaps). File-backed stores under .preview-data on
// preview; production persistence rides Decision 11.

import { join } from "node:path";
import { FileOnboardingStore } from "../onboarding/store";
import type { AnswerRecord } from "../onboarding/types";
import { FilePurchaseStore } from "../purchase-system/store";
import {
  createWiredContext, ensurePerson, wiredStatement,
} from "../purchase-system/wired-checkout";
import { createPaymentsAdapter, type PaymentsEnv } from "../purchase-system/payments";
import { personByEmail } from "../purchase-system/spine";
import {
  FileAccountOverlayStore, buildAccountView, type AccountView,
} from "./account";
import { FileRetestStore } from "./retest";
import { FileSelfCheckStore } from "./selfcheck";
import { FileBoardStore } from "./board";

export function accountViewFor(email: string, todayISO: string): AccountView {
  const dataDir = join(process.cwd(), ".preview-data");
  const purchaseStore = new FilePurchaseStore(join(dataDir, "purchase-store"));
  const registry = purchaseStore.loadRegistry();
  const person = personByEmail(registry, email);
  const ctx = createWiredContext({
    store: purchaseStore,
    adapter: createPaymentsAdapter(process.env as PaymentsEnv),
    base_url: process.env.NEXT_PUBLIC_SITE_URL ?? "",
  });
  const statement = person ? wiredStatement(ctx, person.person_id, Date.now()) : null;

  const onboardingStore = new FileOnboardingStore(join(dataDir, "onboarding-store"));
  const record: AnswerRecord | null = onboardingStore.getByEmail(email);
  const overlayStore = new FileAccountOverlayStore(join(dataDir, "account-overlay.json"));
  return buildAccountView({
    email, statement, record,
    overlay: overlayStore.read(email),
    todayISO, nowISO: new Date().toISOString(),
  });
}

export function overlayStore(): FileAccountOverlayStore {
  return new FileAccountOverlayStore(join(process.cwd(), ".preview-data", "account-overlay.json"));
}

export function retestStore(): FileRetestStore {
  return new FileRetestStore(join(process.cwd(), ".preview-data", "retest-store.json"));
}

export function selfCheckStore(): FileSelfCheckStore {
  return new FileSelfCheckStore(join(process.cwd(), ".preview-data", "selfcheck-store.json"));
}

export function onboardingStore(): FileOnboardingStore {
  return new FileOnboardingStore(join(process.cwd(), ".preview-data", "onboarding-store"));
}

export function boardStore(): FileBoardStore {
  return new FileBoardStore(join(process.cwd(), ".preview-data", "board-store.json"));
}
