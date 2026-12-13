import { db } from "@/lib/db";
import { fail, handle, ok, requireUser } from "@/lib/api/http";
import { hashPassword } from "@/lib/auth/password";
import type { UserRole } from "@prisma/client";

// Trainees never get accounts; they enter through a test link only.
const ROLES: UserRole[] = ["ADMIN", "TRAINER", "REVIEWER"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET(request: Request) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "ADMIN") return fail("Administrator only", 403, "FORBIDDEN");

    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim();
    const role = searchParams.get("role");

    const users = await db.user.findMany({
      where: {
        ...(role && role !== "ALL" ? { role: role as UserRole } : {}),
        ...(q
          ? {
              OR: [
                { fullName: { contains: q } },
                { email: { contains: q } },
              ],
            }
          : {}),
      },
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
      orderBy: [{ role: "asc" }, { fullName: "asc" }],
      take: 500,
    });

    return ok(users);
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "ADMIN") return fail("Administrator only", 403, "FORBIDDEN");

    const body = (await request.json().catch(() => null)) as
      | { email?: string; fullName?: string; role?: string; password?: string; locale?: string }
      | null;
    if (!body) return fail("Invalid JSON body");

    const email = body.email?.trim().toLowerCase() ?? "";
    const fullName = body.fullName?.trim() ?? "";
    const role = (body.role ?? "TRAINEE") as UserRole;
    const password = body.password ?? "";
    const locale = body.locale === "en" ? "en" : "ar";

    if (!EMAIL.test(email)) return fail("Enter a valid email address", 422, "INVALID_EMAIL");
    if (fullName.length < 3) return fail("Full name is too short", 422, "INVALID_NAME");
    if (!ROLES.includes(role)) return fail("Unknown role", 422, "INVALID_ROLE");
    if (password.length < 8) return fail("Password must be at least 8 characters", 422, "WEAK_PASSWORD");

    const duplicate = await db.user.findUnique({ where: { email } });
    if (duplicate) return fail("An account with this email already exists", 409, "DUPLICATE_EMAIL");

    const user = await db.user.create({
      data: { email, fullName, role, locale, passwordHash: await hashPassword(password) },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        locale: true,
        isActive: true,
        createdAt: true,
      },
    });

    await db.auditLog.create({
      data: {
        userId: auth.user.id,
        userName: auth.user.fullName,
        action: "CREATE",
        entity: "USER",
        entityId: user.id,
        entityRef: user.email,
        description: `Created ${user.role} account for ${user.fullName}`,
      },
    });

    return ok(user, { status: 201 });
  });
}
