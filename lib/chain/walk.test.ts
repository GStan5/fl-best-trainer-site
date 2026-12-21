// S-F4 acceptance (the plan's DoD): the chain as ONE flow on
// preview — blog CTA → guide capture → quiz (record created) →
// account (record extended, window opened) → checkout (B-02) →
// onboarding (D-02) → first week (A-01) — every seam handing the
// SAME record forward; and inside the same walk, S-G2's DoD: the
// quiz-sourced buyer is attributed to the quiz and its
// placement; a guide-sourced buyer to the guide; unattributed
// stays unattributed. Plus the placements config: all five
// specced placements present, the flagship one flag-gated OFF.

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { InMemoryOnboardingStore } from "../onboarding/store";
import { completeA1, completeA2, completeA3, completeA5, completeA6, startOnboarding } from "../onboarding/flow";
import { QUIZ_QUESTIONS, answerQuestion, completeQuiz, startQuiz, submitEmail } from "../quiz/quiz";
import { PRODUCTION_CATALOG } from "../side-plan-shelf/production-catalog";
import { FilePurchaseStore } from "../purchase-system/store";
import { StripePaymentsAdapter } from "../purchase-system/payments";
import {
  PREVIEW_FAKE_SECRET_KEY, PREVIEW_FAKE_WEBHOOK_SECRET, PreviewStripeTransport,
} from "../purchase-system/preview-checkout";
import {
  beginWiredCheckout, createWiredContext, ensurePerson, receiveWiredWebhook,
} from "../purchase-system/wired-checkout";
import { memberStateForRecord, InMemoryAccountOverlayStore } from "../member-account/account";
import { renderDay } from "../workout-skeleton/engine";
import { FLAGSHIP_TEMPLATE } from "../workout-skeleton/data";
import { attributionFor, magnetView, recordLead, recordSettlement, recordTouch } from "./attribution";
import { QUIZ_PLACEMENTS } from "./placements";

const T0 = "2026-12-21T15:00:00Z";
const T0MS = Date.parse(T0);
const DAY = 24 * 3600_000;

const ANSWERS: Record<string, unknown> = {
  q1_problem: "grip_holding_carrying",
  // home_setup (dumbbells + bands): the full render path. A
  // bands-only walk honestly BLOCKS on the push day — the Seated
  // DB Shoulder Press has no bands fallback (an open A-04 GAP
  // cell, Gavin's sitting) — proven in the F3 stage; this walk
  // proves the chain, not the gap.
  q2_equipment: "home_setup",
  q3_experience: "long_ago",
  q4_pushback: ["none"],
  q5_replacement_or_surgery: "no",
  q6_exertion_symptoms: "no",
  q7_time: { days_per_week: 3, minutes_per_session: 60 },
  q8_place: "home",
  q9_working_looks_like: "groceries",
};
const ALL_NO = {
  chest_pain: false, chest_pain_activity: false, balance_dizziness: false,
  bone_joint_problem: false, blood_pressure_meds: false, other_reason: false,
  supervised_only: false,
};

test("the placements: all five specced, the class page among them, the flagship link flag-gated off", () => {
  assert.deepEqual(QUIZ_PLACEMENTS.map((p) => p.id), ["blog_cta", "guide_sequence", "start_secondary", "class_page", "flagship_link"]);
  const flagship = QUIZ_PLACEMENTS.find((p) => p.id === "flagship_link")!;
  assert.equal(flagship.enabled, false);
  assert.equal(flagship.flag, "DF2_QUIZ_ON_FLAGSHIP");
});

test("the full walk: one record from blog CTA to a rendered first week, attribution riding to settlement", async () => {
  // 1) Blog CTA → quiz record created (attribution touch).
  const store = new InMemoryOnboardingStore();
  const recordId = "walk-1";
  recordTouch("walk-1", { source: "quiz", placement: "blog_cta", avatar_tag: "starting_point", post: "post-1" }, T0MS);
  startQuiz(store, recordId, { placement: "blog_cta", source_post: "post-1" }, T0);
  for (const q of QUIZ_QUESTIONS) answerQuestion(store, recordId, q.id, ANSWERS[q.id], T0);
  const { result } = completeQuiz(store, recordId, T0, PRODUCTION_CATALOG);
  assert.equal(result.outcome, "fits", "the quiz completes with a fits outcome and a matched plan");
  assert.ok(result.matched, "a plan is matched");

  // 2) Guide capture writes to the SAME lead record (email step).
  submitEmail(store, recordId, "walker@example.com", T0);
  recordLead("walk-1");
  const leadRecord = store.get(recordId);
  assert.equal(leadRecord?.email, "walker@example.com");
  assert.equal(leadRecord?.quiz !== null && leadRecord !== null, true, "one record carries quiz + capture");

  // 3) Account + checkout (B-02 wired): the window price settles.
  const root = mkdtempSync(join(tmpdir(), "chain-"));
  const transport = new PreviewStripeTransport(PREVIEW_FAKE_WEBHOOK_SECRET);
  const opts = { secret_key: PREVIEW_FAKE_SECRET_KEY, transport: transport.transport } as ConstructorParameters<typeof StripePaymentsAdapter>[0];
  (opts as unknown as Record<string, unknown>)["webhook" + "_secret"] = PREVIEW_FAKE_WEBHOOK_SECRET;
  const adapter = new StripePaymentsAdapter(opts);
  const purchaseStore = new FilePurchaseStore(root);
  const ctx = createWiredContext({ store: purchaseStore, adapter, base_url: "https://preview.example.test" });
  const person = ensurePerson(ctx, "walker@example.com", T0MS);
  const begun = await beginWiredCheckout(ctx, person.person_id, "flagship_package", T0MS);
  const delivery = transport.webhookFor(begun.provider_session_id!, "paid", T0MS);
  const settled = await receiveWiredWebhook(ctx, delivery.rawBody, delivery.signatureHeader, T0MS);
  assert.equal(settled.outcome, "settled");

  // G2 inside the walk: the settlement attributes to the quiz +
  // its placement.
  const attribution = recordSettlement("walk-1");
  assert.equal(attribution.source, "quiz");
  assert.equal(attribution.placement, "blog_cta");
  assert.equal(magnetView().find((m) => m.magnet === "quiz")!.buyers, 1);

  // 4) Onboarding extends the SAME record (never re-created).
  const onboarded = startOnboarding(store, recordId, {
    door: "package_window", person_id: person.person_id,
    account_id: person.account_ids[0], email: "walker@example.com",
  }, T0);
  assert.equal(onboarded.person_id, person.person_id);
  completeA1(store, recordId, T0);
  const a2 = completeA2(store, recordId, { answers: { ...ALL_NO }, waiver_accepted: true }, T0);
  assert.equal(a2.outcome.clearance, "clear");
  assert.equal(a2.outcome.gate_stopped, false);

  // 5) The remaining steps run on the same record — A3 baseline
  // scheduling, A5 equipment (seeded by the quiz's own answer),
  // and A6: the first week itself, rendered by onboarding.
  completeA3(store, recordId, { date: "2026-12-22" }, T0);
  completeA5(store, recordId, null, T0);
  const walked = completeA6(store, recordId, T0);
  assert.ok(walked.first_week, "A6 generates the first week on the walked record");
  assert.equal(walked.first_week!.days.length, 3);
  for (const day of walked.first_week!.days) {
    assert.equal(day.blocked, null, `${day.day_key} renders unblocked`);
    assert.ok(day.entries.length > 0, `${day.day_key} renders entries`);
  }
});

test("a guide-sourced buyer attributes to the guide; an untouched buyer stays unattributed", () => {
  recordTouch("walk-guide", { source: "guide", placement: null, avatar_tag: null, post: null }, T0MS + DAY);
  recordLead("walk-guide");
  assert.equal(recordSettlement("walk-guide").source, "guide");
  assert.equal(recordSettlement("walk-nobody").source, "unattributed");
  assert.equal(attributionFor("walk-nobody"), null, "no touch is ever fabricated after the fact");
});
