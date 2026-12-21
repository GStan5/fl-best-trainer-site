// S-C14 (G1 plan Stage 3) — the tenure ladder + Written Fix
// credit lifecycle, built to the decided record (detail of
// record + tenure-bonus-program-design): rewards every 6 weeks
// of worked membership — 6: the label + a bonus block; 12: free
// weeks + a Written Fix; 24/36: free weeks; 48: free weeks +
// the lifetime bonus. Written Fix credits expire at 6 months;
// free-week redemptions are capped at 2 per week.
//
// The OPEN slots ship as config, present and EMPTY, recorded
// OWED — never silently dropped (plan Round-2 Stan N2): CA6
// (the 48-week lifetime bonus's content) and the 18/30/42-week
// openings the record leaves open. An empty slot awards nothing
// and says so in the config, in the open.

import type { Person } from "./types";

export interface LadderRung {
  weeks: number;
  label?: string;
  bonus_block?: boolean;
  free_weeks?: number;
  written_fix?: number;
  /** An open slot: present in the ladder, content OWED, awards
   *  nothing until a decision fills it. */
  open_slot?: string;
}

export const LADDER_CONFIG: LadderRung[] = [
  { weeks: 6, label: "Six-Week Strong", bonus_block: true },
  { weeks: 12, free_weeks: 1, written_fix: 1 },
  { weeks: 18, open_slot: "OWED: the 18-week opening is undecided — slot ships empty (plan S-C14)" },
  { weeks: 24, free_weeks: 1 },
  { weeks: 30, open_slot: "OWED: the 30-week opening is undecided — slot ships empty (plan S-C14)" },
  { weeks: 36, free_weeks: 1 },
  { weeks: 42, open_slot: "OWED: the 42-week opening is undecided — slot ships empty (plan S-C14)" },
  { weeks: 48, free_weeks: 2, open_slot: "OWED: CA6 — the lifetime bonus at 48 weeks is undefined; the free weeks land, the bonus slot ships empty (plan S-C14)" },
];

export const WRITTEN_FIX_EXPIRY_MS = 182.5 * 24 * 3600_000; // 6 months
export const FREE_REDEMPTION_WEEKLY_CAP = 2;

export interface WrittenFix {
  fix_id: string;
  issued_at: string;
  expires_at: string;
  redeemed_at: string | null;
}

export interface LadderState {
  awarded_rungs: number[];
  labels: string[];
  bonus_blocks: number;
  written_fixes: WrittenFix[];
  free_redemptions: { week_start: string; at: string }[];
}

const states = new Map<string, LadderState>();

export function ladderStateFor(personId: string): LadderState {
  let s = states.get(personId);
  if (!s) {
    s = { awarded_rungs: [], labels: [], bonus_blocks: 0, written_fixes: [], free_redemptions: [] };
    states.set(personId, s);
  }
  return s;
}

export interface AwardedReward { weeks: number; kind: string; detail: string }

/** Award every rung the member's worked weeks have crossed and
 *  not yet received — exactly the decided rewards, exactly once.
 *  Free weeks bank onto the membership tenure record when one
 *  exists (C-01's banking); open slots award nothing. */
export function awardLadder(person: Person, workedWeeks: number, now: number): AwardedReward[] {
  const state = ladderStateFor(person.person_id);
  const awarded: AwardedReward[] = [];
  for (const rung of LADDER_CONFIG) {
    if (workedWeeks < rung.weeks || state.awarded_rungs.includes(rung.weeks)) continue;
    state.awarded_rungs.push(rung.weeks);
    if (rung.label) {
      state.labels.push(rung.label);
      awarded.push({ weeks: rung.weeks, kind: "label", detail: rung.label });
    }
    if (rung.bonus_block) {
      state.bonus_blocks += 1;
      awarded.push({ weeks: rung.weeks, kind: "bonus_block", detail: "one bonus block" });
    }
    if (rung.free_weeks) {
      const tenure = (person.membership?.tenure ?? null) as unknown as { free_weeks_banked?: number } | null;
      if (tenure && typeof tenure.free_weeks_banked === "number") {
        tenure.free_weeks_banked += rung.free_weeks;
      }
      awarded.push({ weeks: rung.weeks, kind: "free_weeks", detail: `${rung.free_weeks} free week(s) banked` });
    }
    if (rung.written_fix) {
      for (let i = 0; i < rung.written_fix; i++) {
        state.written_fixes.push({
          fix_id: `fix-${person.person_id}-${rung.weeks}-${i}`,
          issued_at: new Date(now).toISOString(),
          expires_at: new Date(now + WRITTEN_FIX_EXPIRY_MS).toISOString(),
          redeemed_at: null,
        });
      }
      awarded.push({ weeks: rung.weeks, kind: "written_fix", detail: `${rung.written_fix} Written Fix credit(s), expiring in 6 months` });
    }
    // open_slot rungs award nothing by design — the slot is the record.
  }
  return awarded;
}

/** Redeem one Written Fix: refused in the open when expired or
 *  already redeemed; the 6-month expiry is the decided rule. */
export function redeemWrittenFix(
  personId: string, fixId: string, now: number,
): { redeemed: boolean; reason: string } {
  const state = ladderStateFor(personId);
  const fix = state.written_fixes.find((f) => f.fix_id === fixId);
  if (!fix) return { redeemed: false, reason: "no such Written Fix credit on this account" };
  if (fix.redeemed_at) return { redeemed: false, reason: "this Written Fix was already redeemed" };
  if (now > Date.parse(fix.expires_at)) return { redeemed: false, reason: "this Written Fix expired (credits expire 6 months after they are issued)" };
  fix.redeemed_at = new Date(now).toISOString();
  return { redeemed: true, reason: "Written Fix redeemed" };
}

/** Redeem a banked free week against a week: the third free
 *  redemption inside one week is refused (the decided cap). */
export function redeemFreeWeek(
  personId: string, weekStartISO: string, now: number,
): { redeemed: boolean; reason: string } {
  const state = ladderStateFor(personId);
  const used = state.free_redemptions.filter((r) => r.week_start === weekStartISO).length;
  if (used >= FREE_REDEMPTION_WEEKLY_CAP) {
    return { redeemed: false, reason: `the free-redemption cap is ${FREE_REDEMPTION_WEEKLY_CAP} per week — this week is full` };
  }
  state.free_redemptions.push({ week_start: weekStartISO, at: new Date(now).toISOString() });
  return { redeemed: true, reason: "free week redeemed" };
}
