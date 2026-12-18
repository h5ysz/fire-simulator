import { db } from "@/lib/db";
import { fail, handle, ok, requireUser } from "@/lib/api/http";
import {
  DEFAULT_SIMULATOR_SETTINGS,
  loadSimulatorDefaults,
  saveSimulatorDefaults,
} from "@/lib/simulations/settings";
import { validateSim3dQuestionBank } from "@/lib/simulations/sim3d-questions";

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

    // Reject a malformed question bank outright — never store junk.
    if (typeof body === "object" && "sim3dQuestions" in body) {
      const bank = validateSim3dQuestionBank(
        (body as Record<string, unknown>).sim3dQuestions,
      );
      if (!bank.ok) {
        return fail(
          bank.errors.map((e) => `${e.en} / ${e.ar}`).join(" "),
          400,
          "INVALID_QUESTION_BANK",
        );
      }
      (body as Record<string, unknown>).sim3dQuestions = bank.questions;
    }

    const defaults = await saveSimulatorDefaults(body, auth.user.id);

    await db.auditLog.create({
      data: {
        userId: auth.user.id,
        userName: auth.user.fullName,
        action: "UPDATE",
        entity: "SETTINGS",
        entityId: "simulator.defaults",
        entityRef: "simulator.defaults",
        description: `Updated simulator defaults: pass ${defaults.passScore}%, ${defaults.maxAttempts} attempts, ${defaults.retakeCooldownHours}h cooldown, questions ${defaults.questionsEnabled ? "on" : "off"} (${defaults.sim3dQuestions.length})`,
      },
    });

    return ok({ defaults });
  });
}
