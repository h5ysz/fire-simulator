import { handle, ok } from "@/lib/api/http";
import { requirePublicSession } from "@/lib/public/session";
import { authorizePublicAttempt, getAttemptState } from "@/lib/simulations/service";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  return handle(async () => {
    const session = await requirePublicSession();
    const { id } = await ctx.params;
    await authorizePublicAttempt(id, session);
    return ok(await getAttemptState(id));
  });
}
