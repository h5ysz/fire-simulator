import { db } from "@/lib/db";
import { fail, handle, ok, requireUser } from "@/lib/api/http";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET(request: Request) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "ADMIN") return fail("Administrator only", 403, "FORBIDDEN");

    const q = new URL(request.url).searchParams.get("q")?.trim();
    const trainees = await db.trainee.findMany({
      where: q
        ? {
            OR: [
              { fullName: { contains: q } },
              { employeeId: { contains: q } },
              { email: { contains: q } },
            ],
          }
        : undefined,
      include: { company: { select: { id: true, name: true, nameAr: true } } },
      orderBy: [{ isActive: "desc" }, { fullName: "asc" }],
      take: 500,
    });
    return ok(trainees);
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "ADMIN") return fail("Administrator only", 403, "FORBIDDEN");

    const body = (await request.json().catch(() => null)) as
      | {
          employeeId?: string;
          fullName?: string;
          fullNameAr?: string;
          email?: string;
          phone?: string;
          companyId?: string;
        }
      | null;
    if (!body) return fail("Invalid JSON body");

    const employeeId = body.employeeId?.trim() ?? "";
    const fullName = body.fullName?.trim() ?? "";
    const email = body.email?.trim().toLowerCase() || null;
    if (!employeeId) return fail("Employee ID is required", 422, "INVALID_EMPLOYEE_ID");
    if (fullName.length < 3) return fail("Full name is too short", 422, "INVALID_NAME");
    if (email && !EMAIL.test(email)) return fail("Enter a valid email address", 422, "INVALID_EMAIL");

    const companyId = body.companyId?.trim() || null;
    if (companyId) {
      const company = await db.company.findUnique({ where: { id: companyId } });
      if (!company) return fail("Company not found", 404, "NOT_FOUND");
    }

    const duplicate = await db.trainee.findFirst({ where: { employeeId, companyId } });
    if (duplicate) return fail("This employee ID already exists in the company", 409, "DUPLICATE_EMPLOYEE");

    const trainee = await db.trainee.create({
      data: {
        employeeId,
        fullName,
        fullNameAr: body.fullNameAr?.trim() || null,
        email,
        phone: body.phone?.trim() || null,
        companyId,
      },
      include: { company: { select: { id: true, name: true, nameAr: true } } },
    });

    await db.auditLog.create({
      data: {
        userId: auth.user.id,
        userName: auth.user.fullName,
        action: "CREATE",
        entity: "TRAINEE",
        entityId: trainee.id,
        entityRef: trainee.employeeId,
        description: `Created trainee ${trainee.fullName} (${trainee.employeeId})`,
      },
    });

    return ok(trainee, { status: 201 });
  });
}
