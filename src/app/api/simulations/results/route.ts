import { db } from "@/lib/db";
import { fail, handle, ok, pageParams, requireUser } from "@/lib/api/http";
import { attemptOwnerWhere } from "@/lib/simulations/ownership-scope";
import { passedForFinalScore, gradeForFinalScore, readWithdrawnStatus, resultStatusFor } from "@/lib/simulations/grading";
import { trainerAttribution, trainerFilterKey, trainerOwnerId } from "@/lib/simulations/trainer-attribution";
import { isAdmin } from "@/lib/simulations/ownership";
import { buildCompanyWorkbook, companyQuestionsFromAnswers } from "@/lib/simulations/company-export";

function csvCell(value: unknown): string {
  const text = value == null ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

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
      ...courseWhere,
      ...(outcome === "PASS" ? { scorePercent: { gte: 70 } } : {}),
      ...(outcome === "FAIL" ? { scorePercent: { lt: 70 } } : {}),
      ...(from || to
        ? {
            submittedAt: {
              ...(from ? { gte: new Date(from) } : {}),
              ...(to ? { lte: new Date(`${to}T23:59:59`) } : {}),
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
        trainee: { select: { email: true, company: { select: { name: true, nameAr: true } } } },
      },
      orderBy: { submittedAt: "desc" },
      ...(format === "csv" || format === "xlsx" || trainerId ? {} : { skip: pageParams(request.url).skip, take: pageParams(request.url).pageSize }),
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
      trainer,
      withdrawn,
      status: resultStatusFor({ passed, grade: row.result?.grade, withdrawn }),
      passed,
      result: row.result ? { ...row.result, passed: withdrawn ? false : passedForFinalScore(row.scorePercent ?? row.result.scorePercent, row.result.passed, row.result.grade) ?? row.result.passed, grade: gradeForFinalScore(row.scorePercent ?? row.result.scorePercent, row.result.grade) } : null,
      };
    });
    const byOutcome = outcome === "WITHDRAWN" ? mapped.filter((row) => row.withdrawn) : outcome === "FAIL" ? mapped.filter((row) => !row.withdrawn) : mapped;
    const rows = trainerId ? byOutcome.filter((row) => trainerFilterKey(row.trainer) === trainerId) : byOutcome;

    if (format === "xlsx") {
      // Company form order is chronological with sequential IDs.
      const chronological = [...rows].reverse();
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

    if (format === "csv") {
      const header = [
        "Attempt",
        "Trainee",
        "Trainer / المدرب",
        "National ID / Iqama",
        "Company",
        "Course",
        "Course section / قسم الدورة",
        "Scenario",
        "Reference",
        "Test link",
        "Source",
        "Score %",
        "Result",
        "Grade",
        "Critical error",
        "Started",
        "Submitted",
        "Duration (s)",
      ];
      const lines = rows.map((row) =>
        [
          row.refNumber,
          row.traineeName,
          row.trainer.id ? row.trainer.name : "Administration / الإدارة",
          row.nationalId ?? row.employeeId,
          row.companyName,
          row.courseName,
          row.scenario.code === "DEFENSIVE_DRIVING" ? "Defensive Driving / القيادة الوقائية" : "Fire Safety / سلامة الحرائق",
          row.scenario.title,
          row.scenario.refNumber,
          row.testLink?.refNumber ?? "",
          row.isPublic ? "TEST_LINK" : "STAFF",
          row.scorePercent ?? "",
          row.status === "WITHDRAWN" ? "WITHDRAWN / منسحب" : row.result?.grade === "TRAINING" ? "TRAINING" : row.passed ? "PASS" : "FAIL",
          row.result?.grade ?? "",
          row.criticalFail ? "YES" : "NO",
          row.startedAt?.toISOString() ?? "",
          row.submittedAt?.toISOString() ?? "",
          row.durationSec ?? "",
        ]
          .map(csvCell)
          .join(","),
      );
      const body = `\uFEFF${[header.map(csvCell).join(","), ...lines].join("\r\n")}`;
      return new Response(body, {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="gcc-lab-results-${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      }) as never;
    }

    const { skip, pageSize } = pageParams(request.url);
    return ok(trainerId ? rows.slice(skip, skip + pageSize) : rows);
  });
}
