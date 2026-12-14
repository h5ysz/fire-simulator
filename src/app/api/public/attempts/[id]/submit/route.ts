import { handle, ok } from "@/lib/api/http";
import { requirePublicSession } from "@/lib/public/session";
import { authorizePublicAttempt, finishAttempt, getAttemptState } from "@/lib/simulations/service";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_request: Request, ctx: Ctx) {
  return handle(async () => {
    const session = await requirePublicSession();
    const { id } = await ctx.params;
    await authorizePublicAttempt(id, session);

    const { resultId } = await finishAttempt(id);
    return ok({ resultId, state: await getAttemptState(id), resultUrl: `/simulate/result/${id}` });
  });
}
