// S-F3 (G1 plan Stage 2) — /start as the equipment setter: the
// visitor's equipment answer is written as data the skeleton reads,
// in the SAME option vocabulary onboarding's A5 accepts
// (lib/onboarding/config EQUIPMENT_OPTIONS), so the answer given on
// /start is the answer onboarding uses — never re-asked (the Gate-3
// one-record rule applied to the pre-account surface). The write is
// keyed by email; when the buyer onboards, A5's explicit input is
// this stored option.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { EQUIPMENT_OPTIONS } from "../onboarding/config";

export interface StartProfile {
  email: string;
  option_id: string;
  equipment: string[];
  written_at: string;
}

export interface StartProfileStore {
  write(profile: StartProfile): void;
  read(email: string): StartProfile | null;
}

export class InMemoryStartProfileStore implements StartProfileStore {
  private byEmail = new Map<string, StartProfile>();
  write(profile: StartProfile): void {
    this.byEmail.set(profile.email.toLowerCase(), profile);
  }
  read(email: string): StartProfile | null {
    return this.byEmail.get(email.toLowerCase()) ?? null;
  }
}

export class FileStartProfileStore implements StartProfileStore {
  constructor(private readonly path: string) {}
  private loadAll(): Record<string, StartProfile> {
    if (!existsSync(this.path)) return {};
    return JSON.parse(readFileSync(this.path, "utf8")) as Record<string, StartProfile>;
  }
  write(profile: StartProfile): void {
    const all = this.loadAll();
    all[profile.email.toLowerCase()] = profile;
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path, JSON.stringify(all, null, 2));
  }
  read(email: string): StartProfile | null {
    return this.loadAll()[email.toLowerCase()] ?? null;
  }
}

/** Write the /start equipment answer. An unknown option fails
 *  closed — the setter offers only the options A5 accepts. */
export function writeStartEquipmentProfile(
  store: StartProfileStore, email: string, optionId: string, at: string,
): StartProfile {
  const option = EQUIPMENT_OPTIONS.find((o) => o.id === optionId);
  if (!option) throw new Error(`start-profile: unknown equipment option ${optionId}`);
  const profile: StartProfile = {
    email, option_id: option.id, equipment: [...option.equipment], written_at: at,
  };
  store.write(profile);
  return profile;
}
