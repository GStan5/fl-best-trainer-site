import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { arbitrate, validateCta } from "./arbitration.mjs";
import { EMAIL_LEAD_CONFIG, validateEmailLeadConfig } from "./config.mjs";

const C = EMAIL_LEAD_CONFIG;
const DAY = C.time.dayMs;
const HOUR = C.time.hourMs;
const T0 = DAY * 20000;

// Labelled simulation branch: deliverability asserted verified by the
// caller. The shipped default stays blank/gated (tested separately).
const VERIFIED = {
  ...C,
  deliverabilityGate: { ...C.deliverabilityGate, status: "verified" },
};

const person = (overrides = {}) => ({
  personId: "person-1",
  marketingConsent: "granted",
  deliveryConsent: "granted",
  unsubscribed: false,
  suppressed: false,
  boughtAnything: false,
  boughtBeyondPitchTarget: false,
  silentDays: 0,
  ownedSubjectIds: ["plan-a"],
  ...overrides,
});

const item = (overrides = {}) => ({
  id: "item-1",
  personId: "person-1",
  kind: "sequence",
  campaignId: "sequence-step-1",
  dueAt: T0,
  copyApproved: true,
  cta: { type: "link", hrefRef: "cta-ref-1" },
  ...overrides,
});

const run = (queue, overrides = {}) =>
  arbitrate(overrides.config ?? VERIFIED, {
    now: overrides.now ?? T0,
    queue,
    persons: overrides.persons ?? [person()],
    history: overrides.history ?? [],
    allowlistPersonIds:
      overrides.allowlistPersonIds === undefined
        ? ["person-1"]
        : overrides.allowlistPersonIds,
  });

const only = (result) => {
  assert.equal(result.decisions.length, 1);
  return result.decisions[0];
};
const byId = (result, id) => result.decisions.find((d) => d.itemId === id);

test("shipped config is valid; deliverability and rotation ship blank/owed", () => {
  assert.deepEqual(validateEmailLeadConfig(C), []);
  assert.equal(C.deliverabilityGate.status, null);
  assert.equal(C.leadMagnets.rotation.mechanism, null);
  assert.equal(C.sendGate.on, true);
  assert.equal(C.decisionStatus.collisionPriorities, "recommendation-not-decided");
  assert.equal(C.decisionStatus.capsAndCooldowns, "recommendation-not-decided");
});

test("a due, consented, allowlisted sequence email may send (preview only)", () => {
  const result = run([item()]);
  const d = only(result);
  assert.equal(d.action, "send");
  assert.equal(d.reasonCode, "send-allowed");
  assert.equal(result.previewOnly, true);
  assert.equal(result.live, false);
  assert.equal(result.sendPerformed, false);
});

test("suppression blocks even transactional delivery, terminally", () => {
  const d = only(
    run([item({ kind: "transactional-delivery", campaignId: "guide-delivery" })], {
      persons: [person({ suppressed: true, suppressionReason: "bounce" })],
    }),
  );
  assert.equal(d.action, "skip");
  assert.equal(d.terminal, true);
  assert.equal(d.reasonCode, "suppressed");
  assert.ok(d.reasons.includes("suppression-reason-bounce"));
});

test("blank suppression state gates instead of assuming", () => {
  const d = only(run([item()], { persons: [person({ suppressed: null })] }));
  assert.equal(d.action, "defer");
  assert.equal(d.reasonCode, "suppression-state-blank-gated");
});

test("unsubscribe stops marketing terminally but not a requested delivery", () => {
  const marketing = only(
    run([item()], { persons: [person({ unsubscribed: true })] }),
  );
  assert.equal(marketing.action, "skip");
  assert.equal(marketing.reasonCode, "unsubscribed");
  const delivery = only(
    run([item({ kind: "transactional-delivery", campaignId: "guide-delivery" })], {
      persons: [person({ unsubscribed: true })],
      allowlistPersonIds: [],
    }),
  );
  assert.equal(delivery.action, "send");
});

test("marketing consent denied skips; blank consent defers gated", () => {
  assert.equal(
    only(run([item()], { persons: [person({ marketingConsent: "denied" })] }))
      .reasonCode,
    "marketing-consent-denied",
  );
  const blank = only(
    run([item()], { persons: [person({ marketingConsent: null })] }),
  );
  assert.equal(blank.action, "defer");
  assert.equal(blank.reasonCode, "marketing-consent-blank-gated");
});

test("send gate: non-allowlisted marketing skip is terminal blackout", () => {
  const d = only(run([item()], { allowlistPersonIds: ["someone-else"] }));
  assert.equal(d.action, "skip");
  assert.equal(d.terminal, true);
  assert.equal(d.reasonCode, "skipped-not-allowlisted");
});

test("send gate: blank allowlist gates; transactional delivery is exempt", () => {
  const gated = only(run([item()], { allowlistPersonIds: null }));
  assert.equal(gated.action, "defer");
  assert.equal(gated.reasonCode, "send-gate-allowlist-blank-gated");
  const delivery = only(
    run([item({ kind: "transactional-delivery", campaignId: "guide-delivery" })], {
      allowlistPersonIds: null,
    }),
  );
  assert.equal(delivery.action, "send");
});

test("unapproved copy never goes; approval is caller-asserted, never invented", () => {
  for (const copyApproved of [false, null]) {
    const d = only(run([item({ copyApproved })]));
    assert.equal(d.action, "defer");
    assert.equal(d.reasonCode, "copy-not-approved-gated");
  }
});

test("zero-contact CTA seam rejects reply and book-call asks", () => {
  for (const type of ["reply", "book-call", "phone"]) {
    const d = only(run([item({ cta: { type, hrefRef: "x" } })]));
    assert.equal(d.action, "defer");
    assert.equal(d.reasonCode, "cta-zero-contact-invalid");
    assert.ok(d.reasons.some((r) => r.includes("zero-contact-violation")));
  }
  assert.deepEqual(validateCta(C, { type: "link", hrefRef: "ref" }), []);
  assert.ok(validateCta(C, null).includes("cta-missing"));
  assert.ok(
    validateCta(C, [
      { type: "link", hrefRef: "a" },
      { type: "link", hrefRef: "b" },
    ]).includes("cta-must-be-exactly-one"),
  );
  assert.ok(
    validateCta(C, { type: "link", hrefRef: "" }).includes("cta-href-ref-missing"),
  );
});

test("deliverability blank/blocked defers marketing, never fakes readiness", () => {
  const blank = only(run([item()], { config: C }));
  assert.equal(blank.action, "defer");
  assert.equal(blank.reasonCode, "deliverability-gate-blank-gated");
  const blocked = only(
    run([item()], {
      config: {
        ...C,
        deliverabilityGate: { ...C.deliverabilityGate, status: "blocked" },
      },
    }),
  );
  assert.equal(blocked.reasonCode, "deliverability-gate-blocked");
  const delivery = only(
    run([item({ kind: "transactional-delivery", campaignId: "guide-delivery" })], {
      config: C,
    }),
  );
  assert.equal(delivery.action, "send");
});

test("sequence pitch step skips anyone who already bought, advancing onward", () => {
  const d = only(
    run(
      [
        item({
          campaignId: "sequence-step-3-pitch",
          skipIfBoughtAnything: true,
          onSkipAdvanceTo: "sequence-step-4-check-in",
        }),
      ],
      { persons: [person({ boughtAnything: true })] },
    ),
  );
  assert.equal(d.action, "skip");
  assert.equal(d.reasonCode, "skipped-already-bought");
  assert.equal(d.advanceTo, "sequence-step-4-check-in");
});

test("non-pitch check-in still goes to buyers; blank bought state gates pitch", () => {
  const checkIn = only(
    run([item({ campaignId: "sequence-step-4-check-in" })], {
      persons: [person({ boughtAnything: true })],
    }),
  );
  assert.equal(checkIn.action, "send");
  const gated = only(
    run([item({ skipIfBoughtAnything: true })], {
      persons: [person({ boughtAnything: null })],
    }),
  );
  assert.equal(gated.action, "defer");
  assert.equal(gated.reasonCode, "bought-state-blank-gated");
});

test("post-purchase nudge skips buyers past its target", () => {
  const d = only(
    run(
      [
        item({
          kind: "post-purchase",
          campaignId: "post-purchase-nudge",
          skipIfBoughtBeyondPitchTarget: true,
        }),
      ],
      { persons: [person({ boughtAnything: true, boughtBeyondPitchTarget: true })] },
    ),
  );
  assert.equal(d.action, "skip");
  assert.equal(d.reasonCode, "skipped-bought-beyond-pitch-target");
});

test("weekly is never skipped for buying (per-recipient deal)", () => {
  const d = only(
    run([item({ kind: "weekly", campaignId: "weekly-1" })], {
      persons: [person({ boughtAnything: true, boughtBeyondPitchTarget: true })],
    }),
  );
  assert.equal(d.action, "send");
});

test("plan-update goes only to owners and only after the update is live", () => {
  const base = {
    kind: "plan-update",
    campaignId: "plan-update-1",
    subjectId: "plan-a",
    updateLive: true,
  };
  assert.equal(only(run([item(base)])).action, "send");
  assert.equal(
    only(run([item(base)], { persons: [person({ ownedSubjectIds: [] })] }))
      .reasonCode,
    "skipped-not-owner",
  );
  assert.equal(
    only(run([item(base)], { persons: [person({ ownedSubjectIds: null })] }))
      .reasonCode,
    "ownership-blank-gated",
  );
  const held = only(run([item({ ...base, updateLive: false })]));
  assert.equal(held.action, "defer");
  assert.equal(held.reasonCode, "update-not-live-yet-held");
  assert.equal(
    only(run([item({ ...base, updateLive: null })])).reasonCode,
    "update-live-state-blank-gated",
  );
});

test("plan-update guard holds a second update inside the window, not dropped", () => {
  const d = only(
    run(
      [
        item({
          kind: "plan-update",
          campaignId: "plan-update-2",
          subjectId: "plan-a",
          updateLive: true,
        }),
      ],
      {
        history: [
          {
            personId: "person-1",
            kind: "plan-update",
            dedupeKey: "person-1|plan-update|plan-update-1",
            subjectId: "plan-a",
            sentAt: T0 - 10 * DAY,
          },
        ],
      },
    ),
  );
  assert.equal(d.action, "defer");
  assert.equal(d.terminal, false);
  assert.equal(d.reasonCode, "plan-update-frequency-guard-held");
  assert.equal(d.earliestAt, T0 - 10 * DAY + C.planUpdateGuard.days * DAY);
});

test("duplicate already sent and duplicate queued never send twice", () => {
  const sent = only(
    run([item()], {
      history: [
        {
          personId: "person-1",
          kind: "sequence",
          dedupeKey: "person-1|sequence|sequence-step-1",
          sentAt: T0 - DAY,
        },
      ],
    }),
  );
  assert.equal(sent.action, "skip");
  assert.equal(sent.reasonCode, "duplicate-already-sent");
  const result = run([item({ id: "a" }), item({ id: "b" })]);
  assert.equal(byId(result, "a").action, "send");
  assert.equal(byId(result, "b").reasonCode, "duplicate-queued");
});

test("not-yet-due defers with earliestAt; expired drops terminally", () => {
  const early = only(run([item({ dueAt: T0 + DAY })]));
  assert.equal(early.action, "defer");
  assert.equal(early.reasonCode, "not-due-yet");
  assert.equal(early.earliestAt, T0 + DAY);
  const expired = only(
    run([item({ dueAt: T0 - 2 * DAY, expiresAt: T0 - DAY })]),
  );
  assert.equal(expired.action, "skip");
  assert.equal(expired.reasonCode, "expired");
});

test("sunset: silent past threshold defers sequence/weekly to winback path", () => {
  for (const kind of ["sequence", "weekly"]) {
    const d = only(
      run([item({ kind, campaignId: `${kind}-x` })], {
        persons: [person({ silentDays: C.sunset.silentDays })],
      }),
    );
    assert.equal(d.action, "defer");
    assert.equal(d.reasonCode, "sunset-winback-required");
  }
  const winback = only(
    run([item({ kind: "winback", campaignId: "winback-1" })], {
      persons: [person({ silentDays: C.sunset.silentDays + 30 })],
    }),
  );
  assert.equal(winback.action, "send");
  const blank = only(run([item()], { persons: [person({ silentDays: null })] }));
  assert.equal(blank.reasonCode, "engagement-state-blank-gated");
});

test("collision: priority order decides, loser defers under the daily cap", () => {
  const result = run([
    item({ id: "weekly", kind: "weekly", campaignId: "weekly-1" }),
    item({ id: "seq", kind: "sequence", campaignId: "sequence-step-1" }),
    item({
      id: "delivery",
      kind: "transactional-delivery",
      campaignId: "guide-delivery",
    }),
  ]);
  assert.equal(byId(result, "delivery").action, "send");
  assert.equal(byId(result, "seq").action, "send");
  const weekly = byId(result, "weekly");
  assert.equal(weekly.action, "defer");
  assert.equal(weekly.reasonCode, "cap-marketing-per-day");
  assert.equal(weekly.earliestAt, T0 + DAY);
  // Decisions come back in caller queue order.
  assert.deepEqual(
    result.decisions.map((d) => d.itemId),
    ["weekly", "seq", "delivery"],
  );
});

test("collision tie-break is deterministic: earlier dueAt, then id", () => {
  const result = run([
    item({ id: "b", campaignId: "sequence-b", dueAt: T0 - HOUR }),
    item({ id: "a", campaignId: "sequence-a", dueAt: T0 - 2 * HOUR }),
  ]);
  assert.equal(byId(result, "a").action, "send");
  assert.equal(byId(result, "b").action, "defer");
});

test("caps: rolling window ceiling and cooldown defer with earliestAt", () => {
  const history = [6, 4, 2].map((daysAgo, i) => ({
    personId: "person-1",
    kind: "weekly",
    dedupeKey: `person-1|weekly|weekly-old-${i}`,
    sentAt: T0 - daysAgo * DAY,
  }));
  const windowed = only(run([item()], { history }));
  assert.equal(windowed.reasonCode, "cap-marketing-per-window");
  assert.equal(
    windowed.earliestAt,
    T0 - 6 * DAY + C.caps.rollingWindowDays * DAY,
  );
  const cooled = only(
    run([item()], {
      now: T0 + 21 * HOUR,
      history: [
        {
          personId: "person-1",
          kind: "weekly",
          dedupeKey: "person-1|weekly|weekly-old",
          sentAt: T0 + 2 * HOUR,
        },
      ],
    }),
  );
  // 19h after the last marketing send: inside the 20h cooldown but the
  // rolling-day cap (1 per 24h) fires first — either way it defers.
  assert.equal(cooled.action, "defer");
  assert.ok(cooled.earliestAt > T0 + 21 * HOUR);
});

test("transactional delivery does not consume the marketing cap", () => {
  const result = run(
    [
      item({ id: "seq", campaignId: "sequence-step-1" }),
      item({
        id: "delivery",
        kind: "transactional-delivery",
        campaignId: "guide-delivery",
      }),
    ],
    {
      history: [
        {
          personId: "person-1",
          kind: "transactional-delivery",
          dedupeKey: "person-1|transactional-delivery|receipt-1",
          sentAt: T0 - HOUR,
        },
      ],
    },
  );
  assert.equal(byId(result, "seq").action, "send");
  assert.equal(byId(result, "delivery").action, "send");
});

test("different persons do not collide with each other", () => {
  const result = run(
    [
      item({ id: "a", personId: "person-1" }),
      item({ id: "b", personId: "person-2" }),
    ],
    {
      persons: [person(), person({ personId: "person-2" })],
      allowlistPersonIds: ["person-1", "person-2"],
    },
  );
  assert.equal(byId(result, "a").action, "send");
  assert.equal(byId(result, "b").action, "send");
});

test("every decision carries a reason and preview flags", () => {
  const result = run([
    item({ id: "a" }),
    item({ id: "b", kind: "weekly", campaignId: "weekly-1" }),
    item({ id: "c", kind: "winback", campaignId: "winback-1", dueAt: T0 + DAY }),
  ]);
  for (const d of result.decisions) {
    assert.ok(d.reasonCode);
    assert.ok(d.reasons.length >= 1);
    assert.equal(d.previewOnly, true);
    assert.equal(d.live, false);
  }
});

test("strict input: smuggled copy, price, or priority override is rejected", () => {
  assert.throws(() => run([item({ body: "words" })]), /unknown key "body"/);
  assert.throws(() => run([item({ priceMinor: 100 })]), /unknown key/);
  assert.throws(() => run([item({ priorityRank: 1 })]), /unknown key/);
  assert.throws(
    () => run([item()], { persons: [person({ email: "a@example.com" })] }),
    /unknown key "email"/,
  );
  assert.throws(() => run([item({ kind: "broadcast" })]), /unknown kind/);
  assert.throws(() => run([item(), item()]), /duplicate queue item id/);
  assert.throws(
    () => run([item({ personId: "ghost" })]),
    /unknown personId/,
  );
  assert.throws(
    () => run([item({ dueAt: T0, expiresAt: T0 - 1 })]),
    /expiresAt is before dueAt/,
  );
});

test("config tampering fails loud: test order, marketing gate, ranks", () => {
  const badOrder = {
    ...C,
    leadMagnets: {
      ...C.leadMagnets,
      variationTestOrder: ["headline", "subheadline", "image"],
    },
  };
  assert.ok(validateEmailLeadConfig(badOrder).length > 0);
  assert.throws(() => run([item()], { config: badOrder }), /invalid config/);
  const badKind = {
    ...C,
    kinds: {
      ...C.kinds,
      weekly: { ...C.kinds.weekly, sendGateApplies: false },
    },
  };
  assert.ok(validateEmailLeadConfig(badKind).length > 0);
});

test("logic modules carry no site/db/network imports and no copy or prices", () => {
  for (const file of ["arbitration.mjs", "registry.mjs", "simulation.mjs"]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    const imports = [...source.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
    for (const specifier of imports) {
      assert.ok(
        specifier.startsWith("./"),
        `${file} imports non-local ${specifier}`,
      );
    }
    assert.ok(!source.includes("fetch("), file);
    assert.ok(!/\$\d/.test(source), `${file} carries a price literal`);
  }
});

test("expiry trumps gated deferral: held mail drops instead of deferring forever", () => {
  const d = only(
    run([item({ dueAt: T0 - 2 * DAY, expiresAt: T0 - DAY, copyApproved: null })], {
      config: C, // deliverability blank would otherwise defer
    }),
  );
  assert.equal(d.action, "skip");
  assert.equal(d.reasonCode, "expired");
});

test("history facts are validated: future sends and cross-person dedupe rejected", () => {
  assert.throws(
    () =>
      run([item()], {
        history: [
          {
            personId: "person-1",
            kind: "sequence",
            dedupeKey: "person-1|sequence|sequence-step-1",
            sentAt: T0 + DAY,
          },
        ],
      }),
    /in the future/,
  );
  assert.throws(
    () =>
      run([item()], {
        history: [
          {
            personId: "person-2",
            kind: "sequence",
            dedupeKey: "person-1|sequence|sequence-step-1",
            sentAt: T0 - DAY,
          },
        ],
      }),
    /cross-person dedupe/,
  );
  assert.throws(
    () =>
      run([item()], {
        history: [
          {
            personId: "person-1",
            kind: "plan-update",
            dedupeKey: "person-1|plan-update|plan-update-1",
            sentAt: T0 - DAY,
          },
        ],
      }),
    /needs a subjectId/,
  );
});
