import { handle, ok, requireUser } from "@/lib/api/http";
import { authorizeAttempt, claimSim3dStart } from "@/lib/simulations/service";

type Ctx = { params: Promise<{ id: string }> };

// Claims the one start of the 3D assessment (see claimSim3dStart).
export async function POST(_request: Request, ctx: Ctx) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    const { id } = await ctx.params;
    await authorizeAttempt(id, auth.user);
    return ok(await claimSim3dStart(id));
  });
}
