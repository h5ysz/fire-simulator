import { db } from "@/lib/db";
import { handle, ok, requireUser } from "@/lib/api/http";
import { ensureDrivingRoom } from "@/lib/simulations/driving-room-repair";

/**
 * Trainee-facing catalogue: published, active scenarios only. The stage graph,
 * answers and pass flags are deliberately not part of this payload.
 */
export async function GET() {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;

    await ensureDrivingRoom();
    const scenarios = await db.fireScenario.findMany({
      where: { status: "PUBLISHED", isActive: true, deletedAt: null },
      select: {
        id: true,
        refNumber: true,
        code: true,
        title: true,
        titleAr: true,
        description: true,
        descriptionAr: true,
        category: true,
        fireClass: true,
        difficulty: true,
        durationMinutes: true,
        passScore: true,
        maxAttempts: true,
        criticalFailEnabled: true,
        coverImageUrl: true,
        scene: true,
        version: true,
        _count: { select: { stages: true } },
      },
      orderBy: [{ category: "asc" }, { refNumber: "asc" }],
    });

    const trainee = await db.trainee.findFirst({ where: { email: auth.user.email }, select: { id: true } });
    const attempts = await db.simulationAttempt.findMany({
      where: {
        isPreview: false,
        scenarioId: { in: scenarios.map((scenario) => scenario.id) },
        ...(trainee ? { traineeId: trainee.id } : { createdBy: auth.user.id }),
      },
      select: {
        id: true,
        scenarioId: true,
        status: true,
        scorePercent: true,
        passed: true,
        submittedAt: true,
        startedAt: true,
      },
      orderBy: { createdAt: "desc" },
    });

    const byScenario = new Map<string, typeof attempts>();
    for (const attempt of attempts) {
      const list = byScenario.get(attempt.scenarioId) ?? [];
      list.push(attempt);
      byScenario.set(attempt.scenarioId, list);
    }

    return ok(
      scenarios.map((scenario) => {
        const history = byScenario.get(scenario.id) ?? [];
        const open = history.find((attempt) => attempt.status === "IN_PROGRESS");
        const finished = history.filter((attempt) => attempt.status === "SUBMITTED" || attempt.status === "GRADED");
        return {
          ...scenario,
          stageCount: scenario._count.stages,
          _count: undefined,
          attemptsUsed: finished.length,
          attemptsLeft: Math.max(0, scenario.maxAttempts - finished.length),
          bestScore: finished.reduce<number | null>(
            (best, attempt) => (attempt.scorePercent == null ? best : Math.max(best ?? 0, attempt.scorePercent)),
            null,
          ),
          lastAttemptId: finished[0]?.id ?? null,
          openAttemptId: open?.id ?? null,
        };
      }),
    );
  });
}
