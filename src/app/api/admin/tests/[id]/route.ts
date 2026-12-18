import { fail, handle, ok, requireUser } from "@/lib/api/http";
import { deleteTestLink, revokeTestLink } from "@/lib/simulations/links";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, ctx: Ctx) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "ADMIN" && auth.user.role !== "TRAINER") return fail("Trainers and administrator only", 403, "FORBIDDEN");

    const { id } = await ctx.params;
    const body = (await request.json().catch(() => ({}))) as { action?: string } | null;
    if (body?.action !== "revoke") return fail("Unsupported action", 400, "BAD_ACTION");

    const link = await revokeTestLink(id, { id: auth.user.id, fullName: auth.user.fullName, role: auth.user.role });
    return ok({ id: link.id, status: "REVOKED" });
  });
}

export async function DELETE(_request: Request, ctx: Ctx) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "ADMIN" && auth.user.role !== "TRAINER") return fail("Trainers and administrator only", 403, "FORBIDDEN");

    const { id } = await ctx.params;
    await deleteTestLink(id, { id: auth.user.id, fullName: auth.user.fullName, role: auth.user.role });
    return ok({ id, deleted: true });
  });
}
