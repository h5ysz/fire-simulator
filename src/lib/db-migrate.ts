import path from "node:path";
import { createClient } from "@libsql/client";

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
];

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
    let drivingScenarioMissing = false;
    try {
      const found = await client.execute({
        sql: `SELECT "code" FROM "FireScenario" WHERE "code" = ? LIMIT 1`,
        args: ["DEFENSIVE_DRIVING"],
      });
      drivingScenarioMissing = found.rows.length === 0;
    } catch {
      drivingScenarioMissing = false;
    }
    return { migrated, drivingScenarioMissing };
  } finally {
    client.close();
  }
}
