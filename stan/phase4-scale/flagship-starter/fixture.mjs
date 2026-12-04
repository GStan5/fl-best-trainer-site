// Synthetic fixture config: fills every content seam with labelled
// fixture ids so the engine/preview wiring can be proven. This is NOT
// program content — no exercise names, cues, demos, or prices — and it
// never ships as operating config.
import { TEMPLATE_CONFIG } from "./config.mjs";

export function fixtureConfig() {
  const config = structuredClone(TEMPLATE_CONFIG);
  for (const program of Object.values(config.programs)) {
    for (const template of Object.values(program.sessionTemplates)) {
      template.slots = template.slots.map((slot, i) => ({
        ...slot,
        contentId: `fixture-content-${slot.slotId}`,
        cueId: `fixture-cue-${slot.slotId}`,
        demoId: `fixture-demo-${slot.slotId}`,
        equipment: "none",
        substitutes: [],
        priority: i < 2 ? "core" : "optional",
        sets: 2,
        reps: "fixture-reps",
        restSeconds: 60,
        minutes: i < 2 ? 12 : 10,
      }));
    }
  }
  return config;
}

// Full-session log event for a prescribed session (fixture values only).
export function fullLogEvent(session, eventId, dateIso = session.dateIso) {
  return {
    eventId,
    type: "session_log",
    sessionId: session.sessionId,
    dateIso,
    sets: session.slots.flatMap((slot) =>
      Array.from({ length: slot.sets }, (_, i) => ({
        slotId: slot.slotId, setIndex: i + 1, reps: 8, weight: 10,
      }))),
  };
}
