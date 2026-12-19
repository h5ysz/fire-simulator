import { db } from "@/lib/db";
import { fail, handle, ok, pageParams, requireUser } from "@/lib/api/http";
import { attemptOwnerWhere } from "@/lib/simulations/ownership-scope";
import { passedForFinalScore, gradeForFinalScore, readWithdrawnStatus, resultStatusFor } from "@/lib/simulations/grading";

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

    const where = {
      // Admin sees everyone; a trainer only their own trainees.
      ...(await attemptOwnerWhere(auth.user)),
      isPreview: false,
      status: { in: ["SUBMITTED", "GRADED"] as never[] },
      ...(scenarioId ? { scenarioId } : {}),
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
        nationalId: true, companyName: true, courseName: true, isPublic: true,
        mode: true, status: true, scorePercent: true, passed: true, answers: true,
        criticalFail: true, timedOut: true, startedAt: true, submittedAt: true,
        durationSec: true,
        scenario: { select: { id: true, refNumber: true, title: true, titleAr: true, category: true, passScore: true } },
        result: { select: { grade: true, scorePercent: true, passed: true, criticalFail: true } },
        testLink: { select: { refNumber: true } },
      },
      orderBy: { submittedAt: "desc" },
      ...(format === "csv" ? {} : { skip: pageParams(request.url).skip, take: pageParams(request.url).pageSize }),
    });

    const mapped = rawRows.map(({ answers, ...row }) => {
      const withdrawn = readWithdrawnStatus(answers);
      const passed = withdrawn ? false : passedForFinalScore(row.scorePercent, row.passed, row.result?.grade);
      return {
      ...row,
      withdrawn,
      status: resultStatusFor({ passed, grade: row.result?.grade, withdrawn }),
      passed,
      result: row.result ? { ...row.result, passed: withdrawn ? false : passedForFinalScore(row.scorePercent ?? row.result.scorePercent, row.result.passed, row.result.grade) ?? row.result.passed, grade: gradeForFinalScore(row.scorePercent ?? row.result.scorePercent, row.result.grade) } : null,
      };
    });
    const rows = outcome === "WITHDRAWN" ? mapped.filter((row) => row.withdrawn) : outcome === "FAIL" ? mapped.filter((row) => !row.withdrawn) : mapped;

    if (format === "csv") {
      const header = [
        "Attempt",
        "Trainee",
        "National ID / Iqama",
        "Company",
        "Course",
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
          row.nationalId ?? row.employeeId,
          row.companyName,
          row.courseName,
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

    return ok(rows);
  });
}
