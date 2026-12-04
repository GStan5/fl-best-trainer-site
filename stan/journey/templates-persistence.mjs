// Journey wiring: Flagship/Starter templates + persistence/account
// (preview only). The orchestrator owns no prices, copy, content, or
// policy: it passes upstream receipts (webhook access, onboarding fit,
// tracker/money facts) into the template and persistence slices and
// reports their receipts. The real template config stays gated (not
// trainable, not sellable, seams named); a labelled synthetic fixture
// config proves the training/logging wiring only and is never real
// content, price, or proof. Persistence is the in-memory event-log
// contract only: no database, network, sends, or live site.
import { TEMPLATE_CONFIG } from "../phase4-scale/flagship-starter/config.mjs";
import {
  accessView, fitDuration, instantiateWeek, lastTimeView,
  templateCompleteness,
} from "../phase4-scale/flagship-starter/templates.mjs";
import { createProgramEngine } from "../phase4-scale/flagship-starter/engine.mjs";
import { fixtureConfig, fullLogEvent } from "../phase4-scale/flagship-starter/fixture.mjs";
import { createStore, createOfflineQueue } from "../persistence-account/store.mjs";
import { accountViewModel } from "../persistence-account/account.mjs";

const at = (dateIso) => `${dateIso}T00:00:00Z`;

// Real path: webhook ownership/membership receipts -> template
// completeness + access view. Access is not trainability: with content
// seams open the real template stays not trainable / not sellable, the
// template price stays gated-null (the offer package price is a
// different receipt and is never copied into the template price seam),
// and Starter placement stays an open seam.
export function realTemplateGate({ ownershipAccess, membershipAccess }) {
  const flagship = templateCompleteness(TEMPLATE_CONFIG, "flagship");
  const starter = templateCompleteness(TEMPLATE_CONFIG, "starter");
  const asAccess = (v) => (v === true ? true : v === false ? false : null);
  const inputs = {
    ownership: asAccess(ownershipAccess?.allowed),
    membership: asAccess(membershipAccess?.allowed),
    trial: null, // unknown stays unknown, never assumed
  };
  return Object.freeze({
    synthetic: false,
    flagship: Object.freeze({
      completeness: flagship,
      access: accessView(TEMPLATE_CONFIG, "flagship", inputs),
    }),
    starter: Object.freeze({
      completeness: starter,
      access: accessView(TEMPLATE_CONFIG, "starter", inputs),
      placement: Object.freeze({ ...TEMPLATE_CONFIG.programs.starter.placement }),
    }),
    trainable: flagship.trainable === true && starter.trainable === true,
    sellable: flagship.sellable === true && starter.sellable === true,
  });
}

function progressEvent(accountId, eventId, dateIso, label, value) {
  return {
    accountId, eventId, type: "progress_recorded", atIso: at(dateIso),
    payload: { label, value: String(value) },
  };
}

// Persistence + fixture path. Consumes money/tracker receipts for the
// real account facts and the onboarding fit receipt (days + duration)
// for the labelled synthetic fixture engines. Downstream facts are
// appended only when the upstream receipt actually grants them.
export function wirePersistenceAndFixture({
  config, ownershipItemId, ownershipAccess, membershipTierId,
  membershipAccess, onboardingInputs, trackerDerived, tenure, guarantee,
  bill, moneyTenure,
}) {
  const store = createStore({ profileId: config.profileId });
  const accountId = config.persistence.accountId;
  // Real-account and fixture append receipts are kept in separate
  // buckets, each labelled with its stage, so the persistence stage
  // receipt never mixes fixture appends into the real account's list.
  const appends = [];
  const fixtureAppendReceipts = [];
  const skipped = [];
  const append = (event, bucket, stage) => {
    const receipt = Object.freeze({ ...store.appendEvent(event), stage });
    if (bucket) bucket.push(receipt);
    return receipt;
  };
  const appendProgress = (accountId, eventId, dateIso, label, value,
    bucket = appends, stage = "persistence") =>
    append(progressEvent(accountId, eventId, dateIso, label, value), bucket, stage);

  append({ accountId, eventId: "j-persist-account", type: "account_created",
    atIso: at(config.startDateIso) }, appends, "persistence");
  // Only a strict boolean true on the webhook receipt grants access;
  // a truthy non-boolean ("yes", 1) is unknown and grants nothing.
  if (ownershipAccess?.allowed === true &&
      typeof ownershipItemId === "string" && ownershipItemId.trim()) {
    append({ accountId, eventId: "j-persist-ownership", type: "ownership_granted",
      atIso: at(config.startDateIso), payload: { itemId: ownershipItemId } },
      appends, "persistence");
  } else skipped.push({ fact: "ownership",
    reason: ownershipAccess?.allowed === true
      ? "ownership-item-missing" : "webhook-access-not-granted" });
  if (membershipAccess?.allowed === true &&
      typeof membershipTierId === "string" && membershipTierId.trim()) {
    append({ accountId, eventId: "j-persist-membership", type: "membership_started",
      atIso: at(config.startDateIso), payload: { tier: membershipTierId } },
      appends, "persistence");
  } else skipped.push({ fact: "membership",
    reason: membershipAccess?.allowed === true
      ? "membership-tier-missing" : "webhook-access-not-granted" });

  // Tracker/money facts, labelled as the receipts they came from. The
  // tenure_week_banked event is not used for the free-weeks grant: the
  // money receipt says weeks toward the next earn reset to the snapshot
  // value, so the grant is recorded as progress, not banked weeks.
  const retestDateIso = trackerDerived.guarantee.retestRecordedOn;
  appendProgress(accountId, "j-persist-complete-weeks", retestDateIso,
    "complete-weeks", trackerDerived.completeWeeks);
  appendProgress(accountId, "j-persist-free-weeks", retestDateIso,
    "free-weeks-granted", tenure.receipt.freeWeeksGranted);
  // Only a strict boolean true issued flag (with a paid decision and a
  // positive safe-integer amount) issues credit; a truthy non-boolean
  // issued value issues, applies, and replays nothing.
  const creditMinor = guarantee.receipt?.creditMinor;
  const creditIssued = guarantee.receipt?.decision === "paid" &&
    guarantee.receipt?.issued === true &&
    Number.isSafeInteger(creditMinor) && creditMinor > 0;
  if (creditIssued) {
    append({ accountId, eventId: "j-persist-credit-issued", type: "credit_issued",
      atIso: at(retestDateIso),
      payload: { amountCents: creditMinor } }, appends, "persistence");
  } else skipped.push({ fact: "credit-issued",
    reason: guarantee.receipt?.decision !== "paid" ? "guarantee-not-paid"
      : guarantee.receipt?.issued !== true ? "guarantee-credit-not-issued"
      : "guarantee-credit-amount-invalid" });
  const creditAppliedMinor = bill.receipt?.creditAppliedMinor;
  if (creditIssued && Number.isSafeInteger(creditAppliedMinor) &&
      creditAppliedMinor > 0 && creditAppliedMinor <= creditMinor) {
    append({ accountId, eventId: "j-persist-credit-applied", type: "credit_applied",
      atIso: at(bill.receipt.chargedForDateIso),
      payload: { amountCents: creditAppliedMinor } }, appends, "persistence");
  } else if (creditAppliedMinor !== 0 && creditAppliedMinor != null &&
      creditAppliedMinor !== false) {
    skipped.push({ fact: "credit-applied", reason: "credit-not-issued-or-exceeds-issued" });
  }

  // Idempotent replay of the credit fact: duplicate, no double credit.
  const creditReplay = creditIssued
    ? store.appendEvent({ accountId, eventId: "j-persist-credit-issued",
        type: "credit_issued", atIso: at(retestDateIso),
        payload: { amountCents: creditMinor } })
    : null;

  // Offline queue: one queued fact flushes in order; a version conflict
  // then surfaces and the conflicting + trailing events stay pending,
  // never silently dropped or reordered.
  const queue = createOfflineQueue(store);
  queue.enqueue({ accountId, eventId: "j-persist-offline-progress",
    type: "progress_recorded", atIso: at(bill.receipt.chargedForDateIso),
    payload: { label: "weeks-toward-next-earn",
               value: String(moneyTenure.weeksTowardNextEarn) } });
  const offlineFlush = queue.flush();
  queue.enqueue({ accountId, eventId: "j-persist-offline-conflict",
    type: "tenure_week_banked", atIso: at(bill.receipt.chargedForDateIso),
    expectedVersion: 999 });
  queue.enqueue({ accountId, eventId: "j-persist-offline-trailing",
    type: "progress_recorded", atIso: at(bill.receipt.chargedForDateIso),
    payload: { label: "trailing", value: "retained" } });
  let offlineConflict = null;
  try {
    queue.flush();
  } catch (e) {
    offlineConflict = { code: e.code ?? null, message: e.message };
  }
  const pendingCount = queue.pendingCount();

  const state = store.getState(accountId);
  const account = accountViewModel(state, { pendingCount });

  // --- Labelled synthetic fixture path (never real content/price) ---
  const fixture = fixtureConfig();
  const dayOffsets = [...onboardingInputs.days];
  const durationMin = onboardingInputs.durationMin;
  const flagshipWeek = instantiateWeek(fixture, {
    programId: "flagship", weekIndex: 1,
    weekStartDateIso: config.startDateIso, dayOffsets, durationMin,
  });
  const firstSession = flagshipWeek.sessions[0];
  const [shortMin, longMin] = TEMPLATE_CONFIG.programs.flagship.durationsMin;
  const fit30 = fitDuration(fixture, firstSession, shortMin);
  const fit60 = fitDuration(fixture, firstSession, longMin);
  const flagshipEngine = createProgramEngine(fixture, {
    programId: "flagship", memberId: config.mainPersonId,
    startDateIso: config.startDateIso, dayOffsets, durationMin,
  });
  const flagshipLogs = flagshipEngine.prescribedSessions().map((session, i) =>
    flagshipEngine.logSession(fullLogEvent(session, `j-fixture-flagship-log-${i + 1}`)));
  const flagshipReplay = flagshipEngine.logSession(
    fullLogEvent(flagshipEngine.prescribedSessions()[0], "j-fixture-flagship-log-1"));
  const flagshipEvaluation = flagshipEngine.evaluate(
    flagshipWeek.sessions.at(-1).dateIso);

  const starterEngine = createProgramEngine(fixture, {
    programId: "starter", memberId: config.mainPersonId,
    startDateIso: config.startDateIso, dayOffsets,
    durationMin: TEMPLATE_CONFIG.programs.starter.defaultDurationMin,
  });
  const starterSessions = starterEngine.prescribedSessions();
  const starterLogs = starterSessions.slice(0, 17).map((session, i) =>
    starterEngine.logSession(fullLogEvent(session, `j-fixture-starter-log-${i + 1}`)));
  const lastStarter = starterSessions.at(-1);
  const partialLog = starterEngine.logSession({
    eventId: "j-fixture-starter-log-partial", type: "session_log",
    sessionId: lastStarter.sessionId, dateIso: lastStarter.dateIso,
    sets: [{ slotId: lastStarter.slots[0].slotId, setIndex: 1, reps: 8, weight: null }],
  });
  const starterAtPartial = starterEngine.evaluate(lastStarter.dateIso);
  const finalLog = starterEngine.logSession(
    fullLogEvent(lastStarter, "j-fixture-starter-log-18"));
  const starterEvaluation = starterEngine.evaluate(lastStarter.dateIso);

  // Session-log receipts appended to a separate labelled fixture
  // account (fixture progress never pollutes the real account view or
  // its append receipts), in actual log order — never re-sorted, so a
  // same-day partial logged before the final full session stays before
  // it. A replayed append is a duplicate and the progress count does
  // not double.
  const fixtureAccountId = config.persistence.fixtureAccountId;
  const fixtureAccountAppend = append({ accountId: fixtureAccountId,
    eventId: "j-fixture-account", type: "account_created",
    atIso: at(config.startDateIso) }, null, "fixture-templates");
  const sessionReceipts = [...flagshipLogs, ...starterLogs, partialLog, finalLog];
  sessionReceipts.forEach((r) => appendProgress(
    fixtureAccountId, `j-persist-${r.eventId}`, r.dateIso,
    `fixture-${r.programId}-session`, `${r.sessionId}:${r.status}`,
    fixtureAppendReceipts, "fixture-templates"));
  const fixtureReplay = appendProgress(
    fixtureAccountId, `j-persist-${sessionReceipts[0].eventId}`,
    sessionReceipts[0].dateIso,
    `fixture-${sessionReceipts[0].programId}-session`,
    `${sessionReceipts[0].sessionId}:${sessionReceipts[0].status}`,
    null, "fixture-templates");
  const fixtureState = store.getState(fixtureAccountId);
  const fixtureAccount = accountViewModel(fixtureState, { pendingCount: 0 });

  // Last-time view from the first fixture log event, labelled proposed.
  const firstLogEvent = fullLogEvent(firstSession, "j-fixture-last-time-source");
  const lastTime = lastTimeView([{
    slotId: firstSession.slots[0].slotId, dateIso: firstSession.dateIso,
    sets: firstLogEvent.sets
      .filter((s) => s.slotId === firstSession.slots[0].slotId)
      .map((s) => ({ weight: s.weight, unit: null, reps: s.reps })),
  }], firstSession.slots[0].slotId, lastStarter.dateIso);

  // Snapshot/restore round-trip (JSON) for both accounts into a fresh
  // store; cross-profile restore is rejected, profile isolation held.
  const restored = createStore({ profileId: config.profileId });
  const restoreReceipts = [accountId, fixtureAccountId].map((id) =>
    restored.restore(JSON.parse(JSON.stringify(store.snapshot(id)))));
  const restoredState = restored.getState(accountId);
  const restoredFixtureState = restored.getState(fixtureAccountId);
  let crossProfile = null;
  try {
    createStore({ profileId: config.persistence.otherProfileId })
      .restore(JSON.parse(JSON.stringify(store.snapshot(accountId))));
    crossProfile = { status: "restored", code: null };
  } catch (e) {
    crossProfile = { status: "rejected", code: e.code ?? null };
  }

  return Object.freeze({
    persistence: Object.freeze({
      synthetic: true, inMemoryOnly: true, database: null,
      accountId, appends: Object.freeze(appends),
      skipped: Object.freeze(skipped), creditReplay,
      offline: Object.freeze({
        flush: offlineFlush, conflict: offlineConflict, pendingCount,
        deadLetters: queue.deadLetters(),
      }),
      state, account,
      restore: Object.freeze({
        receipts: Object.freeze(restoreReceipts),
        stateMatches: JSON.stringify(restoredState) === JSON.stringify(state),
        fixtureStateMatches:
          JSON.stringify(restoredFixtureState) === JSON.stringify(fixtureState),
        restoredAccount: accountViewModel(restoredState, { pendingCount }),
        crossProfile,
      }),
    }),
    fixture: Object.freeze({
      syntheticFixture: true, synthetic: true,
      completeness: Object.freeze({
        flagship: templateCompleteness(fixture, "flagship"),
        starter: templateCompleteness(fixture, "starter"),
      }),
      flagshipWeek, fit30, fit60,
      flagshipLogs: Object.freeze(flagshipLogs), flagshipReplay,
      flagshipEvaluation,
      starterLogs: Object.freeze(starterLogs), partialLog,
      starterAtPartial, finalLog, starterEvaluation,
      fixtureAccountId, fixtureAccountAppend,
      fixtureAppends: Object.freeze(fixtureAppendReceipts),
      fixtureReplay, fixtureState, fixtureAccount, lastTime,
    }),
  });
}
