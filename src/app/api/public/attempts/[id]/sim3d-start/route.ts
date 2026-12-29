import { handle, ok } from "@/lib/api/http";
import { requirePublicSession } from "@/lib/public/session";
import { authorizePublicAttempt, claimSim3dStart } from "@/lib/simulations/service";

type Ctx = { params: Promise<{ id: string }> };

// { peek: true } = entry-card mount (no claim); otherwise the Start
// press claims the one start (see claimSim3dStart).
export async function POST(request: Request, ctx: Ctx) {
  return handle(async () => {
    const session = await requirePublicSession();
    const { id } = await ctx.params;
    await authorizePublicAttempt(id, session);
    const body = (await request.json().catch(() => null)) as { peek?: unknown } | null;
    return ok(await claimSim3dStart(id, { peek: body?.peek === true }));
  });
}
