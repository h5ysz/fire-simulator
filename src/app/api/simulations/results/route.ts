import { db } from "@/lib/db";
import { fail, handle, ok, pageParams, requireUser } from "@/lib/api/http";
import { attemptOwnerWhere } from "@/lib/simulations/ownership-scope";
import { passedForFinalScore, gradeForFinalScore, readWithdrawnStatus, resultStatusFor } from "@/lib/simulations/grading";
import { trainerAttribution, trainerFilterKey, trainerOwnerId } from "@/lib/simulations/trainer-attribution";
import { isAdmin } from "@/lib/simulations/ownership";
import { buildCompanyWorkbook, companyQuestionsFromAnswers } from "@/lib/simulations/company-export";
import { riyadhDateRange, riyadhDayRange } from "@/lib/simulations/group-report";
import { rowMatchesPeriod } from "@/lib/simulations/course-session";
import { ensureCourseSessionSchema } from "@/lib/db-migrate";
import { normalizeDigits } from "@/lib/utils";

export async function GET(request: Request) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role === "TRAINEE") return fail("Staff only", 403, "FORBIDDEN");

    const { searchParams } = new URL(request.url);
    const scenarioId = searchParams.get("scenarioId");
    const outcome = searchParams.get("outcome");
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    const format = searchParams.get("format");
    const search = normalizeDigits(searchParams.get("q")?.trim() ?? "").toLowerCase();
    const groupDate = searchParams.get("groupDate");
    const groupFrom = searchParams.get("groupFrom") ?? groupDate;
    const groupTo = searchParams.get("groupTo") ?? groupDate;
    const isGroupReport = Boolean(groupFrom || groupTo);
    const sessionId = searchParams.get("sessionId");
    const period = searchParams.get("period");
    if (isGroupReport || sessionId) await ensureCourseSessionSchema();
    const groupRange = groupFrom && groupTo ? riyadhDateRange(groupFrom, groupTo) : null;
    if (isGroupReport && !groupRange) return fail("Invalid group report date range", 400, "VALIDATION");
    // Admin-only trainer filter; a trainer's scope already limits them to
    // their own rows, so the parameter can never widen their view.
    const trainerId = isAdmin(auth.user) ? searchParams.get("trainerId") : null;
    // Course section filter: FIRE (all fire rooms) | DRIVING.
    const course = searchParams.get("course");
    const courseWhere =
      course === "DRIVING"
        ? { scenario: { code: "DEFENSIVE_DRIVING" } }
        : course === "FIRE"
          ? { scenario: { code: { not: "DEFENSIVE_DRIVING" } } }
          : {};

    const where = {
      // Admin sees everyone; a trainer only their own trainees.
      ...(await attemptOwnerWhere(auth.user)),
      isPreview: false,
      status: { in: ["SUBMITTED", "GRADED"] as never[] },
      ...(scenarioId ? { scenarioId } : {}),
      ...(sessionId ? { courseSessionId: sessionId } : {}),
      ...courseWhere,
      // Outcome/search/critical are post-filters below (withdrawn and
      // training rows must not leak into PASS/FAIL), so they are not
      // pushed into the DB where + pagination.
      ...(groupRange
        ? { submittedAt: groupRange }
        : from || to
          ? {
              // Date filters are Asia/Riyadh calendar days, not UTC.
              submittedAt: {
                ...(from && riyadhDayRange(from) ? { gte: riyadhDayRange(from)!.gte } : {}),
                ...(to && riyadhDayRange(to) ? { lt: riyadhDayRange(to)!.lt } : {}),
              },
            }
          : {}),
    };

    const rawRows = await db.simulationAttempt.findMany({
      where,
      // Explicit select: answers/snapshot never leave in list payloads.
      select: {
        id: true, refNumber: true, traineeName: true, employeeId: true,
        nationalId: true, companyName: true, city: true, email: true, courseName: true, isPublic: true,
        mode: true, status: true, scorePercent: true, passed: true, answers: true,
        criticalFail: true, timedOut: true, startedAt: true, submittedAt: true,
        durationSec: true, createdBy: true, assignmentId: true,
        scenario: { select: { id: true, code: true, refNumber: true, title: true, titleAr: true, category: true, passScore: true } },
        result: { select: { grade: true, scorePercent: true, passed: true, criticalFail: true } },
        testLink: { select: { refNumber: true, createdBy: true, city: true, email: true } },
        publicSession: { select: { city: true, email: true } },
        courseSession: { select: { id: true, course: true, period: true, sessionDate: true, trainer: { select: { fullName: true } } } },
        trainee: { select: { email: true, company: { select: { name: true, nameAr: true } } } },
      },
      orderBy: { submittedAt: isGroupReport ? "asc" : "desc" },
      // No silent 200-row truncation: outcome/search/trainer are
      // post-filters (withdrawn/training semantics), so the full
      // scoped set is filtered here and paginated AFTER filtering.
      // Screen, summary and company export therefore always agree.
    });

    // Resolve which trainer each result belongs to (link creator first).
    const assignmentIds = [...new Set(rawRows.map((row) => row.assignmentId).filter((id): id is string => Boolean(id)))];
    const assignments = assignmentIds.length
      ? await db.simulationAssignment.findMany({ where: { id: { in: assignmentIds } }, select: { id: true, assignedBy: true } })
      : [];
    const assignedById = new Map(assignments.map((row) => [row.id, row.assignedBy]));
    const ownerIds = [...new Set(rawRows.map((row) => trainerOwnerId({
      createdBy: row.createdBy,
      testLinkCreatedBy: row.testLink?.createdBy ?? null,
      assignmentAssignedBy: row.assignmentId ? assignedById.get(row.assignmentId) ?? null : null,
    })).filter((id): id is string => Boolean(id)))];
    const owners = ownerIds.length
      ? await db.user.findMany({ where: { id: { in: ownerIds } }, select: { id: true, fullName: true, role: true } })
      : [];
    const usersById = new Map(owners.map((user) => [user.id, user]));

    const mapped = rawRows.map(({ answers, createdBy, assignmentId, ...row }) => {
      const trainer = trainerAttribution({
        createdBy,
        testLinkCreatedBy: row.testLink?.createdBy ?? null,
        assignmentAssignedBy: assignmentId ? assignedById.get(assignmentId) ?? null : null,
      }, usersById);
      const withdrawn = readWithdrawnStatus(answers);
      const passed = withdrawn ? false : passedForFinalScore(row.scorePercent, row.passed, row.result?.grade);
      return {
      ...row,
      companyName: row.companyName ?? row.trainee?.company?.nameAr ?? row.trainee?.company?.name ?? null,
      city: row.city ?? row.publicSession?.city ?? row.testLink?.city ?? null,
      trainer,
      courseSession: row.courseSession
        ? { id: row.courseSession.id, course: row.courseSession.course, period: row.courseSession.period, sessionDate: row.courseSession.sessionDate, trainerName: row.courseSession.trainer.fullName }
        : null,
      withdrawn,
      status: resultStatusFor({ passed, grade: row.result?.grade, withdrawn }),
      passed,
      result: row.result ? { ...row.result, passed: withdrawn ? false : passedForFinalScore(row.scorePercent ?? row.result.scorePercent, row.result.passed, row.result.grade) ?? row.result.passed, grade: gradeForFinalScore(row.scorePercent ?? row.result.scorePercent, row.result.grade) } : null,
      };
    });
    const byOutcome =
      outcome === "WITHDRAWN" ? mapped.filter((row) => row.withdrawn)
      : outcome === "PASS" ? mapped.filter((row) => row.passed && !row.withdrawn && row.result?.grade !== "TRAINING")
      : outcome === "FAIL" ? mapped.filter((row) => !row.passed && !row.withdrawn && row.result?.grade !== "TRAINING")
      : outcome === "CRITICAL" ? mapped.filter((row) => row.criticalFail)
      : mapped;
    const bySearch = search
      ? byOutcome.filter((row) =>
          [row.traineeName, row.employeeId, row.nationalId, row.refNumber, row.scenario.title, row.scenario.titleAr, row.trainer.name]
            .some((value) => normalizeDigits(value ?? "").toLowerCase().includes(search)))
      : byOutcome;
    const byPeriod = isGroupReport && period ? bySearch.filter((row) => rowMatchesPeriod(row, period)) : bySearch;
    const rows = trainerId ? byPeriod.filter((row) => trainerFilterKey(row.trainer) === trainerId) : byPeriod;

    if (format === "xlsx") {
      // Company form order is chronological with sequential IDs.
      // Training rows have no grade/total: never export them to the
      // company form as blank-score records.
      const chronological = [...rows].filter((row) => row.result?.grade !== "TRAINING" && row.scorePercent != null).reverse();
      const workbook = buildCompanyWorkbook(chronological.map((row) => ({
        startedAt: row.startedAt,
        submittedAt: row.submittedAt,
        email: row.email ?? row.publicSession?.email ?? row.testLink?.email ?? row.trainee?.email ?? null,
        totalPoints: row.scorePercent,
        traineeName: row.traineeName,
        nationalId: row.nationalId ?? row.employeeId,
        companyName: row.companyName ?? row.trainee?.company?.nameAr ?? row.trainee?.company?.name ?? null,
        city: row.city ?? row.publicSession?.city ?? row.testLink?.city ?? null,
        questions: companyQuestionsFromAnswers(rawRows.find((raw) => raw.id === row.id)?.answers),
      })));
      return new Response(new Uint8Array(workbook), {
        headers: {
          "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "content-disposition": `attachment; filename="gcc-lab-company-results-${new Date().toISOString().slice(0, 10)}.xlsx"`,
        },
      }) as never;
    }

    const { page, skip, pageSize } = pageParams(request.url);
    if (isGroupReport) return ok(rows);
    const pageRows = rows.slice(skip, skip + pageSize);
    if (searchParams.get("includeTotal") === "1") {
      const scored = rows.filter((row) => row.scorePercent != null && row.result?.grade !== "TRAINING");
      const passedCount = scored.filter((row) => row.passed && !row.withdrawn).length;
      return ok({
        rows: pageRows,
        total: rows.length,
        page,
        pageSize,
        trainers: [...new Map(mapped.map((row) => [
          row.trainer.id ?? "ADMINISTRATION",
          { id: row.trainer.id ?? "ADMINISTRATION", name: row.trainer.name },
        ])).values()],
        summary: {
          total: rows.length,
          passed: passedCount,
          passRate: scored.length ? Math.round((passedCount / scored.length) * 100) : null,
          average: scored.length
            ? Math.round(scored.reduce((total, row) => total + (row.scorePercent ?? 0), 0) / scored.length)
            : null,
          critical: rows.filter((row) => row.criticalFail).length,
        },
      });
    }
    return ok(pageRows);
  });
}
