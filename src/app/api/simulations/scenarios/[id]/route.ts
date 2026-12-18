import { db } from "@/lib/db";
import { fail, handle, ok, requireAction, requireUser } from "@/lib/api/http";
import {
  isEditableStatus,
  serializeScenario,
  serializeScenarioForTrainee,
  validateScenarioGraph,
  type ScenarioGraphInput,
} from "@/lib/simulations/scenario";
import { FULL_INCLUDE } from "@/lib/simulations/service";
import { assertMediaOwnership, replaceStages, scenarioMetaData } from "@/lib/simulations/write";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    const { id } = await ctx.params;

    const scenario = await db.fireScenario.findFirst({
      where: { id, deletedAt: null },
      include: FULL_INCLUDE,
    });
    if (!scenario) return fail("Scenario not found", 404, "NOT_FOUND");
    if (auth.user.role === "TRAINEE" && scenario.status !== "PUBLISHED") {
      return fail("Scenario not found", 404, "NOT_FOUND");
    }
    return ok(auth.user.role === "TRAINEE" ? serializeScenarioForTrainee(scenario) : serializeScenario(scenario));
  });
}

export async function PATCH(request: Request, ctx: Ctx) {
  return handle(async () => {
    const auth = await requireAction("edit");
    if ("response" in auth) return auth.response;
    const { id } = await ctx.params;

    const existing = await db.fireScenario.findFirst({ where: { id, deletedAt: null } });
    if (!existing) return fail("Scenario not found", 404, "NOT_FOUND");
    if (!isEditableStatus(existing.status)) {
      return fail(
        "Only drafts can be edited in place. Start a revision to change a published scenario.",
        409,
        "NEEDS_REVISION",
      );
    }

    const body = (await request.json().catch(() => null)) as ScenarioGraphInput | null;
    if (!body) return fail("Invalid JSON body");

    const merged: ScenarioGraphInput = {
      ...scenarioMetaData(existing),
      ...body,
      stages: body.stages
        ? body.stages
        : (
            await db.scenarioStage.findMany({
              where: { scenarioId: id },
              orderBy: { order: "asc" },
              include: { questions: { orderBy: { order: "asc" }, include: { answers: { orderBy: { order: "asc" } } } } },
            })
          ).map((stage) => ({
            ...stage,
            questions: stage.questions.map((question) => ({
              ...question,
              answers: question.answers,
            })),
          })),
    };

    const validation = validateScenarioGraph(merged);
    if (validation.errors.length > 0) {
      return fail(validation.errors.join(" · "), 422, "VALIDATION");
    }

    if (body.stages) await assertMediaOwnership(id, body.stages);

    const updated = await db.$transaction(async (tx) => {
      await tx.fireScenario.update({
        where: { id },
        data: { ...scenarioMetaData(merged), updatedBy: auth.user.id },
      });
      if (body.stages) await replaceStages(tx, id, body.stages);
      return tx.fireScenario.findUniqueOrThrow({ where: { id }, include: FULL_INCLUDE });
    });

    return ok(serializeScenario(updated));
  });
}

export async function DELETE(_request: Request, ctx: Ctx) {
  return handle(async () => {
    const auth = await requireAction("delete");
    if ("response" in auth) return auth.response;
    const { id } = await ctx.params;

    const existing = await db.fireScenario.findFirst({ where: { id, deletedAt: null } });
    if (!existing) return fail("Scenario not found", 404, "NOT_FOUND");
    if (existing.status === "PUBLISHED") {
      return fail("Archive the published scenario before deleting it", 409, "STILL_PUBLISHED");
    }

    await db.fireScenario.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false, updatedBy: auth.user.id },
    });
    return ok({ id });
  });
}
