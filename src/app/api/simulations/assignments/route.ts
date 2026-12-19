import { db } from "@/lib/db";
import { fail, handle, ok, pageParams, requireAction, requireUser } from "@/lib/api/http";
import { nextRefNumber } from "@/lib/api/ref-number";
import { assignmentOwnerWhere, isAdmin } from "@/lib/simulations/ownership";

export async function GET(request: Request) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role === "TRAINEE") return fail("Staff only", 403, "FORBIDDEN");

    const { searchParams } = new URL(request.url);
    const scenarioId = searchParams.get("scenarioId");
    const { skip, pageSize } = pageParams(request.url);

    const rows = await db.simulationAssignment.findMany({
      where: { ...assignmentOwnerWhere(auth.user), ...(scenarioId ? { scenarioId } : {}) },
      include: {
        trainee: { select: { id: true, fullName: true, employeeId: true, email: true } },
        scenario: { select: { id: true, refNumber: true, title: true, titleAr: true, status: true } },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: pageSize,
    });
    return ok(rows);
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const auth = await requireAction("assign");
    if ("response" in auth) return auth.response;

    const body = (await request.json().catch(() => null)) as
      | { scenarioId?: string; traineeId?: string; dueAt?: string; notes?: string }
      | null;
    if (!body?.scenarioId || !body?.traineeId) return fail("scenarioId and traineeId are required");

    const [scenario, trainee] = await Promise.all([
      db.fireScenario.findFirst({ where: { id: body.scenarioId, status: "PUBLISHED", deletedAt: null } }),
      db.trainee.findFirst({ where: { id: body.traineeId, isActive: true } }),
    ]);
    if (!scenario) return fail("Scenario is not published", 409, "NOT_PUBLISHED");
    if (!trainee) return fail("Trainee not found", 404, "NOT_FOUND");

    const existing = await db.simulationAssignment.findFirst({
      where: {
        scenarioId: scenario.id,
        traineeId: trainee.id,
        status: { in: ["ASSIGNED", "IN_PROGRESS"] },
        // Another trainer's assignment neither blocks nor leaks to this one.
        ...(isAdmin(auth.user) ? {} : { assignedBy: auth.user.id }),
      },
    });
    if (existing) return fail("This trainee already has an open assignment for the scenario", 409, "DUPLICATE");

    const assignment = await db.simulationAssignment.create({
      data: {
        refNumber: await nextRefNumber("ASSIGNMENT"),
        scenarioId: scenario.id,
        traineeId: trainee.id,
        companyId: trainee.companyId,
        courseName: scenario.code === "DEFENSIVE_DRIVING" ? "Defensive Driving" : "Fire safety practical",
        mode: "ASSESSMENT",
        dueAt: body.dueAt ? new Date(body.dueAt) : null,
        assignedBy: auth.user.id,
        notes: body.notes ?? null,
      },
    });

    return ok(assignment, { status: 201 });
  });
}
