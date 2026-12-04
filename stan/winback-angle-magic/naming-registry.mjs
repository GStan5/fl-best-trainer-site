// Naming registry — pure logic.
//
// Formula components: magnet reason-why + avatar + goal + interval
// + container, using 3-5 parts in flexible order. Sub-items are
// named the same way. Test 2-3 candidate names per offer; the
// winner becomes the control, judged by buyers at a minimum
// sample — never by views, never on a single dot.
//
// No name and no price is invented here. The shipped registry is
// empty and launch names are gated (null); candidate parts arrive
// as opaque refs through the content seam, and a candidate with
// no assembled copy yet is a draft, not a name. An interval paired
// with a quantified claim is flagged for compliance review — the
// registry never blesses the claim itself.

import {
  WINBACK_ANGLE_CONFIG,
  assertValidWinbackAngleConfig,
  validateNameCandidate,
} from "./config.mjs";

export { validateNameCandidate };
import {
  copy,
  createEventRegistry,
  isUniqueStringList,
  requireEnum,
  requireId,
  requireObject,
} from "./validation.mjs";

export function createNamingRegistry(config = WINBACK_ANGLE_CONFIG) {
  assertValidWinbackAngleConfig(config);
  config = structuredClone(config); // caller mutation cannot bypass validation
  const n = config.naming;
  const events = createEventRegistry(config.profileId);
  const candidates = new Map();
  for (const c of n.candidates) {
    const { errors } = validateNameCandidate(c, config);
    if (errors.length > 0) {
      throw new TypeError(`invalid seeded candidate: ${errors.join("; ")}`);
    }
    candidates.set(c.candidateId, copy(c));
  }
  // offerRef -> { candidateIds, controlId }
  const tests = new Map();

  function candidateView(c) {
    const { warnings } = validateNameCandidate(c, config);
    return {
      ...copy(c),
      partCount: Object.keys(c.parts).length,
      // No assembled copy yet = draft, never presented as a name.
      status:
        c.assembledNameRef === null || c.assembledNameRef === undefined
          ? "draft_copy_owed"
          : "candidate",
      warnings,
      launchNamesStatus: n.launchNames === null ? "gated_null" : "supplied",
    };
  }

  function registerCandidate(input) {
    const replay = events.check(input);
    if (replay) return replay;
    requireObject(input.candidate, "candidate");
    const { errors } = validateNameCandidate(input.candidate, config);
    if (errors.length > 0) {
      throw new TypeError(`invalid candidate: ${errors.join("; ")}`);
    }
    const c = input.candidate;
    if (candidates.has(c.candidateId)) {
      throw new TypeError(`candidate ${c.candidateId} already registered`);
    }
    for (const existing of candidates.values()) {
      if (
        existing.offerRef === c.offerRef &&
        c.assembledNameRef &&
        existing.assembledNameRef === c.assembledNameRef
      ) {
        throw new TypeError(
          `assembled name already registered as ${existing.candidateId} for this offer`,
        );
      }
    }
    candidates.set(c.candidateId, copy(c));
    return events.record(input.eventId, {
      status: "candidate_registered",
      candidate: candidateView(c),
    });
  }

  // Open a name test for one offer: 2-3 registered candidates for
  // that offer (sub-items test under their own offerRef). One open
  // test per offer; a decided control is never silently replaced.
  function openTest(input) {
    const replay = events.check(input);
    if (replay) return replay;
    const offerRef = requireId(input.offerRef, "offerRef");
    if (!isUniqueStringList(input.candidateIds)) {
      throw new TypeError("candidateIds must be a list of unique strings");
    }
    if (
      input.candidateIds.length < n.minTestCandidates ||
      input.candidateIds.length > n.maxTestCandidates
    ) {
      throw new TypeError(
        `a name test needs ${n.minTestCandidates}-${n.maxTestCandidates} candidates`,
      );
    }
    for (const id of input.candidateIds) {
      const c = candidates.get(id);
      if (!c) throw new TypeError(`candidate ${id} is not registered`);
      if (c.offerRef !== offerRef) {
        throw new TypeError(`candidate ${id} belongs to a different offer`);
      }
    }
    for (const id of input.candidateIds) {
      if (!candidates.get(id).assembledNameRef) {
        throw new TypeError(
          `candidate ${id} has no assembled copy yet and cannot enter a test`,
        );
      }
    }
    const existing = tests.get(offerRef);
    if (existing && existing.controlId !== null) {
      throw new TypeError("a control is already decided for this offer");
    }
    if (existing) {
      throw new TypeError("a name test is already open for this offer");
    }
    tests.set(offerRef, { candidateIds: [...input.candidateIds], controlId: null });
    return events.record(input.eventId, {
      status: "test_opened",
      offerRef,
      candidateIds: [...input.candidateIds],
      controlId: null,
    });
  }

  // Judge the open test by buyers over a named denominator. Below
  // the minimum sample every candidate is a single dot and no
  // control is declared; a tie declares nothing either.
  function judgeTest(input) {
    const replay = events.check(input);
    if (replay) return replay;
    const offerRef = requireId(input.offerRef, "offerRef");
    const test = tests.get(offerRef);
    if (!test) throw new TypeError(`no name test open for ${offerRef}`);
    if (test.controlId !== null) {
      throw new TypeError("control already decided for this offer");
    }
    const denominatorKind = requireEnum(
      input.denominatorKind,
      n.denominatorKinds,
      "denominatorKind",
    );
    if (!Array.isArray(input.rows)) throw new TypeError("rows must be a list");
    const byId = new Map();
    for (const [i, row] of input.rows.entries()) {
      requireObject(row, `rows[${i}]`);
      const id = requireId(row.candidateId, `rows[${i}].candidateId`);
      if (!test.candidateIds.includes(id)) {
        throw new TypeError(`rows[${i}] is not a candidate in this test`);
      }
      if (byId.has(id)) throw new TypeError(`duplicate row for ${id}`);
      for (const field of ["denominator", "buyers"]) {
        if (!Number.isSafeInteger(row[field]) || row[field] < 0) {
          throw new TypeError(`rows[${i}].${field} must be a non-negative safe integer`);
        }
      }
      if (row.buyers > row.denominator) {
        throw new TypeError(`rows[${i}].buyers may not exceed its denominator`);
      }
      if (
        row.views !== undefined &&
        (!Number.isSafeInteger(row.views) || row.views < 0)
      ) {
        throw new TypeError(`rows[${i}].views must be a non-negative safe integer`);
      }
      byId.set(id, row);
    }
    for (const id of test.candidateIds) {
      if (!byId.has(id)) throw new TypeError(`missing row for candidate ${id}`);
    }
    const rows = test.candidateIds.map((id) => {
      const row = byId.get(id);
      const readable = row.denominator >= n.minSamplePerCandidate;
      return {
        candidateId: id,
        denominator: row.denominator,
        buyers: row.buyers,
        viewsIgnored:
          row.views === undefined ? null : row.views,
        rateStatus: readable ? "readable" : "single_dot",
        buyerRate: readable ? row.buyers / row.denominator : null,
      };
    });
    let controlId = null;
    if (rows.every((r) => r.rateStatus === "readable")) {
      const best = Math.max(...rows.map((r) => r.buyerRate));
      const leaders = rows.filter((r) => r.buyerRate === best);
      if (leaders.length === 1) controlId = leaders[0].candidateId;
    }
    if (controlId !== null) test.controlId = controlId;
    return events.record(input.eventId, {
      status: controlId === null ? "no_control_yet" : "control_decided",
      offerRef,
      judgedBy: "buyers",
      denominatorKind,
      minSamplePerCandidate: n.minSamplePerCandidate,
      // A test control is not a launch approval.
      launchNamesStatus: n.launchNames === null ? "gated_null" : "supplied",
      rows,
      controlId,
    });
  }

  function report() {
    return {
      candidates: [...candidates.values()].map(candidateView),
      tests: [...tests.entries()].map(([offerRef, t]) => ({
        offerRef,
        candidateIds: [...t.candidateIds],
        controlId: t.controlId,
      })),
      launchNamesStatus: n.launchNames === null ? "gated_null" : "supplied",
    };
  }

  return { registerCandidate, openTest, judgeTest, report };
}
