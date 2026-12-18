import { handle, ok } from "@/lib/api/http";
import { requirePublicSession } from "@/lib/public/session";
import { authorizePublicAttempt, ServiceError, submitSim3dQuestions } from "@/lib/simulations/service";
import { readSim3dBody, Sim3dValidationError } from "@/lib/simulations/sim3d-submit";

type Ctx = { params: Promise<{ id: string }> };

// Public-room 3D questions submission: answers graded server-side, re-scored
// server-side, one attempt.
export async function POST(request: Request, ctx: Ctx) {
  return handle(async () => {
    const session = await requirePublicSession();
    const { id } = await ctx.params;
    await authorizePublicAttempt(id, session);

    const body = await readSim3dBody(request).catch((error: unknown) => {
      if (error instanceof Sim3dValidationError) {
        throw new ServiceError(error.message, error.code, error.status);
      }
      throw error;
    });
    const result = await submitSim3dQuestions(id, body);
    return ok({ ...result, resultUrl: `/simulate/result/${id}` });
  });
}
