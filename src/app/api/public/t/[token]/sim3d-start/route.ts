import { fail, handle, ok } from "@/lib/api/http";
import { authorizePublicLink } from "@/lib/simulations/links";
import { claimSim3dStart } from "@/lib/simulations/service";

type Ctx = { params: Promise<{ token: string }> };

// Claims the one start of the 3D assessment: the first mount wins, a
// refresh/reopen/second tab is told the attempt already started and
// never receives a fresh scene.
export async function POST(_request: Request, ctx: Ctx) {
  return handle(async () => {
    const { token } = await ctx.params;
    const link = await authorizePublicLink(token);
    if (!link.attemptId) return fail("Start the test first", 409, "NOT_STARTED");
    return ok(await claimSim3dStart(link.attemptId));
  });
}
