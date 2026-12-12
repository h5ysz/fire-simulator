import { handle, ok, requireUser } from "@/lib/api/http";
import { authorizeAttempt, getAttemptState } from "@/lib/simulations/service";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    const { id } = await ctx.params;
    await authorizeAttempt(id, auth.user);
    const state = await getAttemptState(id);
    return ok(state);
  });
}
