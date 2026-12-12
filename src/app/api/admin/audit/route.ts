import { db } from "@/lib/db";
import { fail, handle, ok, requireUser } from "@/lib/api/http";

export async function GET(request: Request) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "ADMIN") return fail("Administrator only", 403, "FORBIDDEN");

    const { searchParams } = new URL(request.url);
    const entity = searchParams.get("entity");
    const limit = Math.min(300, Math.max(1, Number(searchParams.get("limit") ?? 120) || 120));

    const logs = await db.auditLog.findMany({
      where: entity && entity !== "ALL" ? { entity } : undefined,
      orderBy: { createdAt: "desc" },
      take: limit,
    });
    return ok(logs);
  });
}
