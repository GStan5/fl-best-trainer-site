// S-C4 — the member account API (preview): GET returns the
// AccountView for an email; POST records an A-16 action
// (pain flag / can't-do swap) in the overlay store.

import type { NextApiRequest, NextApiResponse } from "next";
import { accountViewFor, boardStore, onboardingStore, overlayStore, recordWallConsent, retestStore, selfCheckStore, wallConsentSurface } from "../../lib/member-account/server";
import { boardFeed, hidePost, postToBoard, reportPost } from "../../lib/member-account/board";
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
  // S-C8: the founding wall's consent state rides the read too.
  const wallSurface = () => ({ wall: wallConsentSurface(email) });
  // S-C9b: the Shared Board rides the same read — the feed as this
  // member sees it, and whether the safety hold leaves them
  // read-only (the design's hold, applied by name).
  const boardSurface = () => {
    const view = accountViewFor(email, today);
    return {
      board: boardFeed(boardStore(), email),
      board_can_post: !view.safety_hold,
    };
  };
  if (req.method === "GET") {
    res.status(200).json({
      ...accountViewFor(email, today),
      retest: retestView(retestStore(), email, today),
      self_check: selfCheckFeed(selfCheckStore(), email, 1),
      ...doctorSurface(),
      ...boardSurface(),
      ...wallSurface(),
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
      } else if (req.body?.action === "wall_consent") {
        // S-C8: changeable by the member at any time.
        const consent = req.body.consent === "granted" || req.body.consent === "refused" || req.body.consent === "revoked"
          ? req.body.consent : null;
        if (!consent) throw new Error("wall consent must be granted, refused, or revoked");
        recordWallConsent(email, consent, typeof req.body.display_name === "string" ? req.body.display_name : null);
      } else if (req.body?.action === "board_post") {
        // S-C9b: the outcome kind rides back so the page can say
        // exactly what happened (posted / held + the rule / the
        // support standing line / the safety-hold refusal).
        const view = accountViewFor(email, today);
        const outcome = postToBoard(boardStore(), {
          email, display_name: String(req.body.display_name ?? ""),
          text: String(req.body.text ?? ""), safety_hold: view.safety_hold,
          at: new Date().toISOString(),
        });
        res.status(200).json({
          ...accountViewFor(email, today),
          retest: retestView(retestStore(), email, today),
          self_check: selfCheckFeed(selfCheckStore(), email, 1),
          ...doctorSurface(), ...boardSurface(), ...wallSurface(), board_outcome: outcome.kind,
          ...(outcome.kind === "held" ? { board_rule: outcome.rule } : {}),
        });
        return;
      } else if (req.body?.action === "board_hide") {
        hidePost(boardStore(), email, String(req.body.post_id ?? ""));
      } else if (req.body?.action === "board_report") {
        reportPost(boardStore(), email, String(req.body.post_id ?? ""));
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
        ...boardSurface(),
        ...wallSurface(),
      });
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
    }
    return;
  }
  res.status(405).json({ error: "method_not_allowed" });
}
