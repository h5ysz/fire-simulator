import { db } from "@/lib/db";
import { fail, handle, ok, requireUser } from "@/lib/api/http";
import { can } from "@/lib/auth/rbac";
import { authorizeAttempt, getAttemptState } from "@/lib/simulations/service";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    const { id } = await ctx.params;
    await authorizeAttempt(id, auth.user);
    const state = await getAttemptState(id);
    return ok(state);
  });
}

export async function DELETE(_request: Request, ctx: Ctx) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (!can(auth.user.role, "delete")) return fail("Administrator only", 403, "FORBIDDEN");

    const { id } = await ctx.params;
    const attempt = await authorizeAttempt(id, auth.user);

    // A consumed test link points at the attempt; remove it with the record.
    await db.$transaction([
      db.simulationTestLink.deleteMany({ where: { attemptId: id } }),
      db.simulationAttempt.delete({ where: { id } }),
    ]);

    await db.auditLog.create({
      data: {
        userId: auth.user.id,
        userName: auth.user.fullName,
        action: "DELETE",
        entity: "ATTEMPT",
        entityId: attempt.id,
        entityRef: attempt.refNumber,
        description: `Deleted test record ${attempt.refNumber}${attempt.traineeName ? ` for ${attempt.traineeName}` : ""}`,
      },
    });

    return ok({ id: attempt.id });
  });
}
