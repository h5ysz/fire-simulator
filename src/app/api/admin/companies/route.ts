import { db } from "@/lib/db";
import { fail, handle, ok, requireUser } from "@/lib/api/http";
import { nextRefNumber } from "@/lib/api/ref-number";

export async function GET() {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "ADMIN") return fail("Administrator only", 403, "FORBIDDEN");

    const companies = await db.company.findMany({
      include: { _count: { select: { trainees: true, assignments: true } } },
      orderBy: { name: "asc" },
      take: 300,
    });
    return ok(companies);
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "ADMIN") return fail("Administrator only", 403, "FORBIDDEN");

    const body = (await request.json().catch(() => null)) as
      | { name?: string; nameAr?: string; contact?: string; email?: string; phone?: string }
      | null;
    if (!body) return fail("Invalid JSON body");

    const name = body.name?.trim() ?? "";
    if (name.length < 2) return fail("Company name is required", 422, "INVALID_NAME");

    const company = await db.company.create({
      data: {
        refNumber: await nextRefNumber("COMPANY"),
        name,
        nameAr: body.nameAr?.trim() || null,
        contact: body.contact?.trim() || null,
        email: body.email?.trim().toLowerCase() || null,
        phone: body.phone?.trim() || null,
      },
      include: { _count: { select: { trainees: true, assignments: true } } },
    });

    await db.auditLog.create({
      data: {
        userId: auth.user.id,
        userName: auth.user.fullName,
        action: "CREATE",
        entity: "COMPANY",
        entityId: company.id,
        entityRef: company.refNumber,
        description: `Created company ${company.name}`,
      },
    });

    return ok(company, { status: 201 });
  });
}
