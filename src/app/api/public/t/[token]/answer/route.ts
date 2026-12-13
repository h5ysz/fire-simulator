import { fail, handle, ok } from "@/lib/api/http";
import { authorizePublicLink } from "@/lib/simulations/links";
import { submitDecision } from "@/lib/simulations/service";

type Ctx = { params: Promise<{ token: string }> };

export async function POST(request: Request, ctx: Ctx) {
  return handle(async () => {
    const { token } = await ctx.params;
    const link = await authorizePublicLink(token);
    if (!link.attemptId) return fail("Start the test first", 409, "NOT_STARTED");

    const body = (await request.json().catch(() => ({}))) as
      | { questionId?: string; answerIds?: string[]; advance?: boolean }
      | null;

    const result = await submitDecision(link.attemptId, {
      questionId: body?.questionId,
      answerIds: body?.answerIds,
      advance: body?.advance,
    });

    return ok(result);
  });
}
