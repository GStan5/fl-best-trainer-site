// Referral attribution — first-touch, partner vs member kept distinct.
//
// Rules:
// - The first touch for a lead wins and is never overwritten. Later touches
//   are kept in an audit list as ignored, so a second referrer (or the same
//   referrer again) cannot steal or refresh attribution.
// - Self-referral is ignored, never attributed.
// - A touch after the conversion cannot claim it; a conversion outside the
//   attribution window is not attributed. The first conversion locks an
//   attribution snapshot; later conversions never re-attribute.
// - Reward eligibility is gated by config: while a kind's reward is null
//   (open decision) eligibility is unknown/gated and reward is null —
//   never granted, never priced here. Partner config never enables member
//   rewards and vice versa. Even when eligible, this module grants nothing;
//   it returns facts for a downstream system.

import { assertValidReferralProofConfig, REFERRAL_PROOF_CONFIG } from "./config.mjs";
import {
  copy,
  createEventRegistry,
  daysBetween,
  parseIsoDate,
  requireEnum,
  requireId,
} from "./validation.mjs";

export function createReferralLedger(config = REFERRAL_PROOF_CONFIG) {
  assertValidReferralProofConfig(config);
  const events = createEventRegistry(config.profileId);
  const leads = new Map(); // leadId -> { firstTouch, laterTouches[], conversions[] }

  function leadFor(leadId) {
    let lead = leads.get(leadId);
    if (!lead) {
      lead = { leadId, firstTouch: null, laterTouches: [], conversions: [] };
      leads.set(leadId, lead);
    }
    return lead;
  }

  function recordTouch(input) {
    const replay = events.check(input);
    if (replay) return { ...replay, status: "duplicate_event" };
    const leadId = requireId(input.leadId, "leadId");
    const referrerId = requireId(input.referrerId, "referrerId");
    const referrerKind = requireEnum(input.referrerKind, config.referrerKinds, "referrerKind");
    parseIsoDate(input.touchedOn, "touchedOn");
    const codeId = input.codeId === undefined ? null : requireId(input.codeId, "codeId");

    const touch = {
      leadId,
      referrerId,
      referrerKind,
      touchedOn: input.touchedOn,
      codeId,
    };
    const lead = leadFor(leadId);
    let receipt;
    if (referrerId === leadId) {
      lead.laterTouches.push({ ...touch, ignoredReason: "self_referral" });
      receipt = { status: "ignored_self_referral", eventId: input.eventId, touch };
    } else if (lead.firstTouch === null) {
      lead.firstTouch = touch;
      receipt = { status: "attributed_first_touch", eventId: input.eventId, touch };
    } else {
      // First touch wins even if this touch is dated earlier: arrival order
      // is the record; backdating a touch cannot rewrite attribution.
      lead.laterTouches.push({ ...touch, ignoredReason: "later_touch_first_touch_wins" });
      receipt = {
        status: "ignored_later_touch",
        eventId: input.eventId,
        touch,
        firstTouch: copy(lead.firstTouch),
      };
    }
    return events.record(input.eventId, receipt);
  }

  function recordConversion(input) {
    const replay = events.check(input);
    if (replay) return { ...replay, status: "duplicate_event" };
    const leadId = requireId(input.leadId, "leadId");
    const conversionKind = requireEnum(
      input.conversionKind,
      config.conversionKinds,
      "conversionKind",
    );
    parseIsoDate(input.convertedOn, "convertedOn");

    const lead = leadFor(leadId);
    const attribution = attributionSnapshot(lead, input.convertedOn);
    const conversion = {
      leadId,
      conversionKind,
      convertedOn: input.convertedOn,
      attribution,
    };
    lead.conversions.push(conversion);
    return events.record(input.eventId, {
      status: "conversion_recorded",
      eventId: input.eventId,
      conversion,
      // The first conversion is the one reward eligibility reads.
      isFirstConversion: lead.conversions.length === 1,
    });
  }

  function attributionSnapshot(lead, onIso, futureReason = "touch_after_conversion") {
    const touch = lead.firstTouch;
    if (!touch) {
      return { status: "unattributed", reason: "no_first_touch", referrerId: null, referrerKind: null };
    }
    const ageDays = daysBetween(touch.touchedOn, onIso);
    if (ageDays < 0) {
      return {
        status: "unattributed",
        reason: futureReason,
        referrerId: touch.referrerId,
        referrerKind: touch.referrerKind,
        ageDays,
      };
    }
    if (ageDays > config.attributionWindowDays) {
      return {
        status: "unattributed",
        reason: "outside_attribution_window",
        referrerId: touch.referrerId,
        referrerKind: touch.referrerKind,
        ageDays,
        windowDays: config.attributionWindowDays,
      };
    }
    return {
      status: "attributed",
      reason: null,
      referrerId: touch.referrerId,
      referrerKind: touch.referrerKind,
      touchedOn: touch.touchedOn,
      ageDays,
      windowDays: config.attributionWindowDays,
    };
  }

  function attributionFor(leadId, asOfIso) {
    requireId(leadId, "leadId");
    parseIsoDate(asOfIso, "asOfIso");
    const lead = leads.get(leadId);
    if (!lead) {
      return { leadId, status: "unattributed", reason: "unknown_lead", referrerId: null, referrerKind: null };
    }
    return { leadId, ...attributionSnapshot(lead, asOfIso, "touch_in_future") };
  }

  // Eligibility facts only. eligible: true | false | null (null = cannot
  // decide because the reward itself is an open decision). reward is the
  // configured rewardId or null; granted is always false here.
  function rewardEligibility(leadId) {
    requireId(leadId, "leadId");
    const lead = leads.get(leadId);
    const base = { leadId, eligible: false, reward: null, granted: false };
    if (!lead || lead.conversions.length === 0) {
      return { ...base, status: "not_eligible", reasons: ["no_conversion"] };
    }
    const first = lead.conversions[0];
    // Attribution is locked per conversion snapshot; eligibility reads the
    // attributed conversions (a guide signup first does not burn a later
    // purchase-trigger reward, and no conversion re-attributes).
    const attributed = lead.conversions.filter((c) => c.attribution.status === "attributed");
    if (attributed.length === 0) {
      return { ...base, status: "not_eligible", reasons: [first.attribution.reason ?? "unattributed"] };
    }
    const attr = attributed[0].attribution;
    const rewardConfig = config.rewards[attr.referrerKind] ?? null;
    if (rewardConfig === null) {
      return {
        ...base,
        eligible: null,
        status: "gated_open_decision",
        reasons: [`no_${attr.referrerKind}_reward_decided`],
        referrerId: attr.referrerId,
        referrerKind: attr.referrerKind,
      };
    }
    if (!attributed.some((c) => c.conversionKind === rewardConfig.triggerConversionKind)) {
      return {
        ...base,
        status: "not_eligible",
        reasons: ["conversion_kind_is_not_reward_trigger"],
        referrerId: attr.referrerId,
        referrerKind: attr.referrerKind,
      };
    }
    return {
      ...base,
      eligible: true,
      status: "eligible_not_granted",
      reasons: [],
      reward: rewardConfig.rewardId,
      referrerId: attr.referrerId,
      referrerKind: attr.referrerKind,
    };
  }

  // Level counts by kind (never merged) plus a conversion rate that obeys
  // single-dot discipline: below the minimum sample the rate is blank
  // (null), labelled a hypothesis — never a faked percentage.
  function report() {
    const byKind = {};
    for (const kind of config.referrerKinds) {
      byKind[kind] = { firstTouches: 0, attributedConversions: 0 };
    }
    let leadsWithFirstTouch = 0;
    let firstConversions = 0;
    let attributedFirstConversions = 0;
    for (const lead of leads.values()) {
      if (lead.firstTouch) {
        leadsWithFirstTouch += 1;
        byKind[lead.firstTouch.referrerKind].firstTouches += 1;
      }
      if (lead.conversions.length > 0) {
        firstConversions += 1;
        const attr = lead.conversions[0].attribution;
        if (attr.status === "attributed") {
          attributedFirstConversions += 1;
          byKind[attr.referrerKind].attributedConversions += 1;
        }
      }
    }
    const min = config.proof.aggregateMinSample;
    const rateKnown = firstConversions >= min;
    return {
      profileId: config.profileId,
      leadsWithFirstTouch,
      firstConversions,
      attributedFirstConversions,
      byKind,
      attributedRate: rateKnown ? attributedFirstConversions / firstConversions : null,
      attributedRateStatus: rateKnown ? "rate" : "single_dot_hypothesis",
      aggregateMinSample: min,
    };
  }

  function snapshotLead(leadId) {
    requireId(leadId, "leadId");
    const lead = leads.get(leadId);
    return lead ? copy(lead) : null;
  }

  return { recordTouch, recordConversion, attributionFor, rewardEligibility, report, snapshotLead };
}
