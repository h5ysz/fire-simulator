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

    // Grading mode / simulator weight: reject junk instead of
    // silently storing a different mode than the admin picked.
    if (typeof body === "object") {
      const record = body as Record<string, unknown>;
      if (
        "gradingMode" in record &&
        record.gradingMode !== "graded" &&
        record.gradingMode !== "training"
      ) {
        return fail("Grading mode must be graded or training / وضع التصحيح يجب أن يكون اختبارًا بدرجة أو تدريبًا", 400, "INVALID_GRADING_MODE");
      }
      if ("questionsPerAttempt" in record) {
        const count = record.questionsPerAttempt;
        if (typeof count !== "number" || !Number.isFinite(count) || count < 0 || count > 200) {
          return fail("Questions per attempt must be between 0 (all) and 200 / عدد الأسئلة لكل محاولة يجب أن يكون بين 0 (الكل) و200", 400, "INVALID_QUESTIONS_PER_ATTEMPT");
        }
      }
      if ("simulatorWeightPercent" in record) {
        const weight = record.simulatorWeightPercent;
        if (typeof weight !== "number" || !Number.isFinite(weight) || weight < 0 || weight > 100) {
          return fail("Simulator weight must be between 0 and 100 / نسبة المحاكي يجب أن تكون بين 0 و100", 400, "INVALID_SIMULATOR_WEIGHT");
        }
      }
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
        description: `Updated simulator defaults: pass ${defaults.passScore}%, ${defaults.maxAttempts} attempts, ${defaults.retakeCooldownHours}h cooldown, grading ${defaults.gradingMode}, simulator weight ${defaults.simulatorWeightPercent}%, questions ${defaults.questionsEnabled ? "on" : "off"}, welcome voice ${defaults.welcomeVoiceEnabled ? "on" : "off"} (${defaults.sim3dQuestions.length}, ${defaults.questionsPerAttempt === 0 ? "all" : defaults.questionsPerAttempt}/attempt)`,
      },
    });

    return ok({ defaults });
  });
}
