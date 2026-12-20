import { db } from "@/lib/db";
import { fail, handle, ok, requireUser } from "@/lib/api/http";
import { attemptOwnerWhere } from "@/lib/simulations/ownership-scope";
import { isAdmin } from "@/lib/simulations/ownership";
import { passedForFinalScore, readWithdrawnStatus } from "@/lib/simulations/grading";
import { trainerAttribution, trainerFilterKey, trainerOwnerId } from "@/lib/simulations/trainer-attribution";
import { buildTrainerAnalytics } from "@/lib/simulations/trainer-analytics";
import { riyadhDayRange } from "@/lib/simulations/group-report";

export async function GET(request: Request) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "ADMIN" && auth.user.role !== "TRAINER") {
      return fail("Trainers only", 403, "FORBIDDEN");
    }
    const { searchParams } = new URL(request.url);
    const course = searchParams.get("course");
    const scenarioId = searchParams.get("scenarioId");
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    // Admin-only trainer filter; trainer scope can never be widened.
    const trainerId = isAdmin(auth.user) ? searchParams.get("trainerId") : null;

    const rows = await db.simulationAttempt.findMany({
      where: {
        ...(await attemptOwnerWhere(auth.user)),
        isPreview: false,
        status: { in: ["SUBMITTED", "GRADED"] as never[] },
        ...(scenarioId ? { scenarioId } : {}),
        ...(course === "DRIVING"
          ? { scenario: { code: "DEFENSIVE_DRIVING" } }
          : course === "FIRE"
            ? { scenario: { code: { not: "DEFENSIVE_DRIVING" } } }
            : {}),
        ...(from || to
          ? { submittedAt: {
              // Asia/Riyadh calendar days, not UTC.
              ...(from && riyadhDayRange(from) ? { gte: riyadhDayRange(from)!.gte } : {}),
              ...(to && riyadhDayRange(to) ? { lt: riyadhDayRange(to)!.lt } : {}),
            } }
          : {}),
      },
      select: {
        scorePercent: true, passed: true, answers: true, createdBy: true, assignmentId: true,
        scenario: { select: { code: true, title: true, titleAr: true } },
        result: { select: { grade: true } },
        testLink: { select: { createdBy: true } },
      },
      orderBy: { submittedAt: "desc" },
      // Trainer filter is applied after attribution below, so it must
      // run BEFORE any truncation: with a trainer selected there is
      // no take cap that could cut that trainer's older rows away.
      ...(trainerId ? {} : { take: 5000 }),
    });

    const assignmentIds = [...new Set(rows.map((r) => r.assignmentId).filter((id): id is string => Boolean(id)))];
    const assignments = assignmentIds.length
      ? await db.simulationAssignment.findMany({ where: { id: { in: assignmentIds } }, select: { id: true, assignedBy: true } })
      : [];
    const assignedById = new Map(assignments.map((r) => [r.id, r.assignedBy]));
    const ownerIds = [...new Set(rows.map((r) => trainerOwnerId({
      createdBy: r.createdBy,
      testLinkCreatedBy: r.testLink?.createdBy ?? null,
      assignmentAssignedBy: r.assignmentId ? assignedById.get(r.assignmentId) ?? null : null,
    })).filter((id): id is string => Boolean(id)))];
    const owners = ownerIds.length
      ? await db.user.findMany({ where: { id: { in: ownerIds } }, select: { id: true, fullName: true, role: true } })
      : [];
    const usersById = new Map(owners.map((u) => [u.id, u]));

    const attempts = rows.map((row) => {
      const trainer = trainerAttribution({
        createdBy: row.createdBy,
        testLinkCreatedBy: row.testLink?.createdBy ?? null,
        assignmentAssignedBy: row.assignmentId ? assignedById.get(row.assignmentId) ?? null : null,
      }, usersById);
      const withdrawn = readWithdrawnStatus(row.answers);
      return {
        scenarioCode: row.scenario.code,
        scenarioTitle: row.scenario.title,
        scenarioTitleAr: row.scenario.titleAr,
        trainerId: trainer.id,
        trainerName: trainer.name,
        trainerKey: trainerFilterKey(trainer),
        scorePercent: row.scorePercent,
        passed: withdrawn ? false : passedForFinalScore(row.scorePercent, row.passed, row.result?.grade),
        withdrawn,
        grade: row.result?.grade ?? null,
        answers: row.answers,
      };
    });
    const filtered = trainerId ? attempts.filter((a) => a.trainerKey === trainerId) : attempts;
    // Trainer options come from the unfiltered (but owner-scoped) set.
    const analytics = buildTrainerAnalytics(filtered);
    const allTrainers = buildTrainerAnalytics(attempts).trainers;
    return ok({ ...analytics, trainers: allTrainers, isAdmin: isAdmin(auth.user) });
  });
}
