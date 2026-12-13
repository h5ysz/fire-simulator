import { fail, handle, ok } from "@/lib/api/http";
import { authorizePublicLink } from "@/lib/simulations/links";
import { finishAttempt } from "@/lib/simulations/service";

type Ctx = { params: Promise<{ token: string }> };

export async function POST(_request: Request, ctx: Ctx) {
  return handle(async () => {
    const { token } = await ctx.params;
    const link = await authorizePublicLink(token);
    if (!link.attemptId) return fail("Start the test first", 409, "NOT_STARTED");
    const result = await finishAttempt(link.attemptId);
    return ok({ ...result, resultUrl: `/t/${token}/result` });
  });
}
