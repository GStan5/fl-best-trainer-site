// S-E5 (G1 plan Stage 3) — plan-update emails: update events →
// emails via the mailer, the audience derived from ownership
// records (a guide download counts as owning the guide plan, so
// guide updates email every downloader; owners get their plans'
// updates; lapsed members get updates plus the separate winback
// flag). Every send carries the account link to the updated
// plan. THE SAFETY HOLD (Bell B-9, applied here): an
// incomplete-by-safety owner receives the update NOTICE but no
// training content until clearance is recorded. Subject lines
// are promise-checked under E-06's rule: the subject may only
// promise what the email and its destination actually deliver —
// a held member's notice subject never mentions training.

export interface OwnershipRecord {
  person_id: string;
  email: string;
  owned_plan_ids: string[]; // includes "guide" for downloaders
  membership_state: "active" | "lapsed" | "none";
  onboarding_state: string; // "complete" | "incomplete-by-safety" | …
}

export interface PlanUpdateEvent {
  plan_id: string;
  plan_name: string;
  summary: string; // what changed, in plain words
  training_content: string | null; // the updated training content, when the update carries any
}

export interface OutboundEmail {
  to: string;
  subject: string;
  body: string;
  cta_link: string;
  kind: "plan_update" | "plan_update_notice_held";
  winback: boolean;
}

const ACCOUNT_LINK = "https://flbesttrainer.com/member-account";

/** Promise check (E-06's rule, applied to E-05's subjects): a
 *  subject that names training content may only ride an email
 *  that actually carries it. Returns the violation or null. */
export function subjectPromiseViolation(subject: string, carriesTrainingContent: boolean): string | null {
  if (!carriesTrainingContent && /workout|exercise|training plan|new moves/i.test(subject)) {
    return `subject promises training content the email does not carry: "${subject}"`;
  }
  return null;
}

export function planUpdateEmails(event: PlanUpdateEvent, owners: OwnershipRecord[]): OutboundEmail[] {
  const emails: OutboundEmail[] = [];
  for (const owner of owners) {
    if (!owner.owned_plan_ids.includes(event.plan_id)) continue; // a non-owner receives nothing
    const held = owner.onboarding_state === "incomplete-by-safety";
    if (held) {
      const subject = `Your ${event.plan_name} was updated`;
      const violation = subjectPromiseViolation(subject, false);
      if (violation) throw new Error(violation);
      emails.push({
        to: owner.email,
        subject,
        body: `Your ${event.plan_name} was updated: ${event.summary} The updated plan will be in your account as soon as your clearance is recorded — nothing is lost, and your purchase is exactly as you left it.`,
        cta_link: ACCOUNT_LINK,
        kind: "plan_update_notice_held",
        winback: owner.membership_state === "lapsed",
      });
    } else {
      const subject = event.training_content
        ? `Your ${event.plan_name} was updated — here's what's new`
        : `Your ${event.plan_name} was updated`;
      const violation = subjectPromiseViolation(subject, !!event.training_content);
      if (violation) throw new Error(violation);
      emails.push({
        to: owner.email,
        subject,
        body: `Your ${event.plan_name} was updated: ${event.summary}${event.training_content ? `\n\n${event.training_content}` : ""}\n\nSee the updated plan in your account.`,
        cta_link: ACCOUNT_LINK,
        kind: "plan_update",
        winback: owner.membership_state === "lapsed",
      });
    }
  }
  return emails;
}
