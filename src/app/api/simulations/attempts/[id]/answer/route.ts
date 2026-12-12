import { handle, ok, requireUser } from "@/lib/api/http";
import { authorizeAttempt, submitDecision } from "@/lib/simulations/service";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: Request, ctx: Ctx) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    const { id } = await ctx.params;
    await authorizeAttempt(id, auth.user);

    const body = (await request.json().catch(() => ({}))) as
      | { questionId?: string; answerIds?: string[]; advance?: boolean }
      | null;

    const result = await submitDecision(id, {
      questionId: body?.questionId,
      answerIds: body?.answerIds,
      advance: body?.advance,
    });

    return ok(result);
  });
}
