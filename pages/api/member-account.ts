// S-C4 — the member account API (preview): GET returns the
// AccountView for an email; POST records an A-16 action
// (pain flag / can't-do swap) in the overlay store.

import type { NextApiRequest, NextApiResponse } from "next";
import { accountViewFor, onboardingStore, overlayStore, retestStore, selfCheckStore } from "../../lib/member-account/server";
import { flagPain, memberStateForRecord, takeSwap } from "../../lib/member-account/account";
import { recordBaseline, recordRetest, retestView } from "../../lib/member-account/retest";
import { completeSelfCheck, selfCheckFeed } from "../../lib/member-account/selfcheck";
import { recordClearance, recordFollowUpDisposition } from "../../lib/onboarding/flow";
import { doctorSummaryForRecord, validRestrictions } from "../../lib/doctor-summary/surface";
import type { DayKey } from "../../lib/workout-skeleton/types";

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  const email = String(req.method === "GET" ? req.query.email ?? "" : req.body?.email ?? "");
  if (!email) {
    res.status(400).json({ error: "email_required" });
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  // S-A12: the doctor summary + follow-up state ride the account
  // read — the get-started note has always said the summary "lives
  // in your account"; now it does.
  const doctorSurface = () => {
    const record = onboardingStore().getByEmail(email);
    return {
      doctor_summary: record ? doctorSummaryForRecord(record) : null,
      follow_up: record?.parq?.follow_up ?? null,
      clearance_recorded: record?.clearance_recorded_at ?? null,
    };
  };
  if (req.method === "GET") {
    res.status(200).json({
      ...accountViewFor(email, today),
      retest: retestView(retestStore(), email, today),
      self_check: selfCheckFeed(selfCheckStore(), email, 1),
      ...doctorSurface(),
    });
    return;
  }
  if (req.method === "POST") {
    const store = overlayStore();
    try {
      if (req.body?.action === "pain") {
        flagPain(store, email, {
          exercise_id: String(req.body.exercise_id),
          date: today,
          kind: req.body.kind === "sore" ? "sore/tired" : "sharp/boundary",
        });
      } else if (req.body?.action === "self_check") {
        completeSelfCheck(selfCheckStore(), store, email, {
          week_index: Number(req.body.week_index ?? 1),
          sessions: req.body.sessions,
          body: req.body.body,
          daily_life: req.body.daily_life ?? null,
          pain_exercise_id: req.body.pain_exercise_id,
          // S-A6c: the check's other two boundary triggers.
          dizziness: req.body.dizziness === "yes" || req.body.dizziness === true,
          form_check_failed: req.body.form_check_failed === "yes" || req.body.form_check_failed === true,
          dateISO: today, atISO: new Date().toISOString(),
        });
      } else if (req.body?.action === "baseline") {
        const values = String(req.body.values ?? "").split(",").map(Number);
        recordBaseline(retestStore(), email, values, today, new Date().toISOString());
      } else if (req.body?.action === "retest") {
        const values = String(req.body.values ?? "").split(",").map(Number);
        recordRetest(retestStore(), email, values, new Date().toISOString());
      } else if (req.body?.action === "doctor_clearance") {
        // S-A12 limits-return, gate path: the doctor cleared the
        // member and set limits; both land on the record (S-D07 ii).
        const record = onboardingStore().getByEmail(email);
        if (!record) throw new Error("no onboarding record for this email");
        recordClearance(onboardingStore(), record.record_id, new Date().toISOString(),
          validRestrictions(req.body.restrictions));
      } else if (req.body?.action === "follow_up_disposition") {
        // S-A12 limits-return, recommendation path (S-D07 i).
        const record = onboardingStore().getByEmail(email);
        if (!record) throw new Error("no onboarding record for this email");
        recordFollowUpDisposition(onboardingStore(), record.record_id, {
          disposition: req.body.disposition === "member_confirmed_discussion"
            ? "member_confirmed_discussion" : "cleared_with_limits",
          restrictions: validRestrictions(req.body.restrictions),
        }, new Date().toISOString());
      } else if (req.body?.action === "swap") {
        const record = onboardingStore().getByEmail(email);
        if (!record) throw new Error("no onboarding record for this email");
        const member = memberStateForRecord(record, store.read(email));
        takeSwap(store, email, member, {
          day_key: String(req.body.day_key) as DayKey,
          exercise_id: String(req.body.exercise_id),
          date: today,
        });
      } else {
        res.status(400).json({ error: "unknown_action" });
        return;
      }
      res.status(200).json({
        ...accountViewFor(email, today),
        retest: retestView(retestStore(), email, today),
        self_check: selfCheckFeed(selfCheckStore(), email, 1),
        ...doctorSurface(),
      });
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
    }
    return;
  }
  res.status(405).json({ error: "method_not_allowed" });
}
