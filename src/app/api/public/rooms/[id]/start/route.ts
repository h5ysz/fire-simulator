import { handle, ok } from "@/lib/api/http";
import { requirePublicSession } from "@/lib/public/session";
import { startPublicRoomAttempt } from "@/lib/simulations/service";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: Request, ctx: Ctx) {
  return handle(async () => {
    const session = await requirePublicSession();
    const { id } = await ctx.params;
    const body = (await request.json().catch(() => ({}))) as { scenarioId?: string | null } | null;
    const { attempt, room, resumed } = await startPublicRoomAttempt({
      session,
      roomId: id,
      scenarioId: body?.scenarioId ?? null,
    });
    return ok({
      attemptId: attempt.id,
      refNumber: attempt.refNumber,
      roomCode: room.code,
      resumed,
      runUrl: `/simulate/run/${attempt.id}`,
    });
  });
}
