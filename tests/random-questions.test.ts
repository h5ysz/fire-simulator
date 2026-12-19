import { describe, expect, it } from "vitest";
import {
  buildPendingQuestionsAnswers,
  getSim3dQuestions,
  gradeSim3dQuestions,
  normalizeQuestionsPerAttempt,
  publicSim3dQuestions,
  readPendingQuestions,
  selectRandomSim3dQuestions,
  type Sim3dQuestion,
} from "@/lib/simulations/sim3d-questions";
import { normalizeSimulatorDefaults } from "@/lib/simulations/settings-defaults";

function q(id: string, group: string, points = 5): Sim3dQuestion {
  return {
    id, group, points,
    textEn: id, textAr: id,
    options: [{ id: "a", en: "x", ar: "x" }, { id: "b", en: "y", ar: "y" }],
    correctId: "b",
  };
}
const bank = [
  ...Array.from({ length: 20 }, (_, i) => q(`a${i}`, "topic-a")),
  ...Array.from({ length: 20 }, (_, i) => q(`b${i}`, "topic-b")),
  ...Array.from({ length: 20 }, (_, i) => q(`c${i}`, "topic-c")),
];

describe("random questions per attempt", () => {
  it("admin count defaults to 20, 0 means all, junk falls back", () => {
    expect(normalizeQuestionsPerAttempt(undefined)).toBe(20);
    expect(normalizeQuestionsPerAttempt(10)).toBe(10);
    expect(normalizeQuestionsPerAttempt(30)).toBe(30);
    expect(normalizeQuestionsPerAttempt(0)).toBe(0);
    expect(normalizeQuestionsPerAttempt("20")).toBe(20);
    expect(normalizeSimulatorDefaults({}).questionsPerAttempt).toBe(20);
    expect(normalizeSimulatorDefaults({ questionsPerAttempt: 0 }).questionsPerAttempt).toBe(0);
  });

  it("draws the set count, balanced across topics, no duplicates", () => {
    const drawn = selectRandomSim3dQuestions(bank, 20, "attempt-1");
    expect(drawn).toHaveLength(20);
    expect(new Set(drawn.map((x) => x.id)).size).toBe(20);
    const perGroup = ["topic-a", "topic-b", "topic-c"].map(
      (g) => drawn.filter((x) => x.group === g).length,
    );
    expect(Math.max(...perGroup) - Math.min(...perGroup)).toBeLessThanOrEqual(1);
  });

  it("same attempt same set (refresh), different trainees differ", () => {
    const a = selectRandomSim3dQuestions(bank, 20, "attempt-1").map((x) => x.id);
    const again = selectRandomSim3dQuestions(bank, 20, "attempt-1").map((x) => x.id);
    const b = selectRandomSim3dQuestions(bank, 20, "attempt-2").map((x) => x.id);
    expect(again).toEqual(a);
    expect(b).not.toEqual(a);
    expect(b.filter((id) => !a.includes(id)).length).toBeGreaterThan(0);
  });

  it("0 returns the whole bank; count above bank returns bank", () => {
    expect(selectRandomSim3dQuestions(bank, 0, "x")).toHaveLength(60);
    expect(selectRandomSim3dQuestions(bank, 200, "x")).toHaveLength(60);
    expect(selectRandomSim3dQuestions(bank, 10, "x")).toHaveLength(10);
    expect(selectRandomSim3dQuestions(bank, 30, "x")).toHaveLength(30);
  });

  it("frozen pending set survives refresh and grades proportionally", () => {
    const drawn = selectRandomSim3dQuestions(bank, 20, "attempt-9");
    const answers = buildPendingQuestionsAnswers(
      JSON.stringify({ sim3d: {} }), "DEFENSIVE_DRIVING", { outcome: {} },
      new Date(), drawn, { gradingMode: "graded", simulatorWeightPercent: 70 },
    );
    const pending = readPendingQuestions(answers);
    expect(pending?.questions.map((x) => x.id)).toEqual(drawn.map((x) => x.id));
    const half = Object.fromEntries(drawn.map((x, i) => [x.id, i < 10 ? x.correctId : x.options.find((o) => o.id !== x.correctId)!.id]));
    expect(gradeSim3dQuestions(half, pending?.questions).scorePercent).toBe(50);
    expect(JSON.stringify(publicSim3dQuestions(drawn))).not.toContain("correctId");
    expect(JSON.stringify(publicSim3dQuestions(drawn))).not.toContain("topic-a");
  });

  it("shuffles option order, correct position varies, grading tracks it", () => {
    const positions = new Set<string>();
    for (let i = 0; i < 12; i++) {
      const drawn = selectRandomSim3dQuestions(bank, 20, `trainee-${i}`);
      for (const question of drawn) {
        positions.add(question.correctId);
        // Correct option text is still the original correct one.
        expect(question.options.find((o) => o.id === question.correctId)?.en).toBe("y");
      }
      const allRight = Object.fromEntries(drawn.map((x) => [x.id, x.correctId]));
      expect(gradeSim3dQuestions(allRight, drawn).scorePercent).toBe(100);
    }
    expect(positions.size).toBeGreaterThan(1);
    const a = selectRandomSim3dQuestions(bank, 20, "trainee-1");
    const again = selectRandomSim3dQuestions(bank, 20, "trainee-1");
    expect(again).toEqual(a);
  });

  it("fire and driving banks carry balancing groups", () => {
    const driving = getSim3dQuestions("DEFENSIVE_DRIVING");
    expect(driving).toHaveLength(50);
    expect(driving.filter((x) => x.group).length).toBe(50);
    expect(driving.every((x) => x.points === 5)).toBe(true);
    const drawnDriving = selectRandomSim3dQuestions(driving, 20, "trainee-1");
    expect(drawnDriving).toHaveLength(20);
    // Core SAF18 questions must not be crowded out by the 40-question bank.
    expect(drawnDriving.filter((x) => !x.id.startsWith("driving-saf18-")).length).toBeGreaterThanOrEqual(4);
    for (const code of ["KITCHEN_OIL_FIRE", "WAREHOUSE_FIRE", "WOODEN_ROOM_FIRE"]) {
      const fire = getSim3dQuestions(code);
      expect(fire.some((x) => x.group?.startsWith("fire"))).toBe(true);
      expect(fire.every((x) => x.points === 5)).toBe(true);
      expect(selectRandomSim3dQuestions(fire, 20, "trainee-1")).toHaveLength(
        Math.min(20, fire.length),
      );
    }
  });
});
