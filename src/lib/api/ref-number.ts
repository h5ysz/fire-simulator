import { db } from "@/lib/db";

const PREFIXES: Record<string, string> = {
  SCENARIO: "SIM",
  SIMULATION_ATTEMPT: "SIMA",
  ASSIGNMENT: "ASG",
  COMPANY: "CMP",
  TEST_LINK: "TST",
};

/** Atomic-ish counter: upsert then increment inside one transaction. */
export async function nextRefNumber(entityType: keyof typeof PREFIXES | string, year = 0): Promise<string> {
  const sequence = await db.$transaction(async (tx) => {
    const row = await tx.refNumberCounter.upsert({
      where: { entityType_year: { entityType, year } },
      create: { entityType, year, sequence: 1 },
      update: { sequence: { increment: 1 } },
    });
    return row.sequence;
  });
  const prefix = PREFIXES[entityType] ?? entityType.slice(0, 3).toUpperCase();
  return `${prefix}-${String(sequence).padStart(6, "0")}`;
}

export function refPrefix(entityType: string): string {
  return PREFIXES[entityType] ?? entityType.slice(0, 3).toUpperCase();
}

/**
 * Brings a counter up to at least `sequence` — used by the seed so freshly
 * seeded rows never collide with numbers the app generates afterwards.
 */
export async function reconcileCounter(entityType: string, sequence: number, year = 0) {
  const existing = await db.refNumberCounter.findUnique({
    where: { entityType_year: { entityType, year } },
  });
  if (!existing) {
    await db.refNumberCounter.create({ data: { entityType, year, sequence } });
    return;
  }
  if (existing.sequence < sequence) {
    await db.refNumberCounter.update({
      where: { entityType_year: { entityType, year } },
      data: { sequence },
    });
  }
}
