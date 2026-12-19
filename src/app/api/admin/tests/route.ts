import { fail, handle, ok, requireUser } from "@/lib/api/http";
import { createTestLink, linkPath, listTestLinks } from "@/lib/simulations/links";
import { passedForFinalScore, readWithdrawnStatus, resultStatusFor } from "@/lib/simulations/grading";

function publicUrl(request: Request, token: string) {
  const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || new URL(request.url).origin;
  return `${base}${linkPath(token)}`;
}

export async function GET(request: Request) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "ADMIN" && auth.user.role !== "TRAINER") return fail("Trainers and administrator only", 403, "FORBIDDEN");

    const { searchParams } = new URL(request.url);
    const rows = await listTestLinks({
      q: searchParams.get("q")?.trim() || undefined,
      status: searchParams.get("status") || undefined,
      scenarioId: searchParams.get("scenarioId") || undefined,
      take: Number(searchParams.get("take") ?? 100) || 100,
    }, auth.user);

    return ok(
      rows.map((row) => ({
        id: row.id,
        refNumber: row.refNumber,
        token: row.token,
        url: publicUrl(request, row.token),
        status: row.effectiveStatus,
        storedStatus: row.status,
        traineeName: row.traineeName,
        nationalId: row.nationalId,
        companyName: row.companyName,
        city: row.city,
        email: row.email,
        courseName: row.courseName,
        mode: row.mode,
        expiresAt: row.expiresAt,
        createdAt: row.createdAt,
        scenario: row.scenario,
        attempt: row.attempt ? (() => { const { answers, ...rest } = row.attempt; const withdrawn = readWithdrawnStatus(answers); const passed = withdrawn ? false : passedForFinalScore(rest.scorePercent, rest.passed); return { ...rest, withdrawn, status: resultStatusFor({ passed, withdrawn }), passed }; })() : row.attempt,
      })),
    );
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "ADMIN" && auth.user.role !== "TRAINER") return fail("Trainers and administrator only", 403, "FORBIDDEN");

    const body = (await request.json().catch(() => null)) as
      | {
          scenarioId?: string;
          traineeName?: string;
          nationalId?: string;
          companyName?: string;
          city?: string;
          email?: string;
          courseName?: string;
          mode?: "TRAINING" | "ASSESSMENT";
          expiresAt?: string;
        }
      | null;
    if (!body) return fail("Invalid JSON body");
    if (!body.scenarioId) return fail("Choose a scenario", 400, "SCENARIO_REQUIRED");

    const link = await createTestLink(
      {
        scenarioId: body.scenarioId,
        traineeName: body.traineeName ?? "",
        nationalId: body.nationalId ?? "",
        companyName: body.companyName ?? null,
        city: body.city ?? null,
        email: body.email ?? null,
        courseName: body.courseName ?? null,
        mode: body.mode,
        expiresAt: body.expiresAt,
      },
      { id: auth.user.id, fullName: auth.user.fullName, role: auth.user.role },
    );

    return ok(
      {
        id: link.id,
        refNumber: link.refNumber,
        token: link.token,
        url: publicUrl(request, link.token),
        path: linkPath(link.token),
        status: link.status,
        traineeName: link.traineeName,
        nationalId: link.nationalId,
      },
      { status: 201 },
    );
  });
}
