import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { CatalogClient } from "./catalog-client";
import { getSim3dRoom } from "@/components/sim3d/room-config";
import { ensureDrivingRoom } from "@/lib/simulations/driving-room-repair";

export default async function SimulationsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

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
      _count: { select: { stages: true } },
    },
    orderBy: [{ category: "asc" }, { refNumber: "asc" }],
  });

  const trainee = await db.trainee.findFirst({
    where: { email: user.email },
    select: { id: true },
  });

  const attempts = await db.simulationAttempt.findMany({
    where: {
      isPreview: false,
      scenarioId: { in: scenarios.map((scenario) => scenario.id) },
      ...(trainee ? { traineeId: trainee.id } : { createdBy: user.id }),
    },
    select: {
      id: true,
      scenarioId: true,
      status: true,
      scorePercent: true,
      passed: true,
      submittedAt: true,
    },
    orderBy: { createdAt: "desc" },
  });

  const cards = scenarios.map((scenario) => {
    const room = getSim3dRoom(scenario.code);
    const implemented = Boolean(room?.implemented);
    const history = attempts.filter((attempt) => attempt.scenarioId === scenario.id);
    const open = history.find((attempt) => attempt.status === "IN_PROGRESS");
    const finished = history.filter(
      (attempt) => attempt.status === "SUBMITTED" || attempt.status === "GRADED",
    );
    return {
      id: scenario.id,
      refNumber: scenario.refNumber,
      code: scenario.code,
      title: scenario.title,
      titleAr: scenario.titleAr,
      description: scenario.description,
      descriptionAr: scenario.descriptionAr,
      category: scenario.category,
      fireClass: scenario.fireClass,
      difficulty: scenario.difficulty,
      durationMinutes: implemented && room ? Math.round(room.scenarioSeconds / 60) : scenario.durationMinutes,
      passScore: implemented ? 70 : scenario.passScore,
      maxAttempts: implemented ? 1 : scenario.maxAttempts,
      criticalFailEnabled: scenario.criticalFailEnabled,
      coverImageUrl: scenario.coverImageUrl,
      scene: scenario.scene,
      stageCount: scenario._count.stages,
      attemptsUsed: finished.length,
      attemptsLeft: Math.max(0, (implemented ? 1 : scenario.maxAttempts) - finished.length),
      bestScore: finished.reduce<number | null>(
        (best, attempt) =>
          attempt.scorePercent == null ? best : Math.max(best ?? 0, attempt.scorePercent),
        null,
      ),
      openAttemptId: open?.id ?? null,
    };
  });

  return (
    <CatalogClient
      role={user.role}
      fullName={user.fullName}
      scenarios={cards}
    />
  );
}
