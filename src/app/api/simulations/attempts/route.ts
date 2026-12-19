import { db } from "@/lib/db";
import { fail, handle, ok, pageParams, requireUser } from "@/lib/api/http";
import { can } from "@/lib/auth/rbac";
import { startAttempt } from "@/lib/simulations/service";
import { attemptOwnerWhere } from "@/lib/simulations/ownership-scope";
import { passedForFinalScore, gradeForFinalScore } from "@/lib/simulations/grading";

export async function POST(request: Request) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;

    const body = (await request.json().catch(() => null)) as
      | { scenarioId?: string; preview?: boolean; mode?: "TRAINING" | "ASSESSMENT"; assignmentId?: string }
      | null;
    if (!body?.scenarioId) return fail("scenarioId is required");

    const { attempt, snapshot, resumed } = await startAttempt({
      scenarioId: body.scenarioId,
      user: auth.user,
      preview: body.preview,
      mode: body.mode,
      assignmentId: body.assignmentId ?? null,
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

export async function GET(request: Request) {  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role === "TRAINEE") return fail("Staff only", 403, "FORBIDDEN");

    const { searchParams } = new URL(request.url);
    const { page, pageSize, skip } = pageParams(request.url);
    const scenarioId = searchParams.get("scenarioId");
    const status = searchParams.get("status");
    const search = searchParams.get("q")?.trim();

    const where = {
      ...(await attemptOwnerWhere(auth.user)),
      isPreview: false,
      ...(scenarioId ? { scenarioId } : {}),
      ...(status && status !== "ALL" ? { status: status as never } : {}),
      ...(search
        ? {
            AND: [{ OR: [
              { traineeName: { contains: search } },
              { employeeId: { contains: search } },
              { refNumber: { contains: search } },
            ] }],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      db.simulationAttempt.findMany({
        where,
        select: {
          id: true, refNumber: true, traineeName: true, employeeId: true,
          companyName: true, courseName: true, isPublic: true, mode: true,
          status: true, scorePercent: true, passed: true, criticalFail: true,
          timedOut: true, startedAt: true, submittedAt: true, durationSec: true,
          scenario: { select: { id: true, refNumber: true, title: true, titleAr: true, category: true, passScore: true } },
          result: { select: { grade: true, scorePercent: true, passed: true } },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: pageSize,
      }),
      db.simulationAttempt.count({ where }),
    ]);

    return ok(rows.map((row) => ({ ...row, passed: passedForFinalScore(row.scorePercent, row.passed, row.result?.grade), result: row.result ? { ...row.result, passed: passedForFinalScore(row.scorePercent ?? row.result.scorePercent, row.result.passed, row.result.grade) ?? row.result.passed, grade: gradeForFinalScore(row.scorePercent ?? row.result.scorePercent, row.result.grade) } : null })), { headers: { "x-total-count": String(total) } });
  });
}

export async function DELETE(request: Request) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (!can(auth.user.role, "delete")) return fail("Administrator only", 403, "FORBIDDEN");

    const body = (await request.json().catch(() => null)) as { ids?: unknown } | null;
    const ids = Array.isArray(body?.ids)
      ? body.ids.filter((id): id is string => typeof id === "string" && id.length > 0)
      : [];
    if (ids.length === 0) return fail("ids is required");
    if (ids.length > 500) return fail("Delete at most 500 records per request", 422, "TOO_MANY");

    const existing = await db.simulationAttempt.findMany({
      where: { id: { in: ids } },
      select: { id: true, refNumber: true },
    });
    if (existing.length === 0) return ok({ deleted: 0 });

    const existingIds = existing.map((row) => row.id);
    await db.$transaction([
      db.simulationTestLink.deleteMany({ where: { attemptId: { in: existingIds } } }),
      db.simulationAttempt.deleteMany({ where: { id: { in: existingIds } } }),
    ]);

    await db.auditLog.create({
      data: {
        userId: auth.user.id,
        userName: auth.user.fullName,
        action: "DELETE",
        entity: "ATTEMPT",
        entityId: existingIds[0],
        description: `Deleted ${existing.length} test record(s): ${existing.map((row) => row.refNumber).slice(0, 10).join(", ")}${existing.length > 10 ? " …" : ""}`,
      },
    });

    return ok({ deleted: existing.length });
  });
}
