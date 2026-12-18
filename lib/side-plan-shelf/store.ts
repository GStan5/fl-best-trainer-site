// Shelf persistence (§5.1/§5.2.2): the established preview pattern — an
// interface, a preview-local file implementation, and an in-memory
// implementation for tests. No database is touched; the production store
// rides the same parked schema gate as the purchase system.
//
// Every record carries the instance's business_id from the first write
// (criterion 29): the store is bound to one business and refuses a
// record that names another.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SHELF_CONFIG } from "./config";
import type { AwardRecord, PlanInstance, PlanUpdateEvent, SessionRecord, ShelfEvent } from "./types";

export interface ShelfData {
  instances: PlanInstance[];
  sessions: SessionRecord[];
  awards: AwardRecord[];
  events: ShelfEvent[];
  update_events: PlanUpdateEvent[];
  seq: number;
}

export interface ShelfStore {
  readonly business_id: string;
  load(): ShelfData;
  save(data: ShelfData): void;
  nextId(prefix: string): string;
}

const empty = (): ShelfData => ({ instances: [], sessions: [], awards: [], events: [], update_events: [], seq: 0 });

function guardBusiness(data: ShelfData, businessId: string): void {
  for (const inst of data.instances) {
    if (inst.business_id !== businessId) {
      throw new Error(`shelf store: instance ${inst.instance_id} names business ${inst.business_id}, not ${businessId}`);
    }
  }
  for (const ev of data.events) {
    if (ev.business_id !== businessId) {
      throw new Error(`shelf store: event ${ev.event_id} names business ${ev.business_id}, not ${businessId}`);
    }
  }
}

export class InMemoryShelfStore implements ShelfStore {
  readonly business_id: string;
  private data: ShelfData = empty();
  private seq = 0; // the counter lives OUTSIDE the saved snapshot — a
  // load/save cycle must never rewind it (ids are durable, §5.2.2)
  constructor(businessId: string = SHELF_CONFIG.business_id) {
    this.business_id = businessId;
  }
  load(): ShelfData {
    return structuredClone(this.data);
  }
  save(data: ShelfData): void {
    guardBusiness(data, this.business_id);
    this.data = structuredClone({ ...data, seq: this.seq });
  }
  nextId(prefix: string): string {
    this.seq += 1;
    return `${prefix}-${this.seq}`;
  }
}

/** Preview-local durable store: one directory per instance, one JSON
 *  snapshot rewritten atomically. Append-only semantics for events and
 *  sessions are the engine's discipline (it only ever appends); the
 *  snapshot is the transport, not the rule. */
export class FileShelfStore implements ShelfStore {
  readonly business_id: string;
  private readonly file: string;
  private seq = 0;
  constructor(dir: string, businessId: string = SHELF_CONFIG.business_id) {
    this.business_id = businessId;
    mkdirSync(dir, { recursive: true });
    this.file = join(dir, "shelf.json");
    if (existsSync(this.file)) {
      const data = JSON.parse(readFileSync(this.file, "utf8")) as ShelfData;
      guardBusiness(data, this.business_id);
      this.seq = data.seq;
    }
  }
  load(): ShelfData {
    if (!existsSync(this.file)) return empty();
    const data = JSON.parse(readFileSync(this.file, "utf8")) as ShelfData;
    guardBusiness(data, this.business_id);
    return data;
  }
  save(data: ShelfData): void {
    guardBusiness(data, this.business_id);
    this.seq = Math.max(this.seq, data.seq);
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify({ ...data, seq: this.seq }, null, 2));
    renameSync(tmp, this.file);
  }
  nextId(prefix: string): string {
    this.seq += 1;
    return `${prefix}-${this.seq}`;
  }
}
