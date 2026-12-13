import { handle, ok } from "@/lib/api/http";
import { authorizePublicLink } from "@/lib/simulations/links";
import { getAttemptState } from "@/lib/simulations/service";

type Ctx = { params: Promise<{ token: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  return handle(async () => {
    const { token } = await ctx.params;
    const link = await authorizePublicLink(token);
    if (!link.attemptId) return ok({ linkStatus: link.status, attempt: null, state: null });
    const state = await getAttemptState(link.attemptId);
    return ok({ linkStatus: link.status, attemptId: link.attemptId, state });
  });
}
