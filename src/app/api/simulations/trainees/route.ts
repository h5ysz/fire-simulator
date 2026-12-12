import { db } from "@/lib/db";
import { fail, handle, ok, requireUser } from "@/lib/api/http";

export async function GET() {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role === "TRAINEE") return fail("Staff only", 403, "FORBIDDEN");

    const trainees = await db.trainee.findMany({
      where: { isActive: true },
      include: { company: { select: { id: true, name: true, nameAr: true } } },
      orderBy: { fullName: "asc" },
      take: 300,
    });
    return ok(trainees);
  });
}
