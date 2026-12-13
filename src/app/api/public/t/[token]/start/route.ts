import { handle, ok } from "@/lib/api/http";
import { startPublicAttempt } from "@/lib/simulations/links";

type Ctx = { params: Promise<{ token: string }> };

export async function POST(_request: Request, ctx: Ctx) {
  return handle(async () => {
    const { token } = await ctx.params;
    const { attempt, resumed } = await startPublicAttempt(token);
    return ok({
      attemptId: attempt.id,
      refNumber: attempt.refNumber,
      resumed,
      status: attempt.status,
      runUrl: `/t/${token}/run`,
      resultUrl: `/t/${token}/result`,
    });
  });
}
