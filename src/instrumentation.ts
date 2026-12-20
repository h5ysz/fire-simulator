/**
 * Runs once when the server process starts, before requests are served.
 * Applies the additive trainer-QR columns (see lib/db-migrate) and, on the
 * first deploy that needs it, creates the Defensive Driving room/scenario
 * and syncs built-in display texts via the same deployment-safe routine as
 * `npm run db:prod:ensure-stages` — accounts, attempts and results are
 * never touched. Failures are logged, not fatal to process startup; the
 * next cold start retries while the driving scenario is still missing.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { ensureAdditiveSchema } = await import("./lib/db-migrate");
    const { migrated, drivingScenarioMissing } = await ensureAdditiveSchema();
    const { ensureDrivingRoom } = await import("./lib/simulations/driving-room-repair");
    const roomRepaired = await ensureDrivingRoom();
    if (migrated || (drivingScenarioMissing && !roomRepaired)) {
      const { ensureBuiltInStagesOnly } = await import("../prisma/seed");
      await ensureBuiltInStagesOnly();
    }
  } catch (error) {
    console.error("[startup-migration] additive schema/ensure-stages failed:", error);
  }
}
