import { fail, handle, ok } from "@/lib/api/http";
import { authorizePublicLink } from "@/lib/simulations/links";
import { ServiceError, submitSim3dAttempt } from "@/lib/simulations/service";
import { readSim3dBody, Sim3dValidationError } from "@/lib/simulations/sim3d-submit";

type Ctx = { params: Promise<{ token: string }> };

// Trainee 3D simulator submission: event log only, re-scored server-side,
// one attempt (a repeat submit returns the stored result).
export async function POST(request: Request, ctx: Ctx) {
  return handle(async () => {
    const { token } = await ctx.params;
    const link = await authorizePublicLink(token);
    if (!link.attemptId) return fail("Start the test first", 409, "NOT_STARTED");

    const body = await readSim3dBody(request).catch((error: unknown) => {
      if (error instanceof Sim3dValidationError) {
        throw new ServiceError(error.message, error.code, error.status);
      }
      throw error;
    });
    const result = await submitSim3dAttempt(link.attemptId, body);
    return ok({ ...result, resultUrl: `/t/${token}/result` });
  });
}
