// In-memory journey wiring onboarding -> adaptation -> free preview.
// Preview only: no persistence, network, payment, or real member data.
import { requireValidOnboardingConfig } from "./config.mjs";
import { createOnboarding } from "./onboarding.mjs";
import { adaptSession, fitDuration, lastTimeView } from "./adaptation.mjs";
import { tasteView, lockedPreview, freeNextStep } from "./free-preview.mjs";

export function createOnboardingSimulation({ config, template }) {
  requireValidOnboardingConfig(config);
  const onboarding = createOnboarding(config);
  return {
    onboarding,
    // Free member journey: onboard, then taste + locked preview. The
    // fitted program is never handed over on this path.
    freeJourney({ equipment, level, days, durationMin, cycle, entitlement }) {
      onboarding.answerScreening();
      onboarding.chooseEquipment(equipment);
      onboarding.chooseLevel(level);
      onboarding.chooseSchedule(days);
      onboarding.chooseDuration(durationMin);
      const inputs = onboarding.fittedInputs();
      return {
        inputs,
        taste: tasteView(config, cycle),
        preview: lockedPreview(config, template, inputs),
        nextStep: freeNextStep(entitlement),
      };
    },
    // Paid/owner journey: the same fitted inputs drive the real adapted,
    // duration-fitted session with last-time rows.
    paidSession({ inputs, feedbackChoice = null, history = [], todayIso }) {
      const adapted = adaptSession(config, template, inputs, feedbackChoice);
      const fitted = fitDuration(config, adapted, inputs.durationMin);
      return {
        adapted,
        fitted,
        lastTime: fitted.slots.map((slot) =>
          lastTimeView(history, slot.slotId, todayIso),
        ),
      };
    },
  };
}
