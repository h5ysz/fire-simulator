import { handle, ok, requireUser } from "@/lib/api/http";
import { authorizeAttempt, ServiceError, submitSim3dQuestions } from "@/lib/simulations/service";
import { readSim3dBody, Sim3dValidationError } from "@/lib/simulations/sim3d-submit";

type Ctx = { params: Promise<{ id: string }> };

// Authenticated attempt 3D questions submission: answers graded server-side,
// re-scored server-side, one attempt.
export async function POST(request: Request, ctx: Ctx) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    const { id } = await ctx.params;
    await authorizeAttempt(id, auth.user);

    const body = await readSim3dBody(request).catch((error: unknown) => {
      if (error instanceof Sim3dValidationError) {
        throw new ServiceError(error.message, error.code, error.status);
      }
      throw error;
    });
    return ok(await submitSim3dQuestions(id, body));
  });
}
