// S-A5 (G1 plan Stage 3) — the member-facing retest surface's
// engine room, on the member account (rides S-C4): baseline →
// train → retest → verdict, with the verdict from the skeleton's
// retest flow only (never re-derived here), every variable
// rendered WITH its authored conditions (the standing
// test-conditions rule), and the due date computed by Decision 2's
// ruling: Day 42 for the first block, then the 12-week cadence.
// The guarantee state (S-B6) reads the same stored result — the
// retest is the hinge the claim hangs on. The out-of-account reach
// step (the lifecycle email at the due trigger) is S-E6's wiring,
// keyed to the due date this module computes.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { TEMPLATES } from "../workout-skeleton/data";
import {
  buildRetestResult, type RetestFlowResult,
} from "../workout-skeleton/retest-flow";

export interface TestResultRecord {
  baseline: { values: number[]; recorded_at: string } | null;
  retests: { values: number[]; recorded_at: string; result: RetestFlowResult }[];
  started_at: string; // the block's Day 1 (ISO date)
}

export interface RetestStore {
  read(email: string): TestResultRecord | null;
  write(email: string, record: TestResultRecord): void;
}

export class InMemoryRetestStore implements RetestStore {
  private byEmail = new Map<string, TestResultRecord>();
  read(email: string): TestResultRecord | null {
    return this.byEmail.get(email.toLowerCase()) ?? null;
  }
  write(email: string, record: TestResultRecord): void {
    this.byEmail.set(email.toLowerCase(), record);
  }
}

export class FileRetestStore implements RetestStore {
  constructor(private readonly path: string) {}
  private loadAll(): Record<string, TestResultRecord> {
    if (!existsSync(this.path)) return {};
    return JSON.parse(readFileSync(this.path, "utf8")) as Record<string, TestResultRecord>;
  }
  read(email: string): TestResultRecord | null {
    return this.loadAll()[email.toLowerCase()] ?? null;
  }
  write(email: string, record: TestResultRecord): void {
    const all = this.loadAll();
    all[email.toLowerCase()] = record;
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path, JSON.stringify(all, null, 2));
  }
}

const DAY_MS = 24 * 3600_000;

/** Decision 2's cadence: the first retest falls on Day 42; each
 *  later retest 12 weeks (84 days) after the previous due date. */
export function retestDueDate(record: TestResultRecord, nowISO: string): string {
  const start = new Date(`${record.started_at}T00:00:00Z`).getTime();
  const completed = record.retests.length;
  const due = start + 42 * DAY_MS + completed * 84 * DAY_MS;
  void nowISO;
  return new Date(due).toISOString().slice(0, 10);
}

export function retestDue(record: TestResultRecord, todayISO: string): boolean {
  return todayISO >= retestDueDate(record, todayISO);
}

export function recordBaseline(
  store: RetestStore, email: string, values: number[], startedAt: string, atISO: string,
): TestResultRecord {
  const definition = TEMPLATES["flagship-v1"].test_definition!;
  // Validation rides the flow's normaliser: wrong shape throws.
  buildRetestResult(definition, values, values);
  const record: TestResultRecord = {
    baseline: { values, recorded_at: atISO },
    retests: store.read(email)?.retests ?? [],
    started_at: startedAt,
  };
  store.write(email, record);
  return record;
}

export function recordRetest(
  store: RetestStore, email: string, values: number[], atISO: string,
): { record: TestResultRecord; result: RetestFlowResult } {
  const record = store.read(email);
  if (!record?.baseline) throw new Error("retest: no baseline on this record — the baseline comes first");
  const definition = TEMPLATES["flagship-v1"].test_definition!;
  const result = buildRetestResult(definition, record.baseline.values, values);
  record.retests.push({ values, recorded_at: atISO, result });
  store.write(email, record);
  return { record, result };
}

export interface RetestView {
  variables: { name: string; unit: string; conditions: string; attempts: string }[];
  baseline: number[] | null;
  due_date: string | null;
  due: boolean;
  last_result: RetestFlowResult | null;
  retest_timing: string;
}

export function retestView(store: RetestStore, email: string, todayISO: string): RetestView {
  const definition = TEMPLATES["flagship-v1"].test_definition!;
  const record = store.read(email);
  return {
    variables: definition.variables.map((v) => ({
      name: v.name, unit: v.unit, conditions: v.conditions, attempts: v.attempts,
    })),
    baseline: record?.baseline?.values ?? null,
    due_date: record ? retestDueDate(record, todayISO) : null,
    due: record ? retestDue(record, todayISO) : false,
    last_result: record?.retests.at(-1)?.result ?? null,
    retest_timing: definition.retest_timing,
  };
}
