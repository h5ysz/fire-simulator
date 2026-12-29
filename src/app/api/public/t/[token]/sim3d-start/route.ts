import { fail, handle, ok } from "@/lib/api/http";
import { authorizePublicLink } from "@/lib/simulations/links";
import { claimSim3dStart } from "@/lib/simulations/service";

type Ctx = { params: Promise<{ token: string }> };

// { peek: true } = entry-card mount: report state, claim nothing.
// Otherwise this is the «بدء الاختبار / Start test» press: it claims
// the one start; a refresh after Start is told already-started and
// never receives a fresh scene.
export async function POST(request: Request, ctx: Ctx) {
  return handle(async () => {
    const { token } = await ctx.params;
    const link = await authorizePublicLink(token);
    if (!link.attemptId) return fail("Start the test first", 409, "NOT_STARTED");
    const body = (await request.json().catch(() => null)) as { peek?: unknown } | null;
    return ok(await claimSim3dStart(link.attemptId, { peek: body?.peek === true }));
  });
}
