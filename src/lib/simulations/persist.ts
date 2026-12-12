import { db } from "@/lib/db";
import {
  validateScenarioGraph,
  type ScenarioGraphInput,
  type ValidationResult,
} from "./scenario";

/** Loads a stored scenario as an authoring payload (for re-validation). */
export async function loadScenarioGraph(scenarioId: string): Promise<ScenarioGraphInput | null> {
  const scenario = await db.fireScenario.findFirst({
    where: { id: scenarioId, deletedAt: null },
    include: {
      stages: {
        orderBy: { order: "asc" },
        include: {
          questions: { orderBy: { order: "asc" }, include: { answers: { orderBy: { order: "asc" } } } },
        },
      },
    },
  });
  if (!scenario) return null;

  return {
    title: scenario.title,
    titleAr: scenario.titleAr,
    description: scenario.description,
    descriptionAr: scenario.descriptionAr,
    category: scenario.category,
    fireClass: scenario.fireClass,
    difficulty: scenario.difficulty,
    durationMinutes: scenario.durationMinutes,
    passScore: scenario.passScore,
    maxAttempts: scenario.maxAttempts,
    retakeCooldownHours: scenario.retakeCooldownHours,
    criticalFailEnabled: scenario.criticalFailEnabled,
    coverImageUrl: scenario.coverImageUrl,
    scene: scenario.scene,
    stages: scenario.stages.map((stage) => ({
      key: stage.key,
      order: stage.order,
      title: stage.title,
      titleAr: stage.titleAr,
      narrative: stage.narrative,
      narrativeAr: stage.narrativeAr,
      mediaId: stage.mediaId,
      isDecision: stage.isDecision,
      timeLimitSec: stage.timeLimitSec,
      atmosphere: stage.atmosphere,
      nextStageKey: stage.nextStageKey,
      questions: stage.questions.map((question) => ({
        type: question.type,
        text: question.text,
        textAr: question.textAr,
        points: question.points,
        order: question.order,
        explanation: question.explanation,
        explanationAr: question.explanationAr,
        isActive: question.isActive,
        answers: question.answers.map((answer) => ({
          text: answer.text,
          textAr: answer.textAr,
          order: answer.order,
          isCorrect: answer.isCorrect,
          scoreDelta: answer.scoreDelta,
          isCritical: answer.isCritical,
          nextStageKey: answer.nextStageKey,
          consequence: answer.consequence,
          consequenceAr: answer.consequenceAr,
          isUnsafe: answer.isUnsafe,
        })),
      })),
    })),
  };
}

export async function validateStoredGraph(scenarioId: string): Promise<ValidationResult> {
  const graph = await loadScenarioGraph(scenarioId);
  if (!graph) return { errors: ["Scenario not found"], warnings: [] };
  return validateScenarioGraph(graph);
}
