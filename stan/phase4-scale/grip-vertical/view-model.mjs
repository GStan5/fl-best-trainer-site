// Grip vertical preview view-model: screens shaped only from vertical
// receipts. No hand-mirrored facts, no authored customer copy: content
// areas render as labelled seams, fixture areas as labelled synthetic.

const stage = (run, id) => run.stages.find((s) => s.id === id).receipt;

export function gripScreens({ real, improved, flat, progressEvaluation }) {
  const realShelf = stage(real, "shelf").grip;
  const realCheckout = stage(real, "checkout");
  const improvedEngine = stage(improved, "grip-engine");
  const baselineReceipt = improvedEngine.eventReceipts.find((r) => r.type === "baseline_attempt");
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
        ["Right hold", `${baselineReceipt.values.right_hold_seconds} seconds`],
        ["Left hold", `${baselineReceipt.values.left_hold_seconds} seconds`],
        ["Frequency locked", `${baselineReceipt.frequencyPerWeek} days/week`],
        ["Position", baselineReceipt.position],
        ["Test load", "fixture-object-1 (synthetic)"],
        ["Window deadline", baselineReceipt.windowDeadline],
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
        ["Missed blocks", String(progressEvaluation.missedBlocks)],
        ["Blocks remaining", String(progressEvaluation.blocksRemaining)],
        ["Window deadline", progressEvaluation.windowDeadline],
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
        ["Guarantee", "does not pay: any one variable improving is progress"],
        ["Premium completion credit", "fixture price paid back as credit; never cash"],
        ["Written Fix", "1 free on finish, queued"],
        ["Proof level (right)", `${proof.abilities[0].level} seconds, rate ${proof.abilities[0].ratePerWeek.toFixed(2)}/week`],
        ["Aggregate proof", `${proof.aggregate.status}; sample ${proof.aggregate.sample}`],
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
        ["Claim mechanics", `${flatClaim.claimMechanics}; decision: none made here`],
        ["Credit", "fixture price paid back as membership credit; never cash"],
        ["Credit balance (fixture minor units)", String(flatAwards.creditBalanceMinor)],
        ["Written Fix", "1 free on finish, queued"],
      ],
      listTitle: "Seams still open",
      list: [...flat.seams],
    },
  ];
}
