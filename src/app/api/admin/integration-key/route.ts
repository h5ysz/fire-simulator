import { fail, handle, ok, requireUser } from "@/lib/api/http";
import { getIntegrationKey, rotateIntegrationKey } from "@/lib/simulations/links";
import { db } from "@/lib/db";

export async function GET() {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "ADMIN") return fail("Administrator only", 403, "FORBIDDEN");

    const key = await getIntegrationKey();
    return ok({ key });
  });
}

export async function POST() {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "ADMIN") return fail("Administrator only", 403, "FORBIDDEN");

    const key = await rotateIntegrationKey(auth.user.id);
    await db.auditLog.create({
      data: {
        userId: auth.user.id,
        userName: auth.user.fullName,
        action: "UPDATE",
        entity: "SETTINGS",
        entityId: "integration.apiKey",
        entityRef: "integration.apiKey",
        description: "Rotated the integration API key",
        descriptionAr: "دوّر مفتاح تكامل الأنظمة الخارجية",
      },
    });
    return ok({ key });
  });
}
