import { db } from "@/lib/db";
import { fail, handle, ok, pageParams, requireUser } from "@/lib/api/http";
import { startAttempt } from "@/lib/simulations/service";

export async function POST(request: Request) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;

    const body = (await request.json().catch(() => null)) as
      | { scenarioId?: string; preview?: boolean; mode?: "TRAINING" | "ASSESSMENT" }
      | null;
    if (!body?.scenarioId) return fail("scenarioId is required");

    const { attempt, snapshot, resumed } = await startAttempt({
      scenarioId: body.scenarioId,
      user: auth.user,
      preview: body.preview,
      mode: body.mode,
    });

    return ok({
      attemptId: attempt.id,
      refNumber: attempt.refNumber,
      resumed,
      scenarioTitle: snapshot.scenario.title,
      stageCount: snapshot.stages.length,
      runUrl: `/simulations/run/${attempt.id}`,
    });
  });
}

export async function GET(request: Request) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role === "TRAINEE") return fail("Staff only", 403, "FORBIDDEN");

    const { searchParams } = new URL(request.url);
    const { page, pageSize, skip } = pageParams(request.url);
    const scenarioId = searchParams.get("scenarioId");
    const status = searchParams.get("status");
    const search = searchParams.get("q")?.trim();

    const where = {
      isPreview: false,
      ...(scenarioId ? { scenarioId } : {}),
      ...(status && status !== "ALL" ? { status: status as never } : {}),
      ...(search
        ? {
            OR: [
              { traineeName: { contains: search } },
              { employeeId: { contains: search } },
              { refNumber: { contains: search } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      db.simulationAttempt.findMany({
        where,
        include: {
          scenario: { select: { id: true, refNumber: true, title: true, titleAr: true, category: true, passScore: true } },
          result: { select: { grade: true, scorePercent: true, passed: true } },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: pageSize,
      }),
      db.simulationAttempt.count({ where }),
    ]);

    return ok(rows, { headers: { "x-total-count": String(total) } });
  });
}
