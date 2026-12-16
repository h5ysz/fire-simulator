import { db } from "@/lib/db";
import { fail, handle, ok, requireUser } from "@/lib/api/http";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, ctx: Ctx) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "ADMIN") return fail("Administrator only", 403, "FORBIDDEN");

    const { id } = await ctx.params;
    const target = await db.trainee.findUnique({ where: { id } });
    if (!target) return fail("Trainee not found", 404, "NOT_FOUND");

    const body = (await request.json().catch(() => null)) as
      | {
          fullName?: string;
          fullNameAr?: string;
          email?: string | null;
          phone?: string | null;
          companyId?: string | null;
          isActive?: boolean;
        }
      | null;
    if (!body) return fail("Invalid JSON body");

    const data: Record<string, unknown> = {};
    if (body.fullName !== undefined) {
      const fullName = body.fullName.trim();
      if (fullName.length < 3) return fail("Full name is too short", 422, "INVALID_NAME");
      data.fullName = fullName;
    }
    if (body.fullNameAr !== undefined) data.fullNameAr = body.fullNameAr?.trim() || null;
    if (body.email !== undefined) {
      const email = body.email?.trim().toLowerCase() || null;
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return fail("Enter a valid email address", 422, "INVALID_EMAIL");
      }
      data.email = email;
    }
    if (body.phone !== undefined) data.phone = body.phone?.trim() || null;
    if (body.companyId !== undefined) data.companyId = body.companyId?.trim() || null;
    if (body.isActive !== undefined) data.isActive = Boolean(body.isActive);

    const updated = await db.trainee.update({
      where: { id },
      data,
      include: { company: { select: { id: true, name: true, nameAr: true } } },
    });

    await db.auditLog.create({
      data: {
        userId: auth.user.id,
        userName: auth.user.fullName,
        action: "UPDATE",
        entity: "TRAINEE",
        entityId: target.id,
        entityRef: target.employeeId,
        description: `Updated trainee ${target.fullName} (${target.employeeId})`,
      },
    });

    return ok(updated);
  });
}

export async function DELETE(_request: Request, ctx: Ctx) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "ADMIN") return fail("Administrator only", 403, "FORBIDDEN");

    const { id } = await ctx.params;
    const target = await db.trainee.findUnique({ where: { id } });
    if (!target) return fail("Trainee not found", 404, "NOT_FOUND");

    // Attempts keep a required link to their trainee, so they must be removed
    // from the results page first. Assignments cascade automatically.
    const attempts = await db.simulationAttempt.count({ where: { traineeId: id } });
    if (attempts > 0) {
      return fail(
        `This trainee has ${attempts} test record(s). Delete those records from Results first.`,
        409,
        "HAS_ATTEMPTS",
      );
    }

    await db.trainee.delete({ where: { id } });

    await db.auditLog.create({
      data: {
        userId: auth.user.id,
        userName: auth.user.fullName,
        action: "DELETE",
        entity: "TRAINEE",
        entityId: target.id,
        entityRef: target.employeeId,
        description: `Deleted trainee ${target.fullName} (${target.employeeId})`,
      },
    });

    return ok({ id: target.id });
  });
}
