// Synthetic fixture config: fills every content seam with labelled
// fixture ids so the engine/preview wiring can be proven. This is NOT
// program content — no exercise names, cues, demos, or prices — and it
// never ships as operating config. Fixture ids use the same opaque
// registry format as real seam ids (fixture:<kind>:<hex>), and the
// configKind label is tied to them by validation.
import { TEMPLATE_CONFIG } from "./config.mjs";
import { clonePlain } from "./templates.mjs";

export function fixtureConfig() {
  const config = structuredClone(TEMPLATE_CONFIG);
  config.configKind = "synthetic-fixture";
  const counters = { content: 0, cue: 0, demo: 0, reps: 0 };
  const fixtureId = (kind) => {
    counters[kind] += 1;
    return `fixture:${kind}:${counters[kind].toString(16).padStart(8, "0")}`;
  };
  for (const program of Object.values(config.programs)) {
    for (const template of Object.values(program.sessionTemplates)) {
      template.slots = template.slots.map((slot, i) => ({
        ...slot,
        contentId: fixtureId("content"),
        cueId: fixtureId("cue"),
        demoId: fixtureId("demo"),
        equipment: "none",
        substitutes: [{ contentId: fixtureId("content"), equipment: "none" }],
        priority: i < 2 ? "core" : "optional",
        sets: 2,
        reps: fixtureId("reps"),
        restSeconds: 60,
        minutes: i < 2 ? 12 : 10,
      }));
    }
  }
  return config;
}

// Full-session log event for a prescribed session (fixture values only).
// The session is strict-cloned once at entry (the dateIso default is
// taken from that snapshot, not read off the caller's object first),
// so session/slot getters are each read exactly once.
export function fullLogEvent(session, eventId, dateIso = undefined) {
  session = clonePlain(session, "session");
  return {
    eventId,
    type: "session_log",
    sessionId: session.sessionId,
    dateIso: dateIso ?? session.dateIso,
    sets: session.slots.flatMap((slot) =>
      Array.from({ length: slot.sets }, (_, i) => ({
        slotId: slot.slotId, setIndex: i + 1, reps: 8, weight: 10,
      }))),
  };
}
