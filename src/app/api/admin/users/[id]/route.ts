import { db } from "@/lib/db";
import { fail, handle, ok, requireUser } from "@/lib/api/http";
import { hashPassword } from "@/lib/auth/password";
import type { UserRole } from "@prisma/client";

// Trainees never get accounts; they enter through a test link only.
const ROLES: UserRole[] = ["ADMIN", "TRAINER", "REVIEWER"];

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, ctx: Ctx) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "ADMIN") return fail("Administrator only", 403, "FORBIDDEN");

    const { id } = await ctx.params;
    const target = await db.user.findUnique({ where: { id } });
    if (!target) return fail("User not found", 404, "NOT_FOUND");

    const body = (await request.json().catch(() => null)) as
      | { fullName?: string; role?: string; isActive?: boolean; locale?: string; password?: string }
      | null;
    if (!body) return fail("Invalid JSON body");

    const data: Record<string, unknown> = {};

    if (body.fullName !== undefined) {
      const fullName = body.fullName.trim();
      if (fullName.length < 3) return fail("Full name is too short", 422, "INVALID_NAME");
      data.fullName = fullName;
    }
    if (body.role !== undefined) {
      if (!ROLES.includes(body.role as UserRole)) return fail("Unknown role", 422, "INVALID_ROLE");
      data.role = body.role as UserRole;
    }
    if (body.locale !== undefined) data.locale = body.locale === "en" ? "en" : "ar";
    if (body.password !== undefined && body.password !== "") {
      if (body.password.length < 8) return fail("Password must be at least 8 characters", 422, "WEAK_PASSWORD");
      data.passwordHash = await hashPassword(body.password);
    }
    if (body.isActive !== undefined) data.isActive = Boolean(body.isActive);

    // Never lock the simulator out of its last active administrator.
    const losesAdmin =
      target.role === "ADMIN" &&
      ((data.role !== undefined && data.role !== "ADMIN") || data.isActive === false);
    if (losesAdmin) {
      const otherAdmins = await db.user.count({
        where: { role: "ADMIN", isActive: true, id: { not: target.id } },
      });
      if (otherAdmins === 0) {
        return fail("At least one active administrator must remain", 409, "LAST_ADMIN");
      }
    }

    const updated = await db.user.update({
      where: { id },
      data,
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        locale: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });

    await db.auditLog.create({
      data: {
        userId: auth.user.id,
        userName: auth.user.fullName,
        action: "UPDATE",
        entity: "USER",
        entityId: target.id,
        entityRef: target.email,
        description: `Updated account ${target.email}`,
        reason: body.password ? "Password reset" : null,
      },
    });

    return ok(updated);
  });
}
