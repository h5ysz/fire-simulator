import { handle, ok, requireUser } from "@/lib/api/http";
import { authorizeAttempt, claimSim3dStart } from "@/lib/simulations/service";

type Ctx = { params: Promise<{ id: string }> };

// { peek: true } = entry-card mount (no claim); otherwise the Start
// press claims the one start (see claimSim3dStart).
export async function POST(request: Request, ctx: Ctx) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    const { id } = await ctx.params;
    await authorizeAttempt(id, auth.user);
    const body = (await request.json().catch(() => null)) as { peek?: unknown } | null;
    return ok(await claimSim3dStart(id, { peek: body?.peek === true }));
  });
}
