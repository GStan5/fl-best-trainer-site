// The Gate 3 onboarding API (spec §2; S-D02) — preview seam.
// The legacy /api/onboarding/* routes belong to the in-person
// intake and the production database; this route never touches
// them. It runs lib/onboarding/flow against the ONE answer record
// in the shared preview store: a quiz record is extended in
// place, a buyer's steps are never re-asked, and the view the
// page renders is built by lib/onboarding/view from the record
// itself. Identity is the email (the member account's preview
// seam); the launch wiring swaps in the real account door
// behind this same shape.

import type { NextApiRequest, NextApiResponse } from "next";
import { randomUUID } from "node:crypto";
import { onboardingStore } from "../../lib/member-account/server";
import { EQUIPMENT_OPTIONS, PARQ_QUESTIONS, TRAINING_PLACES, TRIGGERS } from "../../lib/onboarding/config";
import { PROBLEM_LIST } from "../../lib/onboarding/problems";
import {
  captureReferral, completeA1, completeA2, completeA3, completeA4, completeA5, completeA6, completeA6Side,
  createRecord, recordClearance, recordFollowUpDisposition, startOnboarding,
} from "../../lib/onboarding/flow";
import { doctorSummaryForRecord, validRestrictions } from "../../lib/doctor-summary/surface";
import { a4ChoicesForProblem, buildOnboardingView } from "../../lib/onboarding/view";
import { PRODUCTION_CATALOG } from "../../lib/side-plan-shelf/production-catalog";
import { shelfState } from "../../lib/side-plan-shelf/engine";

function configPayload() {
  return {
    parq_questions: PARQ_QUESTIONS,
    equipment_options: EQUIPMENT_OPTIONS,
    training_places: TRAINING_PLACES,
    problems: PROBLEM_LIST.map((p) => ({ problem_id: p.problem_id, quiz_option: p.quiz_option })),
    doors: TRIGGERS,
    sellable_plans: PRODUCTION_CATALOG.rows
      .filter((r) => shelfState(r) === "available")
      .map((r) => ({ id: r.id, name: r.name ?? r.working_name, schedules: r.shape.schedules })),
  };
}

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  const store = onboardingStore();
  const at = new Date().toISOString();
  const view = (id: string) => buildOnboardingView(store.get(id)!, PRODUCTION_CATALOG, at);
  try {
    if (req.method === "GET") {
      const recordId = String(req.query.record_id ?? "");
      const email = String(req.query.email ?? "");
      const record = recordId ? store.get(recordId) : email ? store.getByEmail(email) : null;
      return res.status(200).json({
        found: !!record,
        view: record ? buildOnboardingView(record, PRODUCTION_CATALOG, at) : null,
        config: configPayload(),
      });
    }
    if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });
    const body = (req.body ?? {}) as Record<string, unknown>;

    if (body.action === "start") {
      const email = String(body.email ?? "").trim();
      const door = String(body.door ?? "");
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        return res.status(400).json({ error: "That email doesn't look complete — check it and try again." });
      }
      if (!TRIGGERS.some((t) => t.door === door)) {
        return res.status(400).json({ error: "Pick what you bought or started, so we open the right setup." });
      }
      let record = body.record_id ? store.get(String(body.record_id)) : null;
      if (!record) record = store.getByEmail(email);
      if (!record) record = createRecord(store, `onb-${randomUUID()}`, at);
      // Preview seam: the email identifies the member; person and
      // account ids derive from the record until the launch
      // account door replaces them.
      startOnboarding(store, record.record_id, {
        door,
        person_id: `person-${record.record_id}`,
        account_id: `acct-${record.record_id}`,
        email,
      }, at);
      return res.status(200).json({ view: view(record.record_id) });
    }

    const id = String(body.record_id ?? "");
    if (!store.get(id)) return res.status(404).json({ error: "We couldn't find your setup. Start again from the top of this page." });

    switch (body.action) {
      case "a1": {
        if (typeof body.referral === "string" && body.referral.trim()) {
          captureReferral(store, id, body.referral.trim(), at);
        }
        completeA1(store, id, at);
        return res.status(200).json({ view: view(id) });
      }
      case "a2": {
        const { outcome } = completeA2(store, id, {
          answers: (body.answers ?? {}) as Record<string, boolean>,
          waiver_accepted: body.waiver_accepted === true,
        }, at);
        return res.status(200).json({ view: view(id), outcome });
      }
      case "clearance": {
        // S-A12 limits-return: the doctor's written limits come back
        // with the clearance and are recorded with it (S-D07 ii).
        recordClearance(store, id, at, validRestrictions(body.restrictions));
        return res.status(200).json({ view: view(id) });
      }
      case "doctor_summary": {
        // S-A12: the generated sheet for this record's doctor path.
        const summary = doctorSummaryForRecord(store.get(id)!);
        if (!summary) {
          return res.status(400).json({ error: "Your screen doesn't call for a doctor summary — nothing to download." });
        }
        return res.status(200).json({ summary });
      }
      case "follow_up_disposition": {
        // S-A12 limits-return, recommendation path (S-D07 i).
        const disposition = body.disposition === "member_confirmed_discussion"
          ? "member_confirmed_discussion" : "cleared_with_limits";
        recordFollowUpDisposition(store, id, {
          disposition, restrictions: validRestrictions(body.restrictions),
        }, at);
        return res.status(200).json({ view: view(id) });
      }
      case "a3": {
        const rec = store.get(id)!;
        completeA3(store, id, {
          date: typeof body.date === "string" && body.date ? body.date : null,
          defer: body.defer === true,
          test_id: rec.variant === "side_plan" ? "side-plan-baseline" : undefined,
        }, at);
        return res.status(200).json({ view: view(id) });
      }
      case "a4_preview": {
        const choices = a4ChoicesForProblem(store.get(id)!, PRODUCTION_CATALOG, String(body.problem_id ?? ""));
        return res.status(200).json({ choices });
      }
      case "a4": {
        completeA4(store, id, {
          plan_id: typeof body.plan_id === "string" ? body.plan_id : undefined,
          problem_id: typeof body.problem_id === "string" ? body.problem_id : undefined,
          skip: body.skip === true,
        }, at, PRODUCTION_CATALOG);
        return res.status(200).json({ view: view(id) });
      }
      case "a5": {
        completeA5(store, id, {
          option_id: typeof body.option_id === "string" ? body.option_id : undefined,
          place: typeof body.place === "string" ? body.place : undefined,
        }, at);
        return res.status(200).json({ view: view(id) });
      }
      case "a6": {
        completeA6(store, id, at);
        return res.status(200).json({ view: view(id) });
      }
      case "a6_side": {
        completeA6Side(store, id, {
          plan_id: String(body.plan_id ?? ""),
          schedule: String(body.schedule ?? ""),
        }, at, PRODUCTION_CATALOG);
        return res.status(200).json({ view: view(id) });
      }
      default:
        return res.status(400).json({ error: "That action isn't available here." });
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message.replace(/^(quiz|onboarding):\s*/, "") : "Something went wrong. Please try again.";
    return res.status(400).json({ error: msg });
  }
}
