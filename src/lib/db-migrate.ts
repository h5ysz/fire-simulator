import path from "node:path";
import { createClient } from "@libsql/client";
import { fireBookBankFor } from "./simulations/fire-book-questions";

/**
 * Additive-only schema guard for the trainer-QR / Defensive Driving release.
 *
 * Production has no migration step in the Vercel build, and the new Prisma
 * client selects User.entryCode / PublicTraineeSession.trainerId+course on
 * ordinary queries (including login). Merging before those columns exist
 * would break sign-in, so the server adds the missing nullable columns and
 * indexes itself on startup, before serving requests. Existing rows,
 * accounts, attempts and results are never touched; every statement is
 * idempotent and safe to re-run on every cold start.
 */
function resolveDatabaseUrl(): string {
  const raw = process.env.DATABASE_URL ?? "file:./db/firesim.db";
  if (!raw.startsWith("file:")) return raw;
  const filePath = raw.slice("file:".length);
  if (path.isAbsolute(filePath)) return raw;
  const absolute = path.resolve(process.cwd(), "prisma", filePath.replace(/^\.\//, ""));
  return `file:${absolute}`;
}

const ADDITIVE_COLUMNS: Array<{ table: string; column: string; ddl: string }> = [
  { table: "User", column: "entryCode", ddl: `ALTER TABLE "User" ADD COLUMN "entryCode" TEXT` },
  {
    table: "PublicTraineeSession",
    column: "trainerId",
    ddl: `ALTER TABLE "PublicTraineeSession" ADD COLUMN "trainerId" TEXT`,
  },
  {
    table: "PublicTraineeSession",
    column: "course",
    ddl: `ALTER TABLE "PublicTraineeSession" ADD COLUMN "course" TEXT`,
  },
  { table: "PublicTraineeSession", column: "city", ddl: `ALTER TABLE "PublicTraineeSession" ADD COLUMN "city" TEXT` },
  { table: "PublicTraineeSession", column: "email", ddl: `ALTER TABLE "PublicTraineeSession" ADD COLUMN "email" TEXT` },
  { table: "SimulationAttempt", column: "city", ddl: `ALTER TABLE "SimulationAttempt" ADD COLUMN "city" TEXT` },
  { table: "SimulationAttempt", column: "email", ddl: `ALTER TABLE "SimulationAttempt" ADD COLUMN "email" TEXT` },
  { table: "SimulationTestLink", column: "city", ddl: `ALTER TABLE "SimulationTestLink" ADD COLUMN "city" TEXT` },
  { table: "SimulationTestLink", column: "email", ddl: `ALTER TABLE "SimulationTestLink" ADD COLUMN "email" TEXT` },
  { table: "PublicTraineeSession", column: "courseSessionId", ddl: `ALTER TABLE "PublicTraineeSession" ADD COLUMN "courseSessionId" TEXT` },
  { table: "SimulationAttempt", column: "courseSessionId", ddl: `ALTER TABLE "SimulationAttempt" ADD COLUMN "courseSessionId" TEXT` },
];

const COURSE_SESSION_DDL = [
  `CREATE TABLE IF NOT EXISTS "TrainerCourseSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "trainerId" TEXT NOT NULL,
    "course" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "sessionDate" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "openedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TrainerCourseSession_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "TrainerCourseSession_trainerId_status_idx" ON "TrainerCourseSession"("trainerId", "status")`,
  `CREATE INDEX IF NOT EXISTS "TrainerCourseSession_sessionDate_course_period_idx" ON "TrainerCourseSession"("sessionDate", "course", "period")`,
  `CREATE INDEX IF NOT EXISTS "PublicTraineeSession_courseSessionId_idx" ON "PublicTraineeSession"("courseSessionId")`,
  `CREATE INDEX IF NOT EXISTS "SimulationAttempt_courseSessionId_idx" ON "SimulationAttempt"("courseSessionId")`,
];

let courseSessionSchemaReady: Promise<void> | null = null;
/**
 * On-request additive guard for the trainer course-session release.
 * Startup instrumentation alone proved unreliable on serverless (PR #40),
 * so every route that touches sessions calls this first. Creates only the
 * new table / nullable tag columns / indexes; existing rows are untouched
 * and old results simply have a null tag (time-window fallback in reports).
 */
export function ensureCourseSessionSchema(): Promise<void> {
  if (!courseSessionSchemaReady) {
    courseSessionSchemaReady = (async () => {
      const client = createClient({ url: resolveDatabaseUrl(), authToken: process.env.TURSO_AUTH_TOKEN });
      try {
        await client.execute(COURSE_SESSION_DDL[0]);
        for (const { table, column, ddl } of ADDITIVE_COLUMNS.filter((c) => c.column === "courseSessionId")) {
          const info = await client.execute(`PRAGMA table_info("${table}")`);
          if (!info.rows.some((row) => String(row.name) === column)) await client.execute(ddl);
        }
        for (const ddl of COURSE_SESSION_DDL.slice(1)) await client.execute(ddl);
        // One OPEN session per trainer, enforced by the database so two
        // devices opening at once cannot both win. Best-effort: if old
        // duplicate OPEN rows exist the index cannot build yet and the
        // service-level guard still applies.
        try {
          await client.execute(
            `CREATE UNIQUE INDEX IF NOT EXISTS "TrainerCourseSession_one_open_per_trainer" ON "TrainerCourseSession"("trainerId") WHERE "status" = 'OPEN'`,
          );
        } catch { /* duplicates pre-date the index; service guard applies */ }
      } finally {
        client.close();
      }
    })().catch((error) => { courseSessionSchemaReady = null; throw error; });
  }
  return courseSessionSchemaReady;
}

export async function ensureAdditiveSchema(): Promise<{
  migrated: boolean;
  drivingScenarioMissing: boolean;
}> {
  const client = createClient({
    url: resolveDatabaseUrl(),
    authToken: process.env.TURSO_AUTH_TOKEN,
  });
  try {
    let migrated = false;
    await client.execute(COURSE_SESSION_DDL[0]);
    for (const { table, column, ddl } of ADDITIVE_COLUMNS) {
      const info = await client.execute(`PRAGMA table_info("${table}")`);
      const exists = info.rows.some((row) => String(row.name) === column);
      if (!exists) {
        await client.execute(ddl);
        migrated = true;
      }
    }
    await client.execute(
      `CREATE UNIQUE INDEX IF NOT EXISTS "User_entryCode_key" ON "User"("entryCode")`,
    );
    await client.execute(
      `CREATE INDEX IF NOT EXISTS "PublicTraineeSession_trainerId_idx" ON "PublicTraineeSession"("trainerId")`,
    );
    for (const ddl of COURSE_SESSION_DDL.slice(1)) await client.execute(ddl);
    // Approved SAF02 fire-book questions: merge the kitchen-mapped
    // subset into the stored admin-editable kitchen bank exactly once
    // (marker flag), adding only ids not already present. Other fire
    // rooms read their book questions from code banks. Accounts,
    // attempts and results are never touched; reruns are no-ops.
    // Image sync (Yaser correction): stored fire-book questions must
    // never keep full-page images that reveal the answer, so their
    // imageUrl is aligned to the clean crop (or null) from code,
    // preserving every other admin edit.
    try {
      const row = await client.execute({
        sql: `SELECT "value" FROM "SystemSetting" WHERE "key" = ? LIMIT 1`,
        args: ["simulator.defaults"],
      });
      if (row.rows.length > 0) {
        const parsed = JSON.parse(String(row.rows[0].value)) as Record<string, unknown>;
        if (Array.isArray(parsed.sim3dQuestions)) {
          const kitchenBank = fireBookBankFor("KITCHEN_OIL_FIRE");
          const codeById = new Map(kitchenBank.map((q) => [q.id, q]));
          let changed = false;
          // Audit content sync: stored fire-book questions take the
          // corrected wording/options/answer/points/group/image from
          // code; admin-added questions are untouched.
          const existing: Array<Record<string, unknown>> = (parsed.sim3dQuestions as Array<Record<string, unknown>>).map(
            (question) => {
              const code = codeById.get(String(question.id));
              if (!code) return question;
              const synced = { ...question, textAr: code.textAr, textEn: code.textEn, options: code.options, correctId: code.correctId, points: code.points, group: code.group, imageUrl: code.imageUrl ?? null };
              if (JSON.stringify(synced) !== JSON.stringify(question)) changed = true;
              return synced;
            },
          );
          if (parsed.fireBookQuestionsImported !== true || parsed.kitchenBank20Imported !== true) {
            const seen = new Set(existing.map((question) => String(question.id)));
            const additions = kitchenBank.filter((question) => !seen.has(question.id));
            parsed.sim3dQuestions = [...existing, ...additions];
            parsed.fireBookQuestionsImported = true;
            parsed.kitchenBank20Imported = true;
            changed = true;
          } else {
            parsed.sim3dQuestions = existing;
          }
          if (changed) {
            await client.execute({
              sql: `UPDATE "SystemSetting" SET "value" = ? WHERE "key" = ?`,
              args: [JSON.stringify(parsed), "simulator.defaults"],
            });
          }
        }
      }
    } catch {
      // Settings row/table may not exist yet on a fresh database; the
      // factory kitchen bank already includes the book questions.
    }
    let drivingScenarioMissing = false;
    try {
      const found = await client.execute({
        sql: `SELECT s."code" FROM "FireScenario" s
              LEFT JOIN "SimulationRoom" r ON r."id" = s."roomId"
              WHERE s."code" = ? AND s."status" = 'PUBLISHED'
                AND s."isActive" = 1 AND s."deletedAt" IS NULL
                AND r."code" = 'DEFENSIVE_DRIVING'
              LIMIT 1`,
        args: ["DEFENSIVE_DRIVING"],
      });
      // Missing, present-but-invisible (unpublished/inactive/deleted), or
      // present without its SimulationRoom row/link all need the
      // ensure-stages repair. The room row is what Admin > Simulation
      // Rooms lists and what trainees can enter once opened; repairing
      // only the scenario left the driving room absent there.
      drivingScenarioMissing = found.rows.length === 0;
    } catch {
      drivingScenarioMissing = false;
    }
    return { migrated, drivingScenarioMissing };
  } finally {
    client.close();
  }
}
