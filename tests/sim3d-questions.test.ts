import { describe, expect, it } from "vitest";
import {
  buildPendingQuestionsAnswers,
  combineSim3dScores,
  gradeSim3dQuestions,
  publicSim3dQuestions,
  readPendingQuestions,
  SIM3D_QUESTIONS,
} from "@/lib/simulations/sim3d-questions";
import {
  DEFAULT_SIMULATOR_SETTINGS,
  normalizeSimulatorDefaults,
} from "@/lib/simulations/settings-defaults";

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
  it("critical fail and fire-not-out fail overall regardless of weighting", () => {
    expect(combineSim3dScores({ simulatorScore: 100, questionsScorePercent: 100, fireOut: true, criticalFail: true }).passed).toBe(false);
    expect(combineSim3dScores({ simulatorScore: 100, questionsScorePercent: 100, fireOut: false, criticalFail: false }).passed).toBe(false);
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
