// Answer-record storage: the record is server-side, never browser state
// (spec §2.6 — resume works from any device). The durable implementation
// writes one JSON file per record under a root directory (the preview's
// seam; the production store is the launch persistence slice's swap,
// behind this same interface).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AnswerRecord } from "./types";

export interface OnboardingStore {
  get(recordId: string): AnswerRecord | null;
  getByEmail(email: string): AnswerRecord | null;
  put(record: AnswerRecord): void;
}

export class InMemoryOnboardingStore implements OnboardingStore {
  private records = new Map<string, AnswerRecord>();
  get(recordId: string): AnswerRecord | null {
    const r = this.records.get(recordId);
    return r ? structuredClone(r) : null;
  }
  getByEmail(email: string): AnswerRecord | null {
    for (const r of this.records.values()) if (r.email === email) return structuredClone(r);
    return null;
  }
  put(record: AnswerRecord): void {
    this.records.set(record.record_id, structuredClone(record));
  }
}

export class FileOnboardingStore implements OnboardingStore {
  constructor(private root: string) {
    mkdirSync(root, { recursive: true });
  }
  private path(recordId: string): string {
    return join(this.root, `${recordId.replace(/[^a-zA-Z0-9_-]/g, "_")}.json`);
  }
  get(recordId: string): AnswerRecord | null {
    const p = this.path(recordId);
    if (!existsSync(p)) return null;
    return JSON.parse(readFileSync(p, "utf8")) as AnswerRecord;
  }
  getByEmail(email: string): AnswerRecord | null {
    // Preview-scale scan; the production store indexes by email.
    const { readdirSync } = require("node:fs") as typeof import("node:fs");
    for (const f of readdirSync(this.root)) {
      if (!f.endsWith(".json")) continue;
      const r = JSON.parse(readFileSync(join(this.root, f), "utf8")) as AnswerRecord;
      if (r.email === email) return r;
    }
    return null;
  }
  put(record: AnswerRecord): void {
    writeFileSync(this.path(record.record_id), JSON.stringify(record, null, 2));
  }
}
