// Grip vertical preview view-model: screens shaped only from vertical
// receipts. No hand-mirrored facts, no authored customer copy: content
// areas render as labelled seams, fixture areas as labelled synthetic.
// Guarantee / credit / Written Fix lines are formatted from the award
// receipts themselves, never asserted in prose here.

const stage = (run, id) => run.stages.find((s) => s.id === id).receipt;

const blank = (value) => (value === null || value === undefined ? "blank" : String(value));

function awardLines(evaluation, awardsStage) {
  const awards = evaluation.awards;
  return [
    ["Guarantee credit eligible", String(awards.guaranteeCredit.eligible)],
    ["Guarantee additional (fixture minor units)", blank(awards.guaranteeCredit.additionalAmountMinor)],
    ["Premium completion credit earned", String(awards.premiumCompletionCredit.earned)],
    ["Premium completion amount (fixture minor units)", blank(awards.premiumCompletionCredit.amountMinor)],
    ["Payout method", awards.premiumCompletionCredit.payoutMethod],
    ["Cash paid (minor units)", String(awards.premiumCompletionCredit.cashPaidMinor)],
    ["Written Fix earned", String(awards.writtenFix.earned)],
    ["Written Fix count", String(awards.writtenFix.count)],
    ["Written Fix issued on", blank(awards.writtenFix.issuedOn)],
    ["Written Fix queue kind", blank(awardsStage.queueSnapshot?.kind)],
    ["Credit balance (fixture minor units)", String(awardsStage.creditBalanceMinor)],
  ];
}

export function gripScreens({ real, improved, flat, progressEvaluation }) {
  const realShelf = stage(real, "shelf").grip;
  const realCheckout = stage(real, "checkout");
  const improvedEngine = stage(improved, "grip-engine");
  const baselineReceipt = improvedEngine.eventReceipts.find((r) => r.type === "baseline_attempt");
  const improvedAwards = stage(improved, "awards");
  const flatEngine = stage(flat, "grip-engine");
  const flatRetest = flatEngine.eventReceipts.find((r) => r.type === "retest_attempt");
  const flatClaim = flatEngine.eventReceipts.find((r) => r.type === "claim_request");
  const flatAwards = stage(flat, "awards");
  const proof = stage(improved, "proof");

  return [
    {
      id: "real-gated-detail",
      synthetic: false,
      title: "Grip plan detail — real catalog state",
      badge: "not sellable",
      lines: [
        ["Problem", realShelf.problem],
        ["Customer name", realShelf.customerName ?? "seam: name owed"],
        ["Price", "seam: resolver has no side-plan price (null)"],
        ["Maturity", realShelf.maturity],
        ["Applicability", realShelf.applicability],
        ["Checkout", `${realCheckout.sessionStatus}; owned: ${realCheckout.owned}`],
        ["Content", "seam: moves, cues, demos owed"],
        ["Legal", "seam: legal review owed"],
      ],
      listTitle: "Gate reasons",
      list: [...realShelf.gateReasons],
    },
    {
      id: "fixture-baseline",
      synthetic: true,
      title: "Baseline test — synthetic fixture",
      badge: "fixture wiring proof",
      lines: [
        ["Status", baselineReceipt.status],
        ["Date (Day 1)", baselineReceipt.date],
        ...Object.entries(baselineReceipt.values).map(([variable, seconds]) => [
          variable, `${seconds} seconds`,
        ]),
        ["Frequency locked", `${baselineReceipt.frequencyPerWeek} days/week`],
        ["Position", baselineReceipt.position],
        ["Test load", `${baselineReceipt.load.objectId} (synthetic)`],
        ["Window deadline (inclusive)", baselineReceipt.windowDeadline],
        ["Boundary line", real.config.boundaryWording],
        ["Moves and cues", "seam: content owed; fixture content id only"],
      ],
      listTitle: "Protocol seams",
      list: [...real.config.contentSeams],
    },
    {
      id: "fixture-progress",
      synthetic: true,
      title: "Counted weeks — synthetic fixture, mid on-ramp",
      badge: `${progressEvaluation.countedWeeks} of ${progressEvaluation.countedWeeksRequired} counted weeks`,
      lines: [
        ["Status", progressEvaluation.status],
        ["Counted weeks still needed",
          String(progressEvaluation.countedWeeksRequired - progressEvaluation.countedWeeks)],
        ["Missed blocks so far", String(progressEvaluation.missedBlocks)],
        ["Calendar blocks left in window (incl. current)",
          String(progressEvaluation.blocksRemaining)],
        ["Window deadline (inclusive)", progressEvaluation.windowDeadline],
        ["Finish date", progressEvaluation.finishDate ?? "not yet"],
      ],
      listTitle: "Blocks",
      list: progressEvaluation.blocks.map((b) =>
        `Block ${b.index} ${b.startDate} to ${b.endDate}: ${b.status} (${b.distinctCountedDays}/${b.requiredDays} different days)`),
    },
    {
      id: "fixture-retest-improved",
      synthetic: true,
      title: "Retest result: improved — synthetic fixture",
      badge: improved.evaluation.comparison.status,
      lines: [
        ["Finish date", improved.evaluation.finishDate],
        ...improved.evaluation.comparison.variables.map((v) => [
          v.variable,
          `${v.baselineSeconds}s to ${v.retestSeconds}s (${v.changeSeconds >= 0 ? "+" : ""}${v.changeSeconds}s)`,
        ]),
        ...awardLines(improved.evaluation, improvedAwards),
        ...proof.abilities.map((ability) => [
          `Proof level (${ability.abilityId})`,
          `${blank(ability.level)} ${ability.unit}, rate ${
            ability.ratePerWeek === null || ability.ratePerWeek === undefined
              ? "blank" : `${ability.ratePerWeek.toFixed(2)}/week`
          }, status ${ability.status}`,
        ]),
        ["Aggregate proof",
          `${proof.aggregate.status}; sample ${proof.aggregate.sample} of minimum ${proof.aggregate.minSample}; level ${blank(proof.aggregate.level)}`],
      ],
      listTitle: "Seams still open",
      list: [...improved.seams],
    },
    {
      id: "fixture-retest-flat-claim",
      synthetic: true,
      title: "Retest result: nothing improved — synthetic fixture",
      badge: flat.evaluation.comparison.status,
      lines: [
        ["Finish date", flat.evaluation.finishDate],
        ...flat.evaluation.comparison.variables.map((v) => [
          v.variable,
          `${v.baselineSeconds}s to ${v.retestSeconds}s (${v.changeSeconds >= 0 ? "+" : ""}${v.changeSeconds}s)`,
        ]),
        ["Encouragement copy", `seam: ${flatRetest.encouragementSeam.copyKey} (${flatRetest.encouragementSeam.copyStatus})`],
        ["Claim tap", flatRetest.encouragementSeam.claimTapPresent ? "present beside encouragement" : "absent"],
        ["Claim mechanics", `${flatClaim.claimMechanics}; decision: ${blank(flatClaim.decision)}`],
        ...awardLines(flat.evaluation, flatAwards),
      ],
      listTitle: "Seams still open",
      list: [...flat.seams],
    },
  ];
}
