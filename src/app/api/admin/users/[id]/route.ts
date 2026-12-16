import { db } from "@/lib/db";
import { fail, handle, ok, requireUser } from "@/lib/api/http";
import { hashPassword } from "@/lib/auth/password";
import type { UserRole } from "@prisma/client";

// Trainees never get accounts; they enter through a test link only.
const ROLES: UserRole[] = ["ADMIN", "TRAINER", "REVIEWER"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
      | { email?: string; fullName?: string; role?: string; isActive?: boolean; locale?: string; password?: string }
      | null;
    if (!body) return fail("Invalid JSON body");

    const data: Record<string, unknown> = {};

    if (body.email !== undefined) {
      const email = body.email.trim().toLowerCase();
      if (!EMAIL.test(email)) return fail("Enter a valid email address", 422, "INVALID_EMAIL");
      if (email !== target.email.toLowerCase()) {
        const duplicate = await db.user.findUnique({ where: { email } });
        if (duplicate && duplicate.id !== target.id) {
          return fail("An account with this email already exists", 409, "DUPLICATE_EMAIL");
        }
      }
      data.email = email;
    }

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

    const emailChanged = typeof data.email === "string" && data.email !== target.email;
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
        description: emailChanged
          ? `Updated email for account ${target.email} to ${String(data.email)}`
          : `Updated account ${target.email}`,
        reason: body.password ? "Password reset" : emailChanged ? "Email address updated" : null,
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
    if (id === auth.user.id) {
      return fail("You cannot delete your own account", 409, "SELF_DELETE");
    }

    const target = await db.user.findUnique({ where: { id } });
    if (!target) return fail("User not found", 404, "NOT_FOUND");

    // Never lock the simulator out of its last active administrator.
    if (target.role === "ADMIN" && target.isActive) {
      const otherAdmins = await db.user.count({
        where: { role: "ADMIN", isActive: true, id: { not: target.id } },
      });
      if (otherAdmins === 0) {
        return fail("At least one active administrator must remain", 409, "LAST_ADMIN");
      }
    }

    await db.user.delete({ where: { id } });

    await db.auditLog.create({
      data: {
        userId: auth.user.id,
        userName: auth.user.fullName,
        action: "DELETE",
        entity: "USER",
        entityId: target.id,
        entityRef: target.email,
        description: `Deleted account ${target.email} (${target.role})`,
      },
    });

    return ok({ id: target.id });
  });
}
