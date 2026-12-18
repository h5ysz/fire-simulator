// GCC LAB Fire Simulator — administrator defaults
// =====================================================================
// Pure defaults + validation (no DB import, unit-testable). The DB-backed
// load/save lives in settings.ts.

import {
  cloneSim3dQuestions,
  resolveSim3dQuestionBank,
  SIM3D_QUESTIONS,
  type Sim3dQuestion,
} from "./sim3d-questions";

export type { Sim3dQuestion };


export interface SimulatorDefaults {
  durationMinutes: number;
  passScore: number;
  maxAttempts: number;
  retakeCooldownHours: number;
  criticalFailEnabled: boolean;
  /** Optional knowledge questions after the 3D simulator (70/30 weighting). */
  questionsEnabled: boolean;
  /** Admin-edited post-simulator question bank (1-10, bilingual). */
  sim3dQuestions: Sim3dQuestion[];
}

export const DEFAULT_SIMULATOR_SETTINGS: SimulatorDefaults = {
  durationMinutes: 15,
  passScore: 80,
  maxAttempts: 2,
  retakeCooldownHours: 1,
  criticalFailEnabled: true,
  questionsEnabled: false,
  sim3dQuestions: cloneSim3dQuestions(SIM3D_QUESTIONS),
};

const SETTINGS_KEY = "simulator.defaults";

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

/** Normalises any stored or posted payload into a safe defaults object. */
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
    questionsEnabled:
      typeof raw.questionsEnabled === "boolean"
        ? raw.questionsEnabled
        : DEFAULT_SIMULATOR_SETTINGS.questionsEnabled,
    // Stored junk falls back to the factory bank on load; the save
    // endpoint validates first and rejects malformed banks outright.
    sim3dQuestions: resolveSim3dQuestionBank(raw.sim3dQuestions),
  };
}

