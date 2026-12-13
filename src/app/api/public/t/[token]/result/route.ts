import { fail, handle, ok } from "@/lib/api/http";
import { authorizePublicLink } from "@/lib/simulations/links";
import { getResult } from "@/lib/simulations/service";

type Ctx = { params: Promise<{ token: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  return handle(async () => {
    const { token } = await ctx.params;
    const link = await authorizePublicLink(token);
    if (!link.attemptId) return fail("Start the test first", 409, "NOT_STARTED");
    const data = await getResult(link.attemptId);
    if (!data.result) return fail("The attempt has not been submitted yet", 409, "NOT_SUBMITTED");
    return ok(data);
  });
}
