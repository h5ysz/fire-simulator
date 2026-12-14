import { fail, handle, ok } from "@/lib/api/http";
import { requirePublicSession } from "@/lib/public/session";
import { authorizePublicAttempt, getResult } from "@/lib/simulations/service";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  return handle(async () => {
    const session = await requirePublicSession();
    const { id } = await ctx.params;
    await authorizePublicAttempt(id, session);
    const data = await getResult(id);
    if (!data.result) return fail("The attempt has not been submitted yet", 409, "NOT_SUBMITTED");
    return ok(data);
  });
}
