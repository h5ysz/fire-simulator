import { describe, expect, it } from "vitest";
import {
  buildPendingQuestionsAnswers,
  combineSim3dScores,
  gradeSim3dQuestions,
  publicSim3dQuestions,
  readPendingQuestions,
  resolveSim3dQuestionBank,
  SIM3D_QUESTIONS,
  validateSim3dQuestionBank,
  type Sim3dQuestion,
} from "@/lib/simulations/sim3d-questions";
import {
  DEFAULT_SIMULATOR_SETTINGS,
  normalizeSimulatorDefaults,
} from "@/lib/simulations/settings-defaults";
import { passedForFinalScore, gradeForFinalScore } from "@/lib/simulations/grading";

describe("questions toggle", () => {
  it("defaults OFF so current behaviour is unchanged", () => {
    expect(DEFAULT_SIMULATOR_SETTINGS.questionsEnabled).toBe(false);
    expect(normalizeSimulatorDefaults({}).questionsEnabled).toBe(false);
    expect(normalizeSimulatorDefaults(null).questionsEnabled).toBe(false);
  });
  it("admin can enable it; junk values fall back to OFF", () => {
    expect(normalizeSimulatorDefaults({ questionsEnabled: true }).questionsEnabled).toBe(true);
    expect(normalizeSimulatorDefaults({ questionsEnabled: "yes" }).questionsEnabled).toBe(false);
  });
});

describe("question bank", () => {
  it("has 5 bilingual questions and never leaks correct answers", () => {
    expect(SIM3D_QUESTIONS).toHaveLength(5);
    for (const q of SIM3D_QUESTIONS) {
      expect(q.textAr.length).toBeGreaterThan(0);
      expect(q.textEn.length).toBeGreaterThan(0);
      expect(q.options.length).toBeGreaterThanOrEqual(3);
    }
    expect(JSON.stringify(publicSim3dQuestions())).not.toContain("correctId");
  });
  it("grades server-side; missing/unknown answers score zero for that item", () => {
    const allRight = Object.fromEntries(SIM3D_QUESTIONS.map((q) => [q.id, q.correctId]));
    expect(gradeSim3dQuestions(allRight)).toMatchObject({ correct: 5, total: 5, scorePercent: 100 });
    expect(gradeSim3dQuestions({})).toMatchObject({ correct: 0, scorePercent: 0 });
    expect(gradeSim3dQuestions(null).correct).toBe(0);
    const one = gradeSim3dQuestions({ [SIM3D_QUESTIONS[0].id]: SIM3D_QUESTIONS[0].correctId, bogus: "a" });
    expect(one).toMatchObject({ correct: 1, scorePercent: 20 });
  });
});

describe("70/30 weighting", () => {
  it("combines simulator and questions", () => {
    expect(combineSim3dScores({ simulatorScore: 100, questionsScorePercent: 100, fireOut: true, criticalFail: false }))
      .toEqual({ finalScore: 100, passed: true });
    expect(combineSim3dScores({ simulatorScore: 80, questionsScorePercent: 60, fireOut: true, criticalFail: false }))
      .toEqual({ finalScore: 74, passed: true });
    expect(combineSim3dScores({ simulatorScore: 70, questionsScorePercent: 40, fireOut: true, criticalFail: false }))
      .toEqual({ finalScore: 61, passed: false });
  });
  it("combined >=70 passes and <70 fails at custom weight", () => {
    expect(combineSim3dScores({ simulatorScore: 90, questionsScorePercent: 50, fireOut: false, criticalFail: true, simulatorWeightPercent: 50 })).toEqual({ finalScore: 70, passed: true });
    expect(combineSim3dScores({ simulatorScore: 90, questionsScorePercent: 40, fireOut: true, criticalFail: false, simulatorWeightPercent: 50 })).toEqual({ finalScore: 65, passed: false });
  });
  it("existing stored results display by combined final score", () => {
    expect(passedForFinalScore(85, false, "FAIL")).toBe(true);
    expect(gradeForFinalScore(85, "FAIL")).toBe("VERY_GOOD");
    expect(passedForFinalScore(69, true, "PASS")).toBe(false);
    expect(gradeForFinalScore(69, "PASS")).toBe("FAIL");
    expect(passedForFinalScore(null, null, "TRAINING")).toBeNull();
  });
  it("critical/fire-not-out do not gate combined score", () => {
    expect(combineSim3dScores({ simulatorScore: 100, questionsScorePercent: 100, fireOut: true, criticalFail: true }).passed).toBe(true);
    expect(combineSim3dScores({ simulatorScore: 100, questionsScorePercent: 100, fireOut: false, criticalFail: false }).passed).toBe(true);
  });
});

describe("pending state in answers JSON", () => {
  it("round-trips and preserves the simulator record", () => {
    const answers = buildPendingQuestionsAnswers(
      JSON.stringify({ sim3d: { events: [] } }),
      "KITCHEN_OIL_FIRE",
      { outcome: { score: 90 } },
      new Date("2026-12-18T00:00:00Z"),
    );
    expect(JSON.parse(answers).sim3d).toBeDefined();
    expect(readPendingQuestions(answers)?.scenarioCode).toBe("KITCHEN_OIL_FIRE");
    expect(readPendingQuestions(null)).toBeNull();
    expect(readPendingQuestions("[]")).toBeNull();
    expect(readPendingQuestions(JSON.stringify({ sim3dStart: {} }))).toBeNull();
  });
});

const customBank: Sim3dQuestion[] = [
  {
    id: "custom-1",
    textEn: "Custom question one?",
    textAr: "سؤال مخصص أول؟",
    options: [
      { id: "a", en: "Wrong", ar: "خطأ" },
      { id: "b", en: "Right", ar: "صح" },
    ],
    correctId: "b",
  },
  {
    id: "custom-2",
    textEn: "Custom question two?",
    textAr: "سؤال مخصص ثانٍ؟",
    options: [
      { id: "a", en: "Right", ar: "صح" },
      { id: "b", en: "Wrong", ar: "خطأ" },
      { id: "c", en: "Also wrong", ar: "خطأ أيضًا" },
    ],
    correctId: "a",
  },
];

describe("editable question bank", () => {
  it("defaults to the factory bank when unset or stored junk", () => {
    expect(normalizeSimulatorDefaults({}).sim3dQuestions.length).toBeGreaterThan(5);
    expect(normalizeSimulatorDefaults({ sim3dQuestions: "junk" }).sim3dQuestions.length).toBeGreaterThan(5);
    expect(resolveSim3dQuestionBank(undefined).slice(0, SIM3D_QUESTIONS.length)).toEqual(SIM3D_QUESTIONS.map((q) => ({ ...q, points: 5, group: `room:${q.id}` })));
    expect(resolveSim3dQuestionBank([]).slice(0, SIM3D_QUESTIONS.length)).toEqual(SIM3D_QUESTIONS.map((q) => ({ ...q, points: 5, group: `room:${q.id}` })));
    // Defaults are clones: mutating one cannot corrupt the factory bank.
    const defaults = normalizeSimulatorDefaults({});
    defaults.sim3dQuestions[0].textAr = "changed";
    expect(SIM3D_QUESTIONS[0].textAr).not.toBe("changed");
  });

  it("accepts and normalises a valid edited bank (correctIndex or correctId)", () => {
    const byIndex = validateSim3dQuestionBank([
      { ...customBank[0], correctId: undefined, correctIndex: 1 },
    ]);
    expect(byIndex.ok).toBe(true);
    if (byIndex.ok) expect(byIndex.questions[0].correctId).toBe("b");
    const stored = normalizeSimulatorDefaults({ sim3dQuestions: customBank });
    expect(stored.sim3dQuestions.map((q) => q.id)).toEqual(["custom-1", "custom-2"]);
  });

  it("rejects malformed banks with bilingual errors", () => {
    const cases: unknown[] = [
      [],
      [{ ...customBank[0], textAr: "  " }],
      [{ ...customBank[0], textEn: "" }],
      [{ ...customBank[0], options: [customBank[0].options[0]] }],
      [{ ...customBank[0], options: [{ id: "a", en: "x", ar: "" }, customBank[0].options[1]] }],
      [{ ...customBank[0], correctId: "zzz" }],
      [{ ...customBank[0], correctId: undefined, correctIndex: 9 }],
      "not-a-bank",
      null,
    ];
    for (const bank of cases) {
      const result = validateSim3dQuestionBank(bank);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors[0].en.length).toBeGreaterThan(0);
        expect(result.errors[0].ar.length).toBeGreaterThan(0);
      }
    }
  });

  it("grades against the edited bank and never leaks its answers", () => {
    expect(publicSim3dQuestions(customBank)).toHaveLength(2);
    expect(JSON.stringify(publicSim3dQuestions(customBank))).not.toContain("correctId");
    expect(gradeSim3dQuestions({ "custom-1": "b", "custom-2": "a" }, customBank))
      .toMatchObject({ correct: 2, total: 2, scorePercent: 100 });
    expect(gradeSim3dQuestions({ "custom-1": "b", "custom-2": "b" }, customBank))
      .toMatchObject({ correct: 1, total: 2, scorePercent: 50 });
    // Factory answers do not count against a custom bank.
    expect(gradeSim3dQuestions({ "water-on-oil": "b" }, customBank).correct).toBe(0);
  });

  it("30% weight splits across however many questions exist", () => {
    const oneOfTwo = gradeSim3dQuestions({ "custom-1": "b" }, customBank);
    expect(oneOfTwo.scorePercent).toBe(50);
    expect(combineSim3dScores({
      simulatorScore: 100, questionsScorePercent: oneOfTwo.scorePercent,
      fireOut: true, criticalFail: false,
    })).toEqual({ finalScore: 85, passed: true });
    const ten = Array.from({ length: 10 }, (_, i) => ({ ...customBank[0], id: `t${i}` }));
    const seven = Object.fromEntries(ten.slice(0, 7).map((q) => [q.id, "b"]));
    expect(gradeSim3dQuestions(seven, ten).scorePercent).toBe(70);
  });

  it("freezes the bank into the pending attempt; legacy rows use defaults", () => {
    const answers = buildPendingQuestionsAnswers(
      JSON.stringify({ sim3d: { events: [] } }),
      "KITCHEN_OIL_FIRE",
      { outcome: { score: 90 } },
      new Date("2026-12-18T00:00:00Z"),
      customBank,
    );
    const pending = readPendingQuestions(answers);
    expect(pending?.questions.map((q) => q.id)).toEqual(["custom-1", "custom-2"]);
    // Editing the bank afterwards cannot change the frozen copy.
    customBank[0].correctId = "a";
    expect(readPendingQuestions(answers)?.questions[0].correctId).toBe("b");
    customBank[0].correctId = "b";
    const legacy = JSON.stringify({
      sim3dPendingQuestions: { scenarioCode: "KITCHEN_OIL_FIRE", submittedAt: "x", mapping: {} },
    });
    expect(readPendingQuestions(legacy)?.questions.length).toBeGreaterThan(5);
  });
});
