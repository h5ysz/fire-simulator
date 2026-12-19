import { describe, expect, it } from "vitest";
import {
  buildPendingQuestionsAnswers,
  combineSim3dScores,
  gradeSim3dQuestions,
  publicSim3dQuestions,
  readPendingQuestions,
  resolveSim3dFinalOutcome,
  sim3dBankTotalPoints,
  sim3dQuestionsShown,
  sim3dTrainingRetryAllowed,
  validateSim3dQuestionBank,
  validateSim3dQuestionImage,
  SIM3D_QUESTION_BANK_MAX_BYTES,
  SIM3D_QUESTION_IMAGE_MAX_BYTES,
  type Sim3dQuestion,
} from "@/lib/simulations/sim3d-questions";
import {
  DEFAULT_SIMULATOR_SETTINGS,
  normalizeSimulatorDefaults,
} from "@/lib/simulations/settings-defaults";

function question(patch: Partial<Sim3dQuestion> = {}): Sim3dQuestion {
  return {
    id: "q1",
    textEn: "Question?",
    textAr: "سؤال؟",
    options: [
      { id: "a", en: "Wrong", ar: "خطأ" },
      { id: "b", en: "Right", ar: "صح" },
    ],
    correctId: "b",
    ...patch,
  };
}

describe("per-question points", () => {
  it("grades by points, not by question count (unequal distribution)", () => {
    const bank = [
      question({ id: "big", points: 30 }),
      question({ id: "small", points: 10 }),
    ];
    expect(sim3dBankTotalPoints(bank)).toBe(40);
    // Spec example: 30 of 40 points = 75%.
    expect(gradeSim3dQuestions({ big: "b", small: "a" }, bank)).toMatchObject({
      correct: 1,
      total: 2,
      earnedPoints: 30,
      totalPoints: 40,
      scorePercent: 75,
    });
    expect(gradeSim3dQuestions({ big: "a", small: "b" }, bank).scorePercent).toBe(25);
    expect(gradeSim3dQuestions({ big: "b", small: "b" }, bank).scorePercent).toBe(100);
  });

  it("defaults legacy questions to 1 point and validates admin points", () => {
    const legacy = validateSim3dQuestionBank([question()]);
    expect(legacy.ok).toBe(true);
    if (legacy.ok) expect(legacy.questions[0].points).toBe(1);
    for (const points of [0, -1, Number.NaN, "5", 1001]) {
      const result = validateSim3dQuestionBank([{ ...question(), points }]);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors[0].ar).toContain("درجة");
    }
    const fractional = validateSim3dQuestionBank([question({ points: 2.5 })]);
    expect(fractional.ok).toBe(true);
    if (fractional.ok) expect(fractional.questions[0].points).toBe(2.5);
  });

  it("spec example: simulator 80 at 60% + questions 75% at 40% = 78", () => {
    expect(
      combineSim3dScores({
        simulatorScore: 80,
        questionsScorePercent: 75,
        fireOut: true,
        criticalFail: false,
        simulatorWeightPercent: 60,
      }),
    ).toEqual({ finalScore: 78, passed: true });
  });
});

describe("adjustable simulator weight", () => {
  it("weight 100: final is the simulator alone and questions are hidden", () => {
    expect(
      combineSim3dScores({
        simulatorScore: 82,
        questionsScorePercent: 0,
        fireOut: true,
        criticalFail: false,
        simulatorWeightPercent: 100,
      }),
    ).toEqual({ finalScore: 82, passed: true });
    expect(
      sim3dQuestionsShown({ questionsEnabled: true, gradingMode: "graded", simulatorWeightPercent: 100 }),
    ).toBe(false);
  });

  it("weight 0: final is questions alone; pass by combined score", () => {
    expect(
      combineSim3dScores({
        simulatorScore: 20,
        questionsScorePercent: 90,
        fireOut: true,
        criticalFail: false,
        simulatorWeightPercent: 0,
      }),
    ).toEqual({ finalScore: 90, passed: true });
    expect(
      combineSim3dScores({
        simulatorScore: 100,
        questionsScorePercent: 100,
        fireOut: true,
        criticalFail: true,
        simulatorWeightPercent: 0,
      }).passed,
    ).toBe(true);
    expect(
      combineSim3dScores({
        simulatorScore: 100,
        questionsScorePercent: 100,
        fireOut: false,
        criticalFail: false,
        simulatorWeightPercent: 0,
      }).passed,
    ).toBe(true);
    expect(
      sim3dQuestionsShown({ questionsEnabled: true, gradingMode: "graded", simulatorWeightPercent: 0 }),
    ).toBe(true);
  });

  it("questions stay hidden when disabled, whatever the weight", () => {
    for (const simulatorWeightPercent of [0, 70, 100]) {
      expect(
        sim3dQuestionsShown({ questionsEnabled: false, gradingMode: "graded", simulatorWeightPercent }),
      ).toBe(false);
      expect(
        sim3dQuestionsShown({ questionsEnabled: false, gradingMode: "training", simulatorWeightPercent }),
      ).toBe(false);
    }
    // Training shows enabled questions as a review even at weight 100.
    expect(
      sim3dQuestionsShown({ questionsEnabled: true, gradingMode: "training", simulatorWeightPercent: 100 }),
    ).toBe(true);
  });
});

describe("training mode", () => {
  it("records no final grade and no pass/fail, with or without questions", () => {
    for (const questionsScorePercent of [null, 0, 100]) {
      expect(
        resolveSim3dFinalOutcome({
          gradingMode: "training",
          simulatorWeightPercent: 70,
          simulatorScore: 95,
          simulatorPassed: true,
          questionsScorePercent,
          fireOut: true,
          criticalFail: false,
        }),
      ).toEqual({ training: true, finalScore: null, passed: null });
    }
    // Even a critical error is feedback in training, not a fail.
    expect(
      resolveSim3dFinalOutcome({
        gradingMode: "training",
        simulatorWeightPercent: 0,
        simulatorScore: 10,
        simulatorPassed: false,
        questionsScorePercent: 10,
        fireOut: false,
        criticalFail: true,
      }).passed,
    ).toBeNull();
  });

  it("graded mode without questions keeps the simulator result", () => {
    expect(
      resolveSim3dFinalOutcome({
        gradingMode: "graded",
        simulatorWeightPercent: 40,
        simulatorScore: 85,
        simulatorPassed: true,
        questionsScorePercent: null,
        fireOut: true,
        criticalFail: false,
      }),
    ).toEqual({ training: false, finalScore: 85, passed: true });
  });

  it("retry is open in training only, for implemented rooms, after finishing", () => {
    expect(
      sim3dTrainingRetryAllowed({ gradingMode: "training", implemented: true, attemptStatus: "SUBMITTED" }),
    ).toBe(true);
    expect(
      sim3dTrainingRetryAllowed({ gradingMode: "graded", implemented: true, attemptStatus: "SUBMITTED" }),
    ).toBe(false);
    expect(
      sim3dTrainingRetryAllowed({ gradingMode: "training", implemented: false, attemptStatus: "SUBMITTED" }),
    ).toBe(false);
    expect(
      sim3dTrainingRetryAllowed({ gradingMode: "training", implemented: true, attemptStatus: "IN_PROGRESS" }),
    ).toBe(false);
  });
});

describe("question images", () => {
  const tinyPng =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=";

  it("accepts https links and uploaded jpeg/png/webp data URLs", () => {
    expect(validateSim3dQuestionImage("https://example.com/fire.jpg")).toEqual({
      ok: true,
      imageUrl: "https://example.com/fire.jpg",
    });
    expect(validateSim3dQuestionImage(tinyPng).ok).toBe(true);
    expect(validateSim3dQuestionImage("data:image/jpeg;base64,/9j/4AAQSkZJRg==").ok).toBe(true);
    expect(validateSim3dQuestionImage("data:image/webp;base64,UklGRg==").ok).toBe(true);
    expect(validateSim3dQuestionImage("")).toEqual({ ok: true, imageUrl: null });
    expect(validateSim3dQuestionImage(undefined)).toEqual({ ok: true, imageUrl: null });
    expect(validateSim3dQuestionImage(null)).toEqual({ ok: true, imageUrl: null });
  });

  it("rejects http, other data types, scripts and junk", () => {
    for (const value of [
      "http://example.com/fire.jpg",
      "data:image/gif;base64,R0lGODlhAQABAAAAACw=",
      "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
      "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
      "javascript:alert(1)",
      "//example.com/fire.jpg",
      "not a url",
      42,
      {},
    ]) {
      expect(validateSim3dQuestionImage(value).ok).toBe(false);
    }
  });

  it("rejects uploaded images over the ~300KB cap", () => {
    const oversized = `data:image/jpeg;base64,${"A".repeat(
      Math.ceil(((SIM3D_QUESTION_IMAGE_MAX_BYTES + 3) * 4) / 3),
    )}`;
    expect(validateSim3dQuestionImage(oversized).ok).toBe(false);
    const bank = validateSim3dQuestionBank([question({ imageUrl: oversized })]);
    expect(bank.ok).toBe(false);
    if (!bank.ok) expect(bank.errors[0].ar).toContain("صورة");
  });

  it("stores the image in the bank and sends it (not the answer) to the trainee", () => {
    const bank = validateSim3dQuestionBank([
      question({ imageUrl: "https://example.com/pan.jpg", points: 5 }),
      question({ id: "q2", imageUrl: tinyPng }),
    ]);
    expect(bank.ok).toBe(true);
    if (!bank.ok) return;
    expect(bank.questions[0].imageUrl).toBe("https://example.com/pan.jpg");
    expect(bank.questions[1].imageUrl).toBe(tinyPng);
    const shown = publicSim3dQuestions(bank.questions);
    expect(shown[0]).toMatchObject({ imageUrl: "https://example.com/pan.jpg", points: 5 });
    expect(shown[1].imageUrl).toBe(tinyPng);
    expect(JSON.stringify(shown)).not.toContain("correctId");
  });
});

describe("unlimited question count", () => {
  it("accepts far more than 10 questions", () => {
    const bank = Array.from({ length: 40 }, (_, i) =>
      question({ id: `q${i + 1}`, points: i + 1 }),
    );
    const result = validateSim3dQuestionBank(bank);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.questions).toHaveLength(40);
      expect(sim3dBankTotalPoints(result.questions)).toBe(820);
    }
  });

  it("still guards the total payload size with a clear error", () => {
    // Each image is individually legal (~300KB); together they bust
    // the bank payload cap.
    const image = `data:image/jpeg;base64,${"A".repeat(399_996)}`;
    expect(validateSim3dQuestionImage(image).ok).toBe(true);
    const count = Math.ceil(SIM3D_QUESTION_BANK_MAX_BYTES / image.length) + 1;
    const bank = Array.from({ length: count }, (_, i) =>
      question({ id: `q${i + 1}`, imageUrl: image }),
    );
    const result = validateSim3dQuestionBank(bank);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0].en).toContain("too large");
      expect(result.errors[0].ar.length).toBeGreaterThan(0);
    }
  });
});

describe("settings: legacy and junk values", () => {
  it("old settings without the new fields load as graded / 70", () => {
    expect(DEFAULT_SIMULATOR_SETTINGS.gradingMode).toBe("graded");
    expect(DEFAULT_SIMULATOR_SETTINGS.simulatorWeightPercent).toBe(70);
    const legacy = normalizeSimulatorDefaults({
      durationMinutes: 15,
      questionsEnabled: true,
    });
    expect(legacy.gradingMode).toBe("graded");
    expect(legacy.simulatorWeightPercent).toBe(70);
    expect(normalizeSimulatorDefaults(null).gradingMode).toBe("graded");
  });

  it("accepts training and any weight 0-100; junk falls back safely", () => {
    expect(normalizeSimulatorDefaults({ gradingMode: "training" }).gradingMode).toBe("training");
    expect(normalizeSimulatorDefaults({ gradingMode: "junk" }).gradingMode).toBe("graded");
    expect(normalizeSimulatorDefaults({ simulatorWeightPercent: 0 }).simulatorWeightPercent).toBe(0);
    expect(normalizeSimulatorDefaults({ simulatorWeightPercent: 100 }).simulatorWeightPercent).toBe(100);
    expect(normalizeSimulatorDefaults({ simulatorWeightPercent: 45 }).simulatorWeightPercent).toBe(45);
    expect(normalizeSimulatorDefaults({ simulatorWeightPercent: -5 }).simulatorWeightPercent).toBe(0);
    expect(normalizeSimulatorDefaults({ simulatorWeightPercent: 150 }).simulatorWeightPercent).toBe(100);
    expect(normalizeSimulatorDefaults({ simulatorWeightPercent: "40" }).simulatorWeightPercent).toBe(70);
    expect(normalizeSimulatorDefaults({ simulatorWeightPercent: null }).simulatorWeightPercent).toBe(70);
  });
});

describe("frozen pending attempt", () => {
  it("freezes bank, points, images, weight and mode at simulator submit", () => {
    const bank = [
      question({ id: "a1", points: 7, imageUrl: "https://example.com/a.jpg" }),
      question({ id: "a2", points: 3 }),
    ];
    const answers = buildPendingQuestionsAnswers(
      JSON.stringify({ sim3d: { events: [] } }),
      "KITCHEN_OIL_FIRE",
      { outcome: { score: 80 } },
      new Date("2026-12-18T00:00:00Z"),
      bank,
      { gradingMode: "training", simulatorWeightPercent: 25 },
    );
    // Admin edits settings afterwards: the frozen copy must not move.
    bank[0].points = 99;
    bank[0].imageUrl = null;
    bank[0].correctId = "a";
    const pending = readPendingQuestions(answers);
    expect(pending?.gradingMode).toBe("training");
    expect(pending?.simulatorWeightPercent).toBe(25);
    expect(pending?.questions[0]).toMatchObject({
      points: 7,
      imageUrl: "https://example.com/a.jpg",
      correctId: "b",
    });
    // Grading against the frozen bank uses the frozen points.
    expect(
      gradeSim3dQuestions({ a1: "b", a2: "a" }, pending?.questions).scorePercent,
    ).toBe(70);
  });

  it("legacy pending rows default to graded / 70 with the factory bank", () => {
    const legacy = JSON.stringify({
      sim3dPendingQuestions: {
        scenarioCode: "KITCHEN_OIL_FIRE",
        submittedAt: "x",
        mapping: { outcome: { score: 90 } },
      },
    });
    const pending = readPendingQuestions(legacy);
    expect(pending?.gradingMode).toBe("graded");
    expect(pending?.simulatorWeightPercent).toBe(70);
    expect(pending?.questions.length).toBeGreaterThan(5);
  });
});
