// Builds a complete, server-side-only snapshot of every simulator table.
// Nothing here is ever sent to a browser: the cron route writes it straight
// to the backup repository.

import { db } from "@/lib/db";

const TABLE_LOADERS = [
  ["User", () => db.user.findMany()],
  ["Company", () => db.company.findMany()],
  ["PasswordResetToken", () => db.passwordResetToken.findMany()],
  ["Trainee", () => db.trainee.findMany()],
  ["SimulationRoom", () => db.simulationRoom.findMany()],
  ["PublicTraineeSession", () => db.publicTraineeSession.findMany()],
  ["TrainerCourseSession", () => db.trainerCourseSession.findMany()],
  ["FireScenario", () => db.fireScenario.findMany()],
  ["ScenarioMedia", () => db.scenarioMedia.findMany()],
  ["ScenarioStage", () => db.scenarioStage.findMany()],
  ["ScenarioQuestion", () => db.scenarioQuestion.findMany()],
  ["ScenarioAnswer", () => db.scenarioAnswer.findMany()],
  ["SimulationTestLink", () => db.simulationTestLink.findMany()],
  ["SimulationAssignment", () => db.simulationAssignment.findMany()],
  ["SimulationAttempt", () => db.simulationAttempt.findMany()],
  ["SimulationResponse", () => db.simulationResponse.findMany()],
  ["SimulationResult", () => db.simulationResult.findMany()],
  ["AuditLog", () => db.auditLog.findMany()],
  ["RefNumberCounter", () => db.refNumberCounter.findMany()],
  ["SystemSetting", () => db.systemSetting.findMany()],
] as const;

export async function buildBackupSnapshot() {
  const tables: Record<string, unknown[]> = {};
  const rowCounts: Record<string, number> = {};

  for (const [name, load] of TABLE_LOADERS) {
    const rows = await load();
    tables[name] = rows;
    rowCounts[name] = rows.length;
  }

  const rawUrl = process.env.DATABASE_URL ?? "";
  const source = rawUrl.startsWith("libsql://") ? "turso" : "local-libsql";

  return {
    format: "gcc-lab-fire-simulator-backup-v1",
    generatedAt: new Date().toISOString(),
    source,
    rowCounts,
    tables,
  };
}
