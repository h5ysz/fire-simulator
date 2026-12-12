import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { fail, handle, ok, pageParams, requireAction, requireUser } from "@/lib/api/http";
import { nextRefNumber } from "@/lib/api/ref-number";
import { serializeScenario, validateScenarioGraph, type ScenarioGraphInput } from "@/lib/simulations/scenario";
import { FULL_INCLUDE } from "@/lib/simulations/service";
import { loadSimulatorDefaults } from "@/lib/simulations/settings";
import { codeFromTitle, replaceStages, scenarioMetaData } from "@/lib/simulations/write";

export async function GET(request: Request) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role === "TRAINEE") return fail("Staff only", 403, "FORBIDDEN");

    const { searchParams } = new URL(request.url);
    const { page, pageSize, skip } = pageParams(request.url);
    const status = searchParams.get("status");
    const search = searchParams.get("q")?.trim();
    const category = searchParams.get("category");

    const where: Prisma.FireScenarioWhereInput = {
      deletedAt: null,
      ...(status && status !== "ALL" ? { status: status as never } : {}),
      ...(category && category !== "ALL" ? { category } : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search } },
              { titleAr: { contains: search } },
              { refNumber: { contains: search } },
              { code: { contains: search } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      db.fireScenario.findMany({
        where,
        include: { media: { orderBy: { order: "asc" } }, _count: { select: { stages: true, attempts: true } } },
        orderBy: { updatedAt: "desc" },
        skip,
        take: pageSize,
      }),
      db.fireScenario.count({ where }),
    ]);

    return ok(rows, { headers: { "x-total-count": String(total) } });
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const auth = await requireAction("create");
    if ("response" in auth) return auth.response;

    const body = (await request.json().catch(() => null)) as ScenarioGraphInput | null;
    if (!body) return fail("Invalid JSON body");

    // Administrator defaults fill any field the author left out.
    const defaults = await loadSimulatorDefaults();
    const graph: ScenarioGraphInput = {
      ...body,
      durationMinutes: body.durationMinutes ?? defaults.durationMinutes,
      passScore: body.passScore ?? defaults.passScore,
      maxAttempts: body.maxAttempts ?? defaults.maxAttempts,
      retakeCooldownHours: body.retakeCooldownHours ?? defaults.retakeCooldownHours,
      criticalFailEnabled: body.criticalFailEnabled ?? defaults.criticalFailEnabled,
    };

    const validation = validateScenarioGraph(graph);
    if (validation.errors.length > 0) {
      return fail(validation.errors.join(" · "), 422, "VALIDATION");
    }

    const code = codeFromTitle(graph.title ?? "");
    const duplicate = await db.fireScenario.findUnique({ where: { code } });
    if (duplicate) return fail("A scenario with this code already exists", 409, "DUPLICATE_CODE");

    const refNumber = await nextRefNumber("SCENARIO");

    const created = await db.$transaction(async (tx) => {
      const scenario = await tx.fireScenario.create({
        data: {
          ...scenarioMetaData(graph),
          refNumber,
          code,
          status: "DRAFT",
          isActive: false,
          version: 1,
          createdBy: auth.user.id,
          updatedBy: auth.user.id,
        },
      });
      await replaceStages(tx, scenario.id, graph.stages ?? []);
      return tx.fireScenario.findUniqueOrThrow({ where: { id: scenario.id }, include: FULL_INCLUDE });
    });

    return ok(serializeScenario(created), { status: 201 });
  });
}
