import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { ScenarioGraphInput, StageInput } from "./scenario";

type Tx = Prisma.TransactionClient;

export async function assertMediaOwnership(scenarioId: string, stages: StageInput[]) {
  const ids: string[] = [];
  for (const stage of stages) {
    if (stage.mediaId) ids.push(stage.mediaId);
    if (stage.audioMediaId) ids.push(stage.audioMediaId);
    for (const question of stage.questions ?? []) {
      for (const answer of question.answers ?? []) {
        if (answer.outcomeMediaId) ids.push(answer.outcomeMediaId);
      }
    }
  }
  const unique = [...new Set(ids)];
  if (unique.length === 0) return;
  const media = await db.scenarioMedia.findMany({ where: { id: { in: unique } }, select: { id: true, scenarioId: true } });
  const foreign = media.find((row) => row.scenarioId !== scenarioId);
  if (foreign) throw new Error("A stage or answer references media from another scenario");
  if (media.length !== unique.length) throw new Error("A stage or answer references media that does not exist");
}

/** Replaces the whole stage graph inside an existing transaction. */
export async function replaceStages(tx: Tx, scenarioId: string, stages: StageInput[]) {
  await tx.scenarioStage.deleteMany({ where: { scenarioId } });
  const ordered = [...stages].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  for (const [index, stage] of ordered.entries()) {
    const created = await tx.scenarioStage.create({
      data: {
        scenarioId,
        order: stage.order ?? index,
        key: (stage.key ?? `STAGE_${index + 1}`).trim(),
        title: stage.title ?? "",
        titleAr: stage.titleAr ?? "",
        narrative: stage.narrative ?? "",
        narrativeAr: stage.narrativeAr ?? "",
        mediaId: stage.mediaId ?? null,
        audioMediaId: stage.audioMediaId ?? null,
        isDecision: Boolean(stage.isDecision),
        timeLimitSec: stage.timeLimitSec ?? null,
        atmosphere: stage.atmosphere ?? null,
        nextStageKey: stage.nextStageKey ?? null,
      },
    });

    for (const [qIndex, question] of (stage.questions ?? []).entries()) {
      const createdQuestion = await tx.scenarioQuestion.create({
        data: {
          stageId: created.id,
          type: (question.type ?? "SINGLE_CHOICE") as never,
          text: question.text ?? "",
          textAr: question.textAr ?? "",
          points: question.points ?? 10,
          order: question.order ?? qIndex,
          explanation: question.explanation ?? null,
          explanationAr: question.explanationAr ?? null,
          isActive: question.isActive !== false,
        },
      });

      for (const [aIndex, answer] of (question.answers ?? []).entries()) {
        await tx.scenarioAnswer.create({
          data: {
            questionId: createdQuestion.id,
            text: answer.text ?? "",
            textAr: answer.textAr ?? "",
            order: answer.order ?? aIndex,
            isCorrect: Boolean(answer.isCorrect),
            scoreDelta: answer.scoreDelta ?? 0,
            isCritical: Boolean(answer.isCritical),
            nextStageKey: answer.nextStageKey ?? null,
            outcomeMediaId: answer.outcomeMediaId ?? null,
            consequence: answer.consequence ?? null,
            consequenceAr: answer.consequenceAr ?? null,
            isUnsafe: Boolean(answer.isUnsafe),
          },
        });
      }
    }
  }
}

export function codeFromTitle(title: string): string {
  const base = title
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  return base || `SCENARIO_${Date.now().toString(36).toUpperCase()}`;
}

/** Applies top-level scenario fields (shared by create and update). */
export function scenarioMetaData(graph: ScenarioGraphInput) {
  return {
    title: graph.title?.trim() ?? "",
    titleAr: graph.titleAr?.trim() ?? "",
    description: graph.description ?? null,
    descriptionAr: graph.descriptionAr ?? null,
    category: graph.category?.trim() ?? "OTHER",
    fireClass: graph.fireClass ?? null,
    difficulty: graph.difficulty ?? "MEDIUM",
    durationMinutes: graph.durationMinutes ?? 15,
    passScore: graph.passScore ?? 80,
    maxAttempts: graph.maxAttempts ?? 1,
    retakeCooldownHours: graph.retakeCooldownHours ?? 0,
    criticalFailEnabled: graph.criticalFailEnabled !== false,
    coverImageUrl: graph.coverImageUrl ?? null,
    sceneVideoUrl: graph.sceneVideoUrl ?? null,
    scene: graph.scene ?? null,
  };
}
