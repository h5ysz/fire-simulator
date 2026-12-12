import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { ReviewClient } from "./review-client";

export default async function ScenarioReviewPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role === "TRAINEE") redirect("/simulations");
  if (user.role === "TRAINER") redirect("/scenario-library");

  const rows = await db.fireScenario.findMany({
    where: {
      deletedAt: null,
      status: { in: ["PENDING_REVIEW", "APPROVED", "DRAFT", "PUBLISHED"] },
    },
    include: {
      _count: { select: { stages: true } },
      stages: {
        orderBy: { order: "asc" },
        select: {
          key: true,
          title: true,
          titleAr: true,
          isDecision: true,
          questions: {
            where: { isActive: true },
            select: {
              type: true,
              answers: { where: { isCorrect: true }, select: { id: true } },
            },
          },
        },
      },
    },
    orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
    take: 200,
  });

  const creatorIds = [...new Set(rows.map((row) => row.createdBy).filter((id): id is string => Boolean(id)))];
  const creators = creatorIds.length
    ? await db.user.findMany({
        where: { id: { in: creatorIds } },
        select: { id: true, fullName: true, email: true },
      })
    : [];
  const creatorById = new Map(creators.map((creator) => [creator.id, creator]));

  const scenarios = rows.map((row) => {
    const decisionStages = row.stages.filter(
      (stage) => stage.isDecision && stage.questions.length > 0,
    );
    const questions = decisionStages.flatMap((stage) => stage.questions);
    const answers = questions.flatMap((question) => question.answers);
    return {
      id: row.id,
      refNumber: row.refNumber,
      code: row.code,
      title: row.title,
      titleAr: row.titleAr,
      description: row.description,
      descriptionAr: row.descriptionAr,
      category: row.category,
      difficulty: row.difficulty,
      status: row.status,
      version: row.version,
      durationMinutes: row.durationMinutes,
      passScore: row.passScore,
      stageCount: row._count.stages,
      decisionStages: decisionStages.length,
      questionCount: questions.length,
      answerCount: answers.length,
      criticalFailEnabled: row.criticalFailEnabled,
      reviewNotes: row.reviewNotes,
      reviewedAt: row.reviewedAt?.toISOString() ?? null,
      updatedAt: row.updatedAt.toISOString(),
      creatorName: row.createdBy ? creatorById.get(row.createdBy)?.fullName ?? null : null,
      coverImageUrl: row.coverImageUrl,
      scene: row.scene,
    };
  });

  return <ReviewClient role={user.role} scenarios={scenarios} />;
}
