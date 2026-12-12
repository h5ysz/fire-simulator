import { db } from "@/lib/db";
import { fail, handle, ok, requireUser } from "@/lib/api/http";
import {
  DEFAULT_SIMULATOR_SETTINGS,
  loadSimulatorDefaults,
  saveSimulatorDefaults,
} from "@/lib/simulations/settings";

export async function GET() {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "ADMIN") return fail("Administrator only", 403, "FORBIDDEN");

    const [defaults, row] = await Promise.all([
      loadSimulatorDefaults(),
      db.systemSetting.findUnique({ where: { key: "simulator.defaults" } }),
    ]);

    return ok({
      defaults,
      factoryDefaults: DEFAULT_SIMULATOR_SETTINGS,
      updatedAt: row?.updatedAt ?? null,
    });
  });
}

export async function PUT(request: Request) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "ADMIN") return fail("Administrator only", 403, "FORBIDDEN");

    const body = await request.json().catch(() => null);
    if (!body) return fail("Invalid JSON body");

    const defaults = await saveSimulatorDefaults(body, auth.user.id);

    await db.auditLog.create({
      data: {
        userId: auth.user.id,
        userName: auth.user.fullName,
        action: "UPDATE",
        entity: "SETTINGS",
        entityId: "simulator.defaults",
        entityRef: "simulator.defaults",
        description: `Updated simulator defaults: pass ${defaults.passScore}%, ${defaults.maxAttempts} attempts, ${defaults.retakeCooldownHours}h cooldown`,
      },
    });

    return ok({ defaults });
  });
}
