import { handle, ok } from "@/lib/api/http";
import { requirePublicSession } from "@/lib/public/session";
import { authorizePublicAttempt, claimSim3dStart } from "@/lib/simulations/service";

type Ctx = { params: Promise<{ id: string }> };

// Claims the one start of the 3D assessment (see claimSim3dStart).
export async function POST(_request: Request, ctx: Ctx) {
  return handle(async () => {
    const session = await requirePublicSession();
    const { id } = await ctx.params;
    await authorizePublicAttempt(id, session);
    return ok(await claimSim3dStart(id));
  });
}
