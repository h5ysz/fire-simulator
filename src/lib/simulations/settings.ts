// GCC LAB Fire Simulator — administrator defaults (DB-backed)
// =====================================================================
// A single JSON row in SystemSetting holds the defaults. Pure
// defaults/validation live in settings-defaults.ts.

import { db } from "@/lib/db";
import { safeJsonObject } from "./scenario";
import {
  DEFAULT_SIMULATOR_SETTINGS,
  normalizeSimulatorDefaults,
  type SimulatorDefaults,
} from "./settings-defaults";

export {
  DEFAULT_SIMULATOR_SETTINGS,
  normalizeSimulatorDefaults,
  type SimulatorDefaults,
} from "./settings-defaults";

const SETTINGS_KEY = "simulator.defaults";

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
