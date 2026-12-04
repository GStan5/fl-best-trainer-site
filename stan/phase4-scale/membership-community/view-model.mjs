// View-models for the membership production + community preview.
// Generated preview renders only from these models + receipts, so the
// visual preview cannot drift from the logic. Real config seams stay
// labelled null; the worked scenario uses clearly labelled fixture ids
// and fixture labor numbers that are never presented as real content,
// real cost, or proof.

import { MEMBERSHIP_COMMUNITY_CONFIG } from "./config.mjs";
import { createMembershipProduction } from "./production.mjs";
import { createCommunity } from "./community.mjs";

export const SCREENS = [
  { id: "cycle", label: "This cycle" },
  { id: "community", label: "Community" },
  { id: "production", label: "Production" },
  { id: "seams", label: "Still gated" },
];

function fixtureConfig() {
  const cfg = structuredClone(MEMBERSHIP_COMMUNITY_CONFIG);
  cfg.delivery.contentSeams = {
    programVersionId: "fixture-program-v1",
    letterCopyId: "fixture-letter-copy",
    formLibraryId: "fixture-form-library",
    numbersReportId: "fixture-numbers-report",
  };
  cfg.cycle.focusRotation = cfg.cycle.focusRotation.map((f) => ({
    ...f, contentId: `fixture-focus-${f.id}`, testId: `fixture-test-${f.id}`,
  }));
  cfg.community.launchScope = "fixture-light-async";
  cfg.community.rulesCopyId = "fixture-rules";
  cfg.community.promptContentIds = ["fixture-prompt-1"];
  cfg.production.labor = {
    writerMinutesPerLetter: 60,
    writerCostPerHourCents: 5000,
    moderatorMinutesPerCycle: 240,
    moderatorCostPerHourCents: 4000,
    platformCostPerCycleCents: 2000,
    memberCount: 100,
  };
  return cfg;
}

export function runScenario() {
  // Real config: everything content-shaped is a null seam.
  const realProduction = createMembershipProduction(MEMBERSHIP_COMMUNITY_CONFIG);
  const realPlan = realProduction.planCycle({
    eventId: "real-plan-1", cycleId: "cycle-1", cycleIndex: 1,
    startDate: "2027-01-04", date: "2027-01-04",
  });
  const realReadiness = realProduction.readiness("cycle-1", "2027-01-04");
  const realCommunity = createCommunity(MEMBERSHIP_COMMUNITY_CONFIG);
  const realCommunityReadiness = realCommunity.readiness();

  // Labelled fixture: proves the pipeline mechanics end to end.
  const production = createMembershipProduction(fixtureConfig());
  const plan = production.planCycle({
    eventId: "fx-plan-1", cycleId: "fixture-cycle-1", cycleIndex: 1,
    startDate: "2027-01-04", date: "2027-01-04",
  });
  const letterId = "fixture-cycle-1:letter:1";
  const submitted = production.submitItem({
    eventId: "fx-submit-1", itemId: letterId, authorRole: "writer",
    contentId: "fixture-letter-1", date: "2027-01-04",
  });
  const selfCheck = production.checkItem({
    eventId: "fx-check-self", itemId: letterId, checkerRole: "writer",
    approved: true, date: "2027-01-04",
  });
  const checked = production.checkItem({
    eventId: "fx-check-1", itemId: letterId, checkerRole: "checker",
    approved: true, date: "2027-01-05",
  });
  const scheduled = production.scheduleItem({
    eventId: "fx-schedule-1", itemId: letterId,
    scheduledDate: "2027-01-06", date: "2027-01-05",
  });
  const published = production.publishItem({
    eventId: "fx-publish-1", itemId: letterId, date: "2027-01-06",
  });
  const fixtureReadiness = production.readiness("fixture-cycle-1", "2027-01-06");

  const community = createCommunity(fixtureConfig());
  const freeJoin = community.join({
    eventId: "fx-join-free", memberId: "fixture-member-free",
    tier: "free", date: "2027-01-04",
  });
  const coreJoin = community.join({
    eventId: "fx-join-core", memberId: "fixture-member-core",
    tier: "core", membershipActive: true, date: "2027-01-04",
  });
  const lapsed = community.entitlement({
    tier: "top", membershipActive: false, lapsed: true,
  });
  const posted = community.post({
    eventId: "fx-post-1", postId: "fixture-post-1",
    memberId: "fixture-member-free",
    body: "Fixture post (synthetic, not a real member win).",
    date: "2027-01-05",
  });
  const repostBeforeConsent = community.publicRepostCheck("fixture-post-1");
  community.setRepostConsent({
    eventId: "fx-consent-1", postId: "fixture-post-1",
    memberId: "fixture-member-free", consent: true, date: "2027-01-05",
  });
  const repostAfterConsent = community.publicRepostCheck("fixture-post-1");
  const staffReply = community.requestStaffReply({
    eventId: "fx-staff-1", memberId: "fixture-member-core", date: "2027-01-05",
  });

  return {
    realPlan, realReadiness, realCommunityReadiness,
    plan, submitted, selfCheck, checked, scheduled, published,
    fixtureReadiness, freeJoin, coreJoin, lapsed, posted,
    repostBeforeConsent, repostAfterConsent, staffReply,
  };
}

const seam = (v) => (v === null || v === undefined ? "Seam — not made yet" : String(v));

export function cycleView(result) {
  const cycle = result.realPlan.cycle;
  return {
    title: "This cycle (real config, content later)",
    sections: [
      {
        title: "Cycle plan",
        rows: [
          { label: "Cycle", value: `${cycle.cycleId} · ${cycle.startDate} to ${cycle.endDate}` },
          { label: "Focus", value: seam(cycle.focusId) },
          { label: "Retest due this cycle", value: cycle.retestDue ? "Yes" : "No — every 3 cycles" },
          { label: "Blocked items", value: String(result.realPlan.blockedItems.length) },
          { label: "Delivery claim allowed", value: result.realReadiness.claimAllowed ? "Yes" : "No — blockers stand" },
        ],
      },
      {
        title: "Delivery pieces",
        rows: result.realReadiness.pieces.map((p) => ({
          label: p.itemId,
          value: `${p.status} · due ${p.dueDate} · content ${seam(p.contentId)}`,
        })),
      },
    ],
  };
}

export function communityView(result) {
  return {
    title: "Community (fixture scenario, labelled)",
    sections: [
      {
        title: "Who is in the room",
        rows: [
          { label: "Free member", value: `${result.freeJoin.status} · ${result.freeJoin.effectiveTier}` },
          { label: "Core member", value: `${result.coreJoin.status} · ${result.coreJoin.effectiveTier}` },
          { label: "Lapsed top member lands on", value: result.lapsed.effectiveTier },
          { label: "Staff 1-to-1 reply promised", value: result.staffReply.promisedReply ? "Yes" : "Never — links and community" },
        ],
      },
      {
        title: "Posts stay inside",
        rows: [
          { label: "Fixture post visibility", value: result.posted.visibility },
          { label: "Public repost before consent", value: result.repostBeforeConsent.allowed ? "Allowed" : `Blocked — ${result.repostBeforeConsent.reason}` },
          { label: "Public repost after author consent", value: result.repostAfterConsent.allowed ? "Allowed" : "Blocked" },
          { label: "Real community claim allowed", value: result.realCommunityReadiness.claimAllowed ? "Yes" : "No — scope, rules, prompts, labor are seams" },
        ],
      },
    ],
  };
}

export function productionView(result) {
  const cost = result.realReadiness.cost;
  const fixtureCost = result.fixtureReadiness.cost;
  return {
    title: "Production pipeline (fixture letter, labelled)",
    sections: [
      {
        title: "One letter, end to end",
        rows: [
          { label: "Submitted by", value: result.submitted.authorRole },
          { label: "Author checking own work", value: `Rejected — ${result.selfCheck.reason}` },
          { label: "Checked by", value: result.checked.checkerRole },
          { label: "Scheduled", value: result.scheduled.scheduledDate },
          { label: "Published (preview record)", value: `${result.published.publishedDate} · sent ${result.published.sent} · live ${result.published.live}` },
        ],
      },
      {
        title: "Cost gate",
        rows: [
          { label: "Real labor cost per member", value: seam(cost.perMemberPerCycleCents) },
          { label: "Real cost gate", value: cost.fitsFoundingEarner === null ? "Unknown — labor seams unnamed" : String(cost.fitsFoundingEarner) },
          { label: "Fixture cost per member (cents)", value: String(fixtureCost.perMemberPerCycleCents) },
          { label: "Fixture fits founding-earner revenue", value: fixtureCost.fitsFoundingEarner ? "Yes" : "No" },
        ],
      },
    ],
  };
}

export function seamsView(result) {
  const blockers = [
    ...result.realReadiness.blockers,
    ...result.realCommunityReadiness.blockers.map((b) => `community:${b}`),
  ];
  return {
    title: "Still gated",
    seams: [...new Set(blockers)].map((id) => ({ id })),
  };
}
