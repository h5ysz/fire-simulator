import { notFound, redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { serializeScenario } from "@/lib/simulations/scenario";
import { FULL_INCLUDE } from "@/lib/simulations/service";
import { loadSimulatorDefaults } from "@/lib/simulations/settings";
import { emptyScenario, type EditorScenario } from "@/lib/simulations/editor-shape";
import { ScenarioEditor } from "./editor";

export default async function ScenarioEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role === "TRAINEE") redirect("/simulations");
  if (user.role === "REVIEWER") redirect("/scenario-review");

  const { id } = await params;

  if (id === "new") {
    const defaults = await loadSimulatorDefaults();
    return <ScenarioEditor initial={emptyScenario(defaults)} role={user.role} isNew />;
  }

  const row = await db.fireScenario.findFirst({ where: { id, deletedAt: null }, include: FULL_INCLUDE });
  if (!row) notFound();

  const scenario = serializeScenario(row);

  const initial: EditorScenario = {
    id: scenario.id,
    refNumber: scenario.refNumber,
    code: scenario.code,
    status: scenario.status,
    version: scenario.version,
    title: scenario.title,
    titleAr: scenario.titleAr,
    description: scenario.description ?? "",
    descriptionAr: scenario.descriptionAr ?? "",
    category: scenario.category,
    fireClass: scenario.fireClass ?? "",
    difficulty: scenario.difficulty,
    durationMinutes: scenario.durationMinutes,
    passScore: scenario.passScore,
    maxAttempts: scenario.maxAttempts,
    retakeCooldownHours: scenario.retakeCooldownHours,
    criticalFailEnabled: scenario.criticalFailEnabled,
    coverImageUrl: scenario.coverImageUrl,
    sceneVideoUrl: scenario.sceneVideoUrl,
    scene: scenario.scene,
    stages: scenario.stages.map((stage) => ({
      id: stage.id,
      key: stage.key,
      order: stage.order,
      title: stage.title,
      titleAr: stage.titleAr,
      narrative: stage.narrative,
      narrativeAr: stage.narrativeAr,
      isDecision: stage.isDecision,
      timeLimitSec: stage.timeLimitSec,
      atmosphere: stage.atmosphere ?? "NONE",
      nextStageKey: stage.nextStageKey,
      mediaId: stage.mediaId ?? null,
      audioMediaId: stage.audioMediaId ?? null,
      questions: stage.questions.map((question) => ({
        id: question.id,
        type: question.type,
        text: question.text,
        textAr: question.textAr,
        points: question.points,
        order: question.order,
        explanation: question.explanation ?? "",
        explanationAr: question.explanationAr ?? "",
        isActive: question.isActive,
        answers: question.answers.map((answer) => ({
          id: answer.id,
          text: answer.text,
          textAr: answer.textAr,
          order: answer.order,
          isCorrect: answer.isCorrect,
          scoreDelta: answer.scoreDelta,
          isCritical: answer.isCritical,
          isUnsafe: answer.isUnsafe,
          nextStageKey: answer.nextStageKey,
          outcomeMediaId: answer.outcomeMediaId ?? null,
          consequence: answer.consequence ?? "",
          consequenceAr: answer.consequenceAr ?? "",
        })),
      })),
    })),
  };

  return <ScenarioEditor initial={initial} role={user.role} isNew={false} />;
}
