import { handle, ok } from "@/lib/api/http";
import { requirePublicSession } from "@/lib/public/session";
import { authorizePublicAttempt, submitDecision } from "@/lib/simulations/service";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: Request, ctx: Ctx) {
  return handle(async () => {
    const session = await requirePublicSession();
    const { id } = await ctx.params;
    await authorizePublicAttempt(id, session);

    const body = (await request.json().catch(() => ({}))) as
      | { questionId?: string; answerIds?: string[]; advance?: boolean }
      | null;
    return ok(
      await submitDecision(id, {
        questionId: body?.questionId,
        answerIds: body?.answerIds,
        advance: body?.advance,
      }),
    );
  });
}
