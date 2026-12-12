import { db } from "@/lib/db";
import { fail, handle, ok, requireUser } from "@/lib/api/http";
import { can } from "@/lib/auth/rbac";
import { nextRefNumber } from "@/lib/api/ref-number";
import { checkWorkflowTransition, type ScenarioStatusValue } from "@/lib/simulations/scenario";
import { validateStoredGraph } from "@/lib/simulations/persist";
import { FULL_INCLUDE } from "@/lib/simulations/service";

type Ctx = { params: Promise<{ id: string }> };

const baseCode = (code: string) => code.replace(/_V\d+$/, "");

async function audit(params: {
  userId: string;
  action: string;
  scenarioId: string;
  refNumber: string;
  description: string;
  reason?: string | null;
}) {
  await db.auditLog.create({
    data: {
      userId: params.userId,
      action: params.action,
      entity: "SCENARIO",
      entityId: params.scenarioId,
      entityRef: params.refNumber,
      description: params.description,
      reason: params.reason ?? null,
    },
  });
}

export async function POST(request: Request, ctx: Ctx) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    const { id } = await ctx.params;
    const body = (await request.json().catch(() => null)) as
      | { action?: string; notes?: string }
      | null;
    const action = body?.action ?? "";
    const notes = body?.notes?.trim() || null;

    const scenario = await db.fireScenario.findFirst({ where: { id, deletedAt: null } });
    if (!scenario) return fail("Scenario not found", 404, "NOT_FOUND");

    const check = checkWorkflowTransition(action, scenario.status as ScenarioStatusValue, {
      canApprove: can(auth.user.role, "approve"),
      isAdmin: auth.user.role === "ADMIN",
    });
    if (!check.ok) return fail(check.error ?? "Transition refused", 409, check.code);

    // Every transition is a write action; trainers can only submit/revise.
    if (!can(auth.user.role, "edit") && action !== "approve" && action !== "return") {
      return fail("You do not have permission for this action", 403, "FORBIDDEN");
    }
    if (action === "return" && !notes) {
      return fail("Returning a scenario requires notes explaining what must change", 422, "NOTES_REQUIRED");
    }

    if (action === "submit") {
      const validation = await validateStoredGraph(id);
      if (validation.errors.length > 0) {
        return fail(validation.errors.join(" · "), 422, "VALIDATION");
      }
    }

    if (action === "revise") {
      const fork = await db.$transaction(async (tx) => {
        const version = scenario.version + 1;
        const suffix = `_V${version}`;
        let code = `${baseCode(scenario.code)}${suffix}`;
        let attempt = 0;
        while (await tx.fireScenario.findUnique({ where: { code } })) {
          attempt += 1;
          code = `${baseCode(scenario.code)}${suffix}_${attempt}`;
        }
        const refNumber = await nextRefNumber("SCENARIO");

        const created = await tx.fireScenario.create({
          data: {
            refNumber,
            code,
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
            status: "DRAFT",
            isActive: false,
            version,
            coverImageUrl: scenario.coverImageUrl,
            scene: scenario.scene,
            createdBy: auth.user.id,
            updatedBy: auth.user.id,
          },
        });

        const stages = await tx.scenarioStage.findMany({
          where: { scenarioId: id },
          orderBy: { order: "asc" },
          include: {
            questions: { orderBy: { order: "asc" }, include: { answers: { orderBy: { order: "asc" } } } },
          },
        });

        for (const stage of stages) {
          const createdStage = await tx.scenarioStage.create({
            data: {
              scenarioId: created.id,
              order: stage.order,
              key: stage.key,
              title: stage.title,
              titleAr: stage.titleAr,
              narrative: stage.narrative,
              narrativeAr: stage.narrativeAr,
              isDecision: stage.isDecision,
              timeLimitSec: stage.timeLimitSec,
              atmosphere: stage.atmosphere,
              nextStageKey: stage.nextStageKey,
            },
          });
          for (const question of stage.questions) {
            const createdQuestion = await tx.scenarioQuestion.create({
              data: {
                stageId: createdStage.id,
                type: question.type,
                text: question.text,
                textAr: question.textAr,
                points: question.points,
                order: question.order,
                explanation: question.explanation,
                explanationAr: question.explanationAr,
                isActive: question.isActive,
              },
            });
            for (const answer of question.answers) {
              await tx.scenarioAnswer.create({
                data: {
                  questionId: createdQuestion.id,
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
                },
              });
            }
          }
        }

        return created;
      });

      await audit({
        userId: auth.user.id,
        action: "REVISE",
        scenarioId: fork.id,
        refNumber: fork.refNumber,
        description: `Revision of ${scenario.refNumber} created as ${fork.refNumber} (v${fork.version})`,
      });

      const full = await db.fireScenario.findUniqueOrThrow({ where: { id: fork.id }, include: FULL_INCLUDE });
      return ok({ scenario: full, forked: true });
    }

    const now = new Date();
    const data: Record<string, unknown> = { updatedBy: auth.user.id };

    if (action === "submit") Object.assign(data, { status: "PENDING_REVIEW", reviewNotes: null });
    if (action === "approve") Object.assign(data, { status: "APPROVED", reviewedBy: auth.user.id, reviewedAt: now, reviewNotes: notes });
    if (action === "return") Object.assign(data, { status: "DRAFT", reviewedBy: auth.user.id, reviewedAt: now, reviewNotes: notes });
    if (action === "archive") Object.assign(data, { status: "ARCHIVED", isActive: false });
    if (action === "publish") {
      Object.assign(data, { status: "PUBLISHED", isActive: true, publishedBy: auth.user.id, publishedAt: now });
      // A published revision replaces older live versions of the same scenario.
      await db.fireScenario.updateMany({
        where: {
          id: { not: id },
          status: "PUBLISHED",
          deletedAt: null,
          OR: [{ code: scenario.code }, { code: { startsWith: `${baseCode(scenario.code)}_V` } }],
        },
        data: { status: "ARCHIVED", isActive: false },
      });
    }

    const updated = await db.fireScenario.update({ where: { id }, data });

    await audit({
      userId: auth.user.id,
      action: action.toUpperCase(),
      scenarioId: id,
      refNumber: scenario.refNumber,
      description: `Scenario ${scenario.refNumber} moved ${scenario.status} → ${updated.status}`,
      reason: notes,
    });

    return ok(updated);
  });
}
