import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { LibraryClient } from "./library-client";

export default async function ScenarioLibraryPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role === "TRAINEE") redirect("/simulations");
  if (user.role === "REVIEWER") redirect("/scenario-review");

  const scenarios = await db.fireScenario.findMany({
    where: { deletedAt: null },
    include: { _count: { select: { stages: true, attempts: true } } },
    orderBy: { updatedAt: "desc" },
  });

  return (
    <LibraryClient
      role={user.role}
      scenarios={scenarios.map((scenario) => ({
        id: scenario.id,
        refNumber: scenario.refNumber,
        code: scenario.code,
        title: scenario.title,
        titleAr: scenario.titleAr,
        category: scenario.category,
        difficulty: scenario.difficulty,
        status: scenario.status,
        version: scenario.version,
        durationMinutes: scenario.durationMinutes,
        passScore: scenario.passScore,
        updatedAt: scenario.updatedAt.toISOString(),
        stageCount: scenario._count.stages,
        attemptCount: scenario._count.attempts,
        coverImageUrl: scenario.coverImageUrl,
        scene: scenario.scene,
      }))}
    />
  );
}
