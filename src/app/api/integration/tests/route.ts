import { fail, handle, ok } from "@/lib/api/http";
import {
  createTestLink,
  linkPath,
  resolveScenarioRef,
  verifyIntegrationKey,
} from "@/lib/simulations/links";

/**
 * External exam systems call this endpoint with their API key to mint a test
 * link. Example body:
 * {
 *   "scenario": "ELECTRICAL_TRANSFORMER_FIRE",      // code, SIM-… or id
 *   "traineeName": "…",
 *   "nationalId": "…",
 *   "companyName": "…",
 *   "city": "…",
 *   "email": "…",
 *   "courseName": "…",
 *   "expiresAt": "2026-12-31T23:59:59Z"
 * }
 * The response contains the unique URL to embed in the exam.
 */
export async function POST(request: Request) {
  return handle(async () => {
    const key = request.headers.get("x-api-key");
    const valid = await verifyIntegrationKey(key);
    if (!valid) return fail("Invalid integration key", 401, "UNAUTHORIZED");

    const body = (await request.json().catch(() => null)) as
      | {
          scenario?: string;
          scenarioId?: string;
          traineeName?: string;
          trainee?: {
            name?: string;
            fullName?: string;
            nationalId?: string;
            id?: string;
            company?: string;
            city?: string;
            email?: string;
            course?: string;
          };
          nationalId?: string;
          companyName?: string;
          city?: string;
          email?: string;
          courseName?: string;
          mode?: "TRAINING" | "ASSESSMENT";
          expiresAt?: string;
        }
      | null;
    if (!body) return fail("Invalid JSON body", 400, "BAD_REQUEST");

    const scenarioRef = body.scenarioId ?? body.scenario;
    if (!scenarioRef) return fail("scenario is required", 400, "SCENARIO_REQUIRED");

    const scenarioId = await resolveScenarioRef(scenarioRef);
    if (!scenarioId) {
      return fail("Unknown or unpublished scenario", 404, "SCENARIO_NOT_FOUND");
    }

    const link = await createTestLink(
      {
        scenarioId,
        traineeName: body.traineeName ?? body.trainee?.name ?? body.trainee?.fullName ?? "",
        nationalId: body.nationalId ?? body.trainee?.nationalId ?? body.trainee?.id ?? "",
        companyName: body.companyName ?? body.trainee?.company ?? null,
        city: body.city ?? body.trainee?.city ?? null,
        email: body.email ?? body.trainee?.email ?? null,
        courseName: body.courseName ?? body.trainee?.course ?? null,
        mode: body.mode,
        expiresAt: body.expiresAt,
      },
      { id: "integration", fullName: "External integration" },
    );

    const base =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || new URL(request.url).origin;

    return ok(
      {
        refNumber: link.refNumber,
        token: link.token,
        url: `${base}${linkPath(link.token)}`,
        path: linkPath(link.token),
        scenarioId,
        traineeName: link.traineeName,
        expiresAt: link.expiresAt,
      },
      { status: 201 },
    );
  });
}
