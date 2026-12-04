import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MEMBERSHIP_COMMUNITY_CONFIG,
  validateMembershipCommunityConfig,
} from "./config.mjs";
import { createMembershipProduction } from "./production.mjs";
import { createCommunity } from "./community.mjs";
import { runScenario, cycleView, seamsView } from "./view-model.mjs";

const clone = (v) => structuredClone(v);

function fixtureConfig() {
  const cfg = clone(MEMBERSHIP_COMMUNITY_CONFIG);
  cfg.delivery.contentSeams = {
    programVersionId: "fixture-program-v1",
    letterCopyId: "fixture-letter-copy",
    formLibraryId: "fixture-form-library",
    numbersReportId: "fixture-numbers-report",
  };
  cfg.cycle.focusRotation = cfg.cycle.focusRotation.map((f) => ({
    ...f, contentId: `fixture-focus-${f.id}`, testId: `fixture-test-${f.id}`,
  }));
  cfg.community.launchScope = "light_async";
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

function plannedFixture() {
  const production = createMembershipProduction(fixtureConfig());
  production.planCycle({
    eventId: "plan-1", cycleId: "c1", cycleIndex: 1,
    startDate: "2027-01-04", date: "2027-01-04",
  });
  return production;
}

test("real config is valid and every content/labor seam is null", () => {
  assert.deepEqual(validateMembershipCommunityConfig(MEMBERSHIP_COMMUNITY_CONFIG), []);
  const seams = MEMBERSHIP_COMMUNITY_CONFIG.delivery.contentSeams;
  assert.ok(Object.values(seams).every((v) => v === null));
  assert.ok(Object.values(MEMBERSHIP_COMMUNITY_CONFIG.production.labor)
    .every((v) => v === null));
  assert.equal(MEMBERSHIP_COMMUNITY_CONFIG.community.launchScope, null);
});

test("config rejects smuggled decisions: 1-to-1 promise, consent off, founding split", () => {
  const a = clone(MEMBERSHIP_COMMUNITY_CONFIG);
  a.community.oneToOnePromise = true;
  assert.ok(validateMembershipCommunityConfig(a).length > 0);
  const b = clone(MEMBERSHIP_COMMUNITY_CONFIG);
  b.community.publicRepostConsentRequired = false;
  assert.ok(validateMembershipCommunityConfig(b).length > 0);
  const c = clone(MEMBERSHIP_COMMUNITY_CONFIG);
  c.tiers.founding.analytics = false;
  assert.ok(validateMembershipCommunityConfig(c).length > 0);
  const d = clone(MEMBERSHIP_COMMUNITY_CONFIG);
  d.extra = 1;
  assert.ok(validateMembershipCommunityConfig(d).length > 0);
});

test("cycle plan: 4 weekly letters, focus rotation, retest every 3 cycles", () => {
  const production = createMembershipProduction(fixtureConfig());
  const plan = production.planCycle({
    eventId: "p1", cycleId: "c1", cycleIndex: 1,
    startDate: "2027-01-04", date: "2027-01-04",
  });
  assert.equal(plan.cycle.endDate, "2027-01-31");
  assert.equal(plan.cycle.focusId, "balance");
  assert.equal(plan.cycle.retestDue, false);
  const letters = plan.items.filter((i) => i.kind === "letter");
  assert.deepEqual(letters.map((i) => i.dueDate),
    ["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"]);
  const plan3 = production.planCycle({
    eventId: "p3", cycleId: "c3", cycleIndex: 3,
    startDate: "2027-03-01", date: "2027-03-01",
  });
  assert.equal(plan3.cycle.focusId, "walking");
  assert.equal(plan3.cycle.retestDue, true);
});

test("focus rotation exhausted with repeat policy open reports the seam", () => {
  const production = createMembershipProduction(fixtureConfig());
  const plan = production.planCycle({
    eventId: "p5", cycleId: "c5", cycleIndex: 5,
    startDate: "2027-05-03", date: "2027-05-03",
  });
  assert.equal(plan.cycle.focusId, null);
  assert.equal(plan.cycle.focusSeam, "focus-repeat-policy-open");
  const readiness = production.readiness("c5", "2027-05-03");
  assert.equal(readiness.claimAllowed, false);
  assert.ok(readiness.blockers.some((b) => b.includes("focus-repeat-policy-open")));
});

test("real config plan blocks every content item and the delivery claim", () => {
  const production = createMembershipProduction(MEMBERSHIP_COMMUNITY_CONFIG);
  const plan = production.planCycle({
    eventId: "p1", cycleId: "c1", cycleIndex: 1,
    startDate: "2027-01-04", date: "2027-01-04",
  });
  assert.equal(plan.blockedItems.length, plan.items.length);
  const readiness = production.readiness("c1", "2027-01-04");
  assert.equal(readiness.claimAllowed, false);
  assert.ok(readiness.blockers.includes("community:launch-scope-open"));
  assert.ok(readiness.blockers.includes("cost:labor-seams-unknown"));
});

test("no content id, no submit or publish; claim gate holds on null seams", () => {
  const production = createMembershipProduction(MEMBERSHIP_COMMUNITY_CONFIG);
  production.planCycle({
    eventId: "p1", cycleId: "c1", cycleIndex: 1,
    startDate: "2027-01-04", date: "2027-01-04",
  });
  const submit = production.submitItem({
    eventId: "s1", itemId: "c1:letter:1", authorRole: "writer",
    contentId: null, date: "2027-01-04",
  });
  assert.equal(submit.status, "blocked");
  assert.equal(submit.reason, "content-seam-null");
  const publish = production.publishItem({
    eventId: "pub1", itemId: "c1:letter:1", date: "2027-01-04",
  });
  assert.equal(publish.status, "rejected");
});

test("pipeline: submit -> checker != author -> schedule -> publish preview only", () => {
  const production = plannedFixture();
  const itemId = "c1:letter:1";
  assert.equal(production.submitItem({
    eventId: "s1", itemId, authorRole: "writer",
    contentId: "fixture-letter-1", date: "2027-01-04",
  }).status, "submitted");
  const self = production.checkItem({
    eventId: "chk-self", itemId, checkerRole: "writer",
    approved: true, date: "2027-01-04",
  });
  assert.equal(self.reason, "checker-must-not-be-author");
  assert.equal(production.checkItem({
    eventId: "chk-1", itemId, checkerRole: "checker",
    approved: true, date: "2027-01-05",
  }).status, "checked");
  assert.equal(production.scheduleItem({
    eventId: "sch-1", itemId, scheduledDate: "2027-01-06", date: "2027-01-05",
  }).status, "scheduled");
  const published = production.publishItem({
    eventId: "pub-1", itemId, date: "2027-01-08",
  });
  assert.equal(published.status, "published_preview");
  assert.equal(published.sent, false);
  assert.equal(published.live, false);
  assert.equal(published.lateDays, 4);
});

test("non-boolean approval approves nothing; rejection returns for changes", () => {
  const production = plannedFixture();
  const itemId = "c1:letter:2";
  production.submitItem({
    eventId: "s1", itemId, authorRole: "writer",
    contentId: "fixture-letter-2", date: "2027-01-11",
  });
  for (const [i, approved] of ["yes", 1, {}, null].entries()) {
    const r = production.checkItem({
      eventId: `chk-bad-${i}`, itemId, checkerRole: "checker",
      approved, date: "2027-01-11",
    });
    assert.equal(r.reason, "approved-must-be-boolean");
    assert.equal(production.getItem(itemId).status, "submitted");
  }
  const rejected = production.checkItem({
    eventId: "chk-no", itemId, checkerRole: "checker",
    approved: false, date: "2027-01-12",
  });
  assert.equal(rejected.status, "changes_requested");
  // Resubmission after changes is allowed and clears the checker.
  assert.equal(production.submitItem({
    eventId: "s2", itemId, authorRole: "writer",
    contentId: "fixture-letter-2b", date: "2027-01-13",
  }).status, "submitted");
  assert.equal(production.getItem(itemId).checkerRole, null);
});

test("dates never backdate: check/schedule/publish ordering enforced", () => {
  const production = plannedFixture();
  const itemId = "c1:letter:1";
  production.submitItem({
    eventId: "s1", itemId, authorRole: "writer",
    contentId: "fixture-letter-1", date: "2027-01-05",
  });
  assert.equal(production.checkItem({
    eventId: "chk-early", itemId, checkerRole: "checker",
    approved: true, date: "2027-01-04",
  }).reason, "check-before-submit");
  production.checkItem({
    eventId: "chk-1", itemId, checkerRole: "checker",
    approved: true, date: "2027-01-07",
  });
  assert.equal(production.scheduleItem({
    eventId: "sch-early", itemId, scheduledDate: "2027-01-06", date: "2027-01-06",
  }).reason, "schedule-event-before-check");
  production.scheduleItem({
    eventId: "sch-1", itemId, scheduledDate: "2027-01-10", date: "2027-01-07",
  });
  assert.equal(production.publishItem({
    eventId: "pub-early", itemId, date: "2027-01-09",
  }).reason, "publish-before-scheduled-date");
});

test("idempotent replay duplicates; mutated replay conflicts; cross-profile rejected", () => {
  const production = plannedFixture();
  const event = {
    eventId: "s1", itemId: "c1:letter:1", authorRole: "writer",
    contentId: "fixture-letter-1", date: "2027-01-04",
  };
  assert.equal(production.submitItem(event).status, "submitted");
  assert.equal(production.submitItem(event).duplicate, true);
  const mutated = production.submitItem({ ...event, contentId: "fixture-other" });
  assert.equal(mutated.status, "conflict");
  assert.equal(production.getItem("c1:letter:1").contentId, "fixture-letter-1");
  const cross = production.submitItem({
    eventId: "s-cross", profileId: "profile-2", itemId: "c1:letter:2",
    authorRole: "writer", contentId: "fixture-x", date: "2027-01-11",
  });
  assert.equal(cross.reason, "cross-profile");
});

test("cost gate: null labor is unknown, fixture labor computes honestly", () => {
  const real = createMembershipProduction(MEMBERSHIP_COMMUNITY_CONFIG);
  const realCost = real.costReport();
  assert.equal(realCost.perMemberPerCycleCents, null);
  assert.equal(realCost.fitsFoundingEarner, null);
  assert.ok(realCost.missingSeams.length > 0);

  const fixture = createMembershipProduction(fixtureConfig());
  const cost = fixture.costReport();
  // 4 letters x 1h x 5000 + 4h moderator x 4000 + 2000 platform
  // = 38000 cents/cycle over 100 members = 380/member.
  assert.equal(cost.totalCostPerCycleCents, 38000);
  assert.equal(cost.perMemberPerCycleCents, 380);
  assert.equal(cost.fitsFoundingEarner, true);

  const expensive = fixtureConfig();
  expensive.production.labor.memberCount = 1;
  const pricey = createMembershipProduction(expensive).costReport();
  assert.equal(pricey.fitsFoundingEarner, false);
});

test("entitlement: free room, paid program, founding = top, lapsed lands on free", () => {
  const community = createCommunity(MEMBERSHIP_COMMUNITY_CONFIG);
  const free = community.entitlement({ tier: "free" });
  assert.equal(free.entitlements.communityPost, true);
  assert.equal(free.entitlements.program, false);
  assert.equal(free.entitlements.letter, false);
  const core = community.entitlement({ tier: "core", membershipActive: true });
  assert.equal(core.entitlements.program, true);
  assert.equal(core.entitlements.analytics, false);
  const founding = community.entitlement({ tier: "founding", membershipActive: true });
  const top = community.entitlement({ tier: "top", membershipActive: true });
  assert.deepEqual(founding.entitlements, top.entitlements);
  const lapsed = community.entitlement({ tier: "top", membershipActive: false, lapsed: true });
  assert.equal(lapsed.effectiveTier, "free");
  assert.equal(lapsed.entitlements.program, false);
  assert.equal(lapsed.entitlements.communityPost, true);
});

test("non-boolean membershipActive grants no paid access", () => {
  const community = createCommunity(MEMBERSHIP_COMMUNITY_CONFIG);
  for (const membershipActive of ["yes", 1, {}, null, undefined]) {
    const ent = community.entitlement({ tier: "core", membershipActive });
    assert.equal(ent.effectiveTier, "free");
    assert.equal(ent.entitlements.program, false);
  }
  assert.equal(community.entitlement({ tier: "nope" }).status, "unknown-tier");
});

test("join/post/report/moderate with moderator != author", () => {
  const community = createCommunity(fixtureConfig());
  community.join({
    eventId: "j1", memberId: "m-free", tier: "free", date: "2027-01-04",
  });
  community.join({
    eventId: "j2", memberId: "m-core", tier: "core",
    membershipActive: true, date: "2027-01-04",
  });
  const posted = community.post({
    eventId: "post-1", postId: "post-1", memberId: "m-free",
    body: "Fixture post.", date: "2027-01-05",
  });
  assert.equal(posted.visibility, "community-only");
  assert.equal(community.post({
    eventId: "post-2", postId: "post-2", memberId: "stranger",
    body: "Nope.", date: "2027-01-05",
  }).reason, "not-a-member");
  const reported = community.report({
    eventId: "rep-1", postId: "post-1", memberId: "m-core",
    reason: "medical_advice", date: "2027-01-05",
  });
  assert.equal(reported.safetySeam, "medical-safety-review");
  assert.equal(reported.promisedReply, false);
  assert.equal(community.moderate({
    eventId: "mod-self", postId: "post-1", moderatorId: "m-free",
    action: "keep", date: "2027-01-06",
  }).reason, "not-the-moderator-role");
  const moderated = community.moderate({
    eventId: "mod-1", postId: "post-1", moderatorId: "moderator",
    action: "hide", date: "2027-01-06",
  });
  assert.equal(moderated.postStatus, "hidden");
  assert.equal(community.publicRepostCheck("post-1").allowed, false);
});

test("public repost needs author consent, strict boolean, revocable", () => {
  const community = createCommunity(fixtureConfig());
  community.join({ eventId: "j1", memberId: "m1", tier: "free", date: "2027-01-04" });
  community.join({ eventId: "j2", memberId: "m2", tier: "free", date: "2027-01-04" });
  community.post({
    eventId: "post-1", postId: "post-1", memberId: "m1",
    body: "Fixture win.", date: "2027-01-05",
  });
  assert.equal(community.publicRepostCheck("post-1").reason, "author-consent-required");
  assert.equal(community.setRepostConsent({
    eventId: "consent-other", postId: "post-1", memberId: "m2",
    consent: true, date: "2027-01-05",
  }).reason, "only-author-can-consent");
  assert.equal(community.setRepostConsent({
    eventId: "consent-bad", postId: "post-1", memberId: "m1",
    consent: "yes", date: "2027-01-05",
  }).reason, "consent-must-be-boolean");
  community.setRepostConsent({
    eventId: "consent-1", postId: "post-1", memberId: "m1",
    consent: true, date: "2027-01-05",
  });
  assert.equal(community.publicRepostCheck("post-1").allowed, true);
  community.setRepostConsent({
    eventId: "consent-2", postId: "post-1", memberId: "m1",
    consent: false, date: "2027-01-06",
  });
  assert.equal(community.publicRepostCheck("post-1").allowed, false);
});

test("staff reply request never promises 1-to-1", () => {
  const community = createCommunity(MEMBERSHIP_COMMUNITY_CONFIG);
  const routed = community.requestStaffReply({
    eventId: "staff-1", memberId: "m1", date: "2027-01-05",
  });
  assert.equal(routed.promisedReply, false);
  assert.equal(routed.promisedCall, false);
});

test("community readiness: real config claim off, fixture claim on", () => {
  const real = createCommunity(MEMBERSHIP_COMMUNITY_CONFIG).readiness();
  assert.equal(real.claimAllowed, false);
  assert.ok(real.blockers.includes("launch-scope-open"));
  assert.ok(real.blockers.includes("moderator-labor-unknown"));
  const fixture = createCommunity(fixtureConfig()).readiness();
  assert.equal(fixture.claimAllowed, true);
  assert.deepEqual(fixture.blockers, []);
});

test("community idempotency, conflict, and cross-profile gates", () => {
  const community = createCommunity(fixtureConfig());
  const join = { eventId: "j1", memberId: "m1", tier: "free", date: "2027-01-04" };
  assert.equal(community.join(join).status, "joined");
  assert.equal(community.join(join).duplicate, true);
  assert.equal(community.join({ ...join, memberId: "m2" }).status, "conflict");
  assert.equal(community.join({
    eventId: "j-cross", profileId: "profile-2", memberId: "m3",
    tier: "free", date: "2027-01-04",
  }).reason, "cross-profile");
});

test("caller mutation after the fact cannot rewrite stored state", () => {
  const cfg = fixtureConfig();
  const production = createMembershipProduction(cfg);
  cfg.production.labor.memberCount = 1;
  assert.equal(production.costReport().perMemberPerCycleCents, 380);
  const plan = production.planCycle({
    eventId: "p1", cycleId: "c1", cycleIndex: 1,
    startDate: "2027-01-04", date: "2027-01-04",
  });
  plan.items[0].status = "published_preview";
  assert.notEqual(production.getItem(plan.items[0].itemId).status, "published_preview");
});

test("view-model scenario: real seams labelled, fixture mechanics proven", () => {
  const result = runScenario();
  assert.equal(result.realReadiness.claimAllowed, false);
  assert.equal(result.published.status, "published_preview");
  assert.equal(result.selfCheck.reason, "checker-must-not-be-author");
  assert.equal(result.repostBeforeConsent.allowed, false);
  assert.equal(result.repostAfterConsent.allowed, true);
  const cycle = cycleView(result);
  assert.ok(JSON.stringify(cycle).includes("Seam — not made yet"));
  assert.ok(seamsView(result).seams.length > 0);
});

test("contrast palette pairs meet 4.5:1", () => {
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  assert.ok(ratio("#0A1A3F", "#FFFFFF") >= 4.5);
  assert.ok(ratio("#33415C", "#FFFFFF") >= 4.5);
  assert.ok(ratio("#7A4A00", "#FFF4E0") >= 4.5);
  assert.ok(ratio("#0A1A3F", "#F59E0B") >= 4.5);
});

test("checker P2-1: consent key cannot collide across colon ids", () => {
  const community = createCommunity(fixtureConfig());
  community.join({ eventId: "j1", memberId: "c", tier: "free", date: "2027-01-04" });
  community.join({ eventId: "j2", memberId: "b:c", tier: "free", date: "2027-01-04" });
  community.post({
    eventId: "post-1", postId: "a:b", memberId: "c",
    body: "Fixture.", date: "2027-01-05",
  });
  community.post({
    eventId: "post-2", postId: "a", memberId: "b:c",
    body: "Fixture.", date: "2027-01-05",
  });
  community.setRepostConsent({
    eventId: "consent-1", postId: "a:b", memberId: "c",
    consent: true, date: "2027-01-05",
  });
  assert.equal(community.publicRepostCheck("a:b").allowed, true);
  assert.equal(community.publicRepostCheck("a").allowed, false);
  community.setRepostConsent({
    eventId: "consent-2", postId: "a", memberId: "b:c",
    consent: false, date: "2027-01-06",
  });
  assert.equal(community.publicRepostCheck("a:b").allowed, true);
});

test("checker P2-2: demoted launch scope keeps the claim off", () => {
  const cfg = fixtureConfig();
  cfg.community.launchScope = "demoted_no_claim";
  const readiness = createCommunity(cfg).readiness();
  assert.equal(readiness.claimAllowed, false);
  assert.ok(readiness.blockers.includes("launch-scope-demoted"));
  const production = createMembershipProduction(cfg);
  production.planCycle({
    eventId: "p1", cycleId: "c1", cycleIndex: 1,
    startDate: "2027-01-04", date: "2027-01-04",
  });
  assert.equal(production.readiness("c1", "2027-01-04").claimAllowed, false);
  const bad = fixtureConfig();
  bad.community.launchScope = "full-live-with-1to1-calls";
  assert.ok(validateMembershipCommunityConfig(bad).length > 0);
});

test("checker P3-1: dates anchor to plan/join/post; duplicate cycle index rejected", () => {
  const production = plannedFixture();
  assert.equal(production.planCycle({
    eventId: "p-dup-index", cycleId: "c1-again", cycleIndex: 1,
    startDate: "2027-02-01", date: "2027-02-01",
  }).reason, "cycle-index-already-planned");
  assert.equal(production.submitItem({
    eventId: "s-backdated", itemId: "c1:letter:1", authorRole: "writer",
    contentId: "fixture-letter-1", date: "2020-01-01",
  }).reason, "submit-before-cycle-planned");
  production.submitItem({
    eventId: "s1", itemId: "c1:letter:1", authorRole: "writer",
    contentId: "fixture-letter-1", date: "2027-01-04",
  });
  production.checkItem({
    eventId: "chk-1", itemId: "c1:letter:1", checkerRole: "checker",
    approved: true, date: "2027-01-05",
  });
  assert.equal(production.scheduleItem({
    eventId: "sch-past", itemId: "c1:letter:1",
    scheduledDate: "2020-01-03", date: "2027-01-05",
  }).reason, "schedule-in-the-past");

  const community = createCommunity(fixtureConfig());
  community.join({ eventId: "j1", memberId: "m1", tier: "free", date: "2027-01-10" });
  assert.equal(community.post({
    eventId: "post-early", postId: "post-1", memberId: "m1",
    body: "Fixture.", date: "2027-01-05",
  }).reason, "post-before-join");
  community.post({
    eventId: "post-1", postId: "post-1", memberId: "m1",
    body: "Fixture.", date: "2027-01-11",
  });
  assert.equal(community.moderate({
    eventId: "mod-early", postId: "post-1", moderatorId: "moderator",
    action: "remove", date: "2027-01-05",
  }).reason, "moderate-before-post");
});

test("checker P3-2: only the moderator role moderates; actions are a closed set", () => {
  const community = createCommunity(fixtureConfig());
  community.join({ eventId: "j1", memberId: "moderator", tier: "free", date: "2027-01-04" });
  community.post({
    eventId: "post-1", postId: "post-1", memberId: "moderator",
    body: "Fixture.", date: "2027-01-05",
  });
  assert.equal(community.moderate({
    eventId: "mod-self", postId: "post-1", moderatorId: "moderator",
    action: "keep", date: "2027-01-06",
  }).reason, "moderator-must-not-be-author");
  const bad = fixtureConfig();
  bad.community.moderationActions = ["keep", "hide", "delete"];
  assert.ok(validateMembershipCommunityConfig(bad).length > 0);
});

test("checker P3-3: invented content id never names the config seam or the claim", () => {
  const production = createMembershipProduction(MEMBERSHIP_COMMUNITY_CONFIG);
  production.planCycle({
    eventId: "p1", cycleId: "c1", cycleIndex: 1,
    startDate: "2027-01-04", date: "2027-01-04",
  });
  production.submitItem({
    eventId: "s1", itemId: "c1:letter:1", authorRole: "writer",
    contentId: "invented-not-in-config", date: "2027-01-04",
  });
  production.checkItem({
    eventId: "chk-1", itemId: "c1:letter:1", checkerRole: "checker",
    approved: true, date: "2027-01-04",
  });
  production.scheduleItem({
    eventId: "sch-1", itemId: "c1:letter:1",
    scheduledDate: "2027-01-04", date: "2027-01-04",
  });
  const published = production.publishItem({
    eventId: "pub-1", itemId: "c1:letter:1", date: "2027-01-04",
  });
  assert.equal(published.status, "published_preview");
  const readiness = production.readiness("c1", "2027-01-04");
  assert.equal(readiness.claimAllowed, false);
  assert.ok(readiness.blockers.includes("c1:letter:1:config-content-seam-null"));
});

test("checker P3-4: zero labor rates cannot fake-pass the cost gate", () => {
  const cfg = fixtureConfig();
  cfg.production.labor.writerCostPerHourCents = 0;
  assert.ok(validateMembershipCommunityConfig(cfg).length > 0);
  const cfg2 = fixtureConfig();
  cfg2.production.labor.memberCount = 0;
  assert.ok(validateMembershipCommunityConfig(cfg2).length > 0);
});

test("checker P3-5: non-boolean lapsed flag fails safe to free", () => {
  const community = createCommunity(MEMBERSHIP_COMMUNITY_CONFIG);
  for (const lapsed of ["yes", 1, {}, null]) {
    const ent = community.entitlement({ tier: "top", membershipActive: true, lapsed });
    assert.equal(ent.effectiveTier, "free");
    assert.equal(ent.entitlements.program, false);
  }
});

test("re-checker P3-A: resubmit/schedule/report dates anchor to their causes", () => {
  const production = plannedFixture();
  const itemId = "c1:letter:1";
  production.submitItem({
    eventId: "s1", itemId, authorRole: "writer",
    contentId: "fixture-letter-1", date: "2027-01-04",
  });
  production.checkItem({
    eventId: "chk-no", itemId, checkerRole: "checker",
    approved: false, date: "2027-01-10",
  });
  assert.equal(production.submitItem({
    eventId: "s-backdated", itemId, authorRole: "writer",
    contentId: "fixture-letter-1b", date: "2027-01-05",
  }).reason, "resubmit-before-check");
  production.submitItem({
    eventId: "s2", itemId, authorRole: "writer",
    contentId: "fixture-letter-1b", date: "2027-01-11",
  });
  production.checkItem({
    eventId: "chk-1", itemId, checkerRole: "checker",
    approved: true, date: "2027-01-11",
  });
  assert.equal(production.scheduleItem({
    eventId: "sch-backdated", itemId,
    scheduledDate: "2027-01-20", date: "2027-01-01",
  }).reason, "schedule-event-before-check");

  const community = createCommunity(fixtureConfig());
  community.join({ eventId: "j1", memberId: "author", tier: "free", date: "2027-01-04" });
  community.join({ eventId: "j2", memberId: "reporter", tier: "free", date: "2027-01-20" });
  community.post({
    eventId: "post-1", postId: "post-1", memberId: "author",
    body: "Fixture.", date: "2027-01-05",
  });
  assert.equal(community.report({
    eventId: "rep-early", postId: "post-1", memberId: "reporter",
    reason: "spam", date: "2027-01-06",
  }).reason, "report-before-join");
});

test("re-checker P3-B: tier type coercion grants nothing", () => {
  const community = createCommunity(MEMBERSHIP_COMMUNITY_CONFIG);
  for (const tier of [["core"], 1, null, true]) {
    const ent = community.entitlement({ tier, membershipActive: true });
    assert.equal(ent.status, "unknown-tier");
    assert.equal(ent.entitlements.program, false);
  }
  assert.equal(community.join({
    eventId: "j-coerced", memberId: "m1", tier: ["core"],
    membershipActive: true, date: "2027-01-04",
  }).reason, "no-community-entitlement");
});
