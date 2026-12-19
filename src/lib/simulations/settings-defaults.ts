// GCC LAB Fire Simulator — administrator defaults
// =====================================================================
// Pure defaults + validation (no DB import, unit-testable). The DB-backed
// load/save lives in settings.ts.

import {
  cloneSim3dQuestions,
  DEFAULT_SIMULATOR_WEIGHT_PERCENT,
  normalizeGradingMode,
  normalizeQuestionsPerAttempt,
  DEFAULT_QUESTIONS_PER_ATTEMPT,
  normalizeSimulatorWeightPercent,
  getSim3dQuestions,
  resolveSim3dQuestionBank,
  type Sim3dGradingMode,
  type Sim3dQuestion,
} from "./sim3d-questions";

export type { Sim3dGradingMode, Sim3dQuestion };


export interface SimulatorDefaults {
  durationMinutes: number;
  passScore: number;
  maxAttempts: number;
  retakeCooldownHours: number;
  criticalFailEnabled: boolean;
  /** Global grading switch for everyone: graded test, or training
   *  only (no final grade/pass-fail, retry open). Default graded. */
  gradingMode: Sim3dGradingMode;
  /** Simulator share of the final score in graded mode (0-100,
   *  default 70); knowledge questions take the remainder. */
  simulatorWeightPercent: number;
  /** Optional knowledge questions after the 3D simulator. */
  questionsEnabled: boolean;
  /** Random questions drawn per attempt (default 20; 0 = all). */
  questionsPerAttempt: number;
  /** Admin-edited post-simulator question bank (unlimited count,
   *  bilingual, per-question points and optional image). */
  sim3dQuestions: Sim3dQuestion[];
  /** Set once the approved SAF02 fire-book questions have been merged
   *  into the stored kitchen bank, so later admin deletions stick. */
  fireBookQuestionsImported?: boolean;
}

export const DEFAULT_SIMULATOR_SETTINGS: SimulatorDefaults = {
  durationMinutes: 15,
  passScore: 80,
  maxAttempts: 2,
  retakeCooldownHours: 1,
  criticalFailEnabled: true,
  gradingMode: "graded",
  simulatorWeightPercent: DEFAULT_SIMULATOR_WEIGHT_PERCENT,
  questionsEnabled: false,
  questionsPerAttempt: DEFAULT_QUESTIONS_PER_ATTEMPT,
  sim3dQuestions: cloneSim3dQuestions(getSim3dQuestions("KITCHEN_OIL_FIRE")),
};

const SETTINGS_KEY = "simulator.defaults";

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

/** Normalises any stored or posted payload into a safe defaults object.
 *  Settings saved before gradingMode/simulatorWeightPercent existed
 *  load with the graded/70 defaults — no migration needed. */
export function normalizeSimulatorDefaults(input: unknown): SimulatorDefaults {
  const raw = (input ?? {}) as Partial<SimulatorDefaults>;
  return {
    durationMinutes: clampInt(raw.durationMinutes, 1, 240, DEFAULT_SIMULATOR_SETTINGS.durationMinutes),
    passScore: clampInt(raw.passScore, 1, 100, DEFAULT_SIMULATOR_SETTINGS.passScore),
    maxAttempts: clampInt(raw.maxAttempts, 1, 10, DEFAULT_SIMULATOR_SETTINGS.maxAttempts),
    retakeCooldownHours: clampInt(
      raw.retakeCooldownHours,
      0,
      720,
      DEFAULT_SIMULATOR_SETTINGS.retakeCooldownHours,
    ),
    criticalFailEnabled:
      typeof raw.criticalFailEnabled === "boolean"
        ? raw.criticalFailEnabled
        : DEFAULT_SIMULATOR_SETTINGS.criticalFailEnabled,
    gradingMode: normalizeGradingMode(raw.gradingMode),
    simulatorWeightPercent: normalizeSimulatorWeightPercent(raw.simulatorWeightPercent),
    questionsEnabled:
      typeof raw.questionsEnabled === "boolean"
        ? raw.questionsEnabled
        : DEFAULT_SIMULATOR_SETTINGS.questionsEnabled,
    // Stored junk falls back to the factory bank on load; the save
    // endpoint validates first and rejects malformed banks outright.
    questionsPerAttempt: normalizeQuestionsPerAttempt(raw.questionsPerAttempt),
    sim3dQuestions: resolveSim3dQuestionBank(raw.sim3dQuestions),
    fireBookQuestionsImported: raw.fireBookQuestionsImported === true,
  };
}
