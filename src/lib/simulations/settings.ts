// GCC LAB Fire Simulator — administrator defaults
// =====================================================================
// A single JSON row in SystemSetting holds the defaults applied to newly
// authored scenarios and to the assignment form. Values are validated here so
// a bad row can never break scenario creation.

import { db } from "@/lib/db";
import { safeJsonObject } from "./scenario";

export interface SimulatorDefaults {
  durationMinutes: number;
  passScore: number;
  maxAttempts: number;
  retakeCooldownHours: number;
  criticalFailEnabled: boolean;
}

export const DEFAULT_SIMULATOR_SETTINGS: SimulatorDefaults = {
  durationMinutes: 15,
  passScore: 80,
  maxAttempts: 2,
  retakeCooldownHours: 1,
  criticalFailEnabled: true,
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
  };
}

export async function loadSimulatorDefaults(): Promise<SimulatorDefaults> {
  const row = await db.systemSetting.findUnique({ where: { key: SETTINGS_KEY } });
  if (!row) return { ...DEFAULT_SIMULATOR_SETTINGS };
  return normalizeSimulatorDefaults(safeJsonObject<Partial<SimulatorDefaults>>(row.value, {}));
}

export async function saveSimulatorDefaults(
  input: unknown,
  userId: string,
): Promise<SimulatorDefaults> {
  const value = normalizeSimulatorDefaults(input);
  await db.systemSetting.upsert({
    where: { key: SETTINGS_KEY },
    create: { key: SETTINGS_KEY, value: JSON.stringify(value), updatedBy: userId },
    update: { value: JSON.stringify(value), updatedBy: userId },
  });
  return value;
}
