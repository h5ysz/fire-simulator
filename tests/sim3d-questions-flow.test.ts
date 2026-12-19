import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  getSim3dQuestions,
  missingSim3dQuestionAnswers,
} from "@/lib/simulations/sim3d-questions";

// Course-day flow (2026-12-19): simulator → CLEAR «متابعة إلى الأسئلة»
// transition → answer ALL questions → «إرسال الإجابات» → final result.
// Exit must never bypass unanswered questions.
const runner = readFileSync("src/components/sim3d/sim3d-runner.tsx", "utf8");
const service = readFileSync("src/lib/simulations/service.ts", "utf8");
const seed = readFileSync("prisma/seed.ts", "utf8");

describe("all questions must be answered before submit", () => {
  const bank = getSim3dQuestions("KITCHEN_OIL_FIRE");
  const full = Object.fromEntries(bank.map((q) => [q.id, q.correctId]));

  it("accepts a complete valid submission", () => {
    expect(missingSim3dQuestionAnswers(full, bank)).toEqual([]);
  });

  it("rejects empty, partial and invalid-option submissions", () => {
    expect(missingSim3dQuestionAnswers({}, bank)).toHaveLength(bank.length);
    expect(missingSim3dQuestionAnswers(null, bank)).toHaveLength(bank.length);
    const partial = { ...full };
    delete partial[bank[0].id];
    expect(missingSim3dQuestionAnswers(partial, bank)).toEqual([bank[0].id]);
    expect(
      missingSim3dQuestionAnswers({ ...full, [bank[0].id]: "nope" }, bank),
    ).toEqual([bank[0].id]);
  });

  it("server submit enforces it without finalizing the attempt", () => {
    expect(service).toContain("missingSim3dQuestionAnswers(answersInput, pending.questions)");
    expect(service).toContain('"QUESTIONS_INCOMPLETE"');
  });
});

describe("runner transition to questions", () => {
  it("shows a prominent continue-to-questions step over the result", () => {
    expect(runner).toContain('t("Continue to questions", "متابعة إلى الأسئلة")');
    expect(runner).toContain("انتهى المحاكي — لم ينتهِ الاختبار بعد");
    expect(runner).toContain('setSubmitState("questions_ready")');
  });

  it("Exit routes to questions instead of bypassing them", () => {
    const exitAt = runner.indexOf("if (questionsReady) {");
    expect(exitAt).toBeGreaterThan(-1);
    expect(runner.slice(exitAt, exitAt + 400)).toContain('setPhase("questions")');
  });

  it("questions screen requires all answered and submits explicitly", () => {
    expect(runner).toContain("disabled={!allAnswered || questionsBusy}");
    expect(runner).toContain('t("Submit answers and finish", "إرسال الإجابات والانتهاء")');
    expect(runner).toContain("الخطوة 2 من 2 — بعد المحاكي");
  });

  it("claim tells the runner whether questions follow", () => {
    expect(service).toContain("questionsExpected: sim3dQuestionsShown(defaults)");
    expect(runner).toContain("questionsExpected");
  });
});

describe("site texts match built scenarios", () => {
  it("kitchen seed has no fryer/hood-suppression fiction", () => {
    expect(seed).not.toContain("deep fryer");
    expect(seed).not.toContain("hood suppression");
    expect(seed).toContain("مقلاة زيت طهي مشتعلة فوق الموقد");
    expect(seed).toContain("محبس الغاز من الجانب");
  });

  it("transformer seed: barrier, mandatory notify, both isolations, CO2 best", () => {
    expect(seed).toContain("ابقَ خلف حاجز الأمان وهو حي");
    expect(seed).toContain("إبلاغ غرفة التحكم (إلزامي)");
    expect(seed).toContain("CO2 هي الأفضل؛ وبودرة ABC مقبولة");
    expect(seed).not.toContain("لا يستخدم المتدرب أي طفاية يدوية");
  });

  it("gas seed/bank evacuate upwind before alarm and remote stop", () => {
    expect(seed).toContain("أخلِ العميلين عكس اتجاه الريح أولًا");
    const gas = getSim3dQuestions("GASOLINE_FIRE");
    const first = gas.find((q) => q.id === "gas-first-action");
    expect(first?.options.find((o) => o.id === first.correctId)?.en).toMatch(
      /^Evacuate the two customers upwind first/,
    );
  });

  it("warehouse/industrial/panel seeds carry their scored mechanics", () => {
    expect(seed).toContain("عبوات وبراميل دهانات ومذيبات قابلة للاشتعال موسومة");
    expect(seed).toContain("عدّ الحضور 5 من 6");
    expect(seed).toContain("CO2 — غير موصلة ولا تترك رواسب");
  });

  it("ensure-stages syncs display texts for all rooms, scoped only", () => {
    expect(seed).toContain("for (const spec of SCENARIOS) {\n    const updated = await db.fireScenario.updateMany");
    expect(seed).toContain("for (const room of ROOMS) {\n    const updated = await db.simulationRoom.updateMany");
    expect(seed).toContain("npm run db:prod:ensure-stages");
  });
});
