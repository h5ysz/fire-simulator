import { describe, expect, it } from "vitest";
import { buildTrainerAnalytics, type AnalyticsAttempt } from "@/lib/simulations/trainer-analytics";

function attempt(partial: Partial<AnalyticsAttempt>): AnalyticsAttempt {
  return {
    scenarioCode: "KITCHEN_OIL_FIRE",
    scenarioTitle: "Kitchen",
    scenarioTitleAr: "المطبخ",
    trainerId: "t1",
    trainerName: "Trainer One",
    scorePercent: 80,
    passed: true,
    withdrawn: false,
    grade: "GOOD",
    answers: JSON.stringify({
      sim3d: { deductions: [{ code: "PIN_ORDER", points: 5, reasonAr: "ترتيب الدبوس", reasonEn: "Pin order" }] },
      sim3dQuestions: {
        detail: [{ id: "fire-book-01", correct: false }, { id: "driving-saf18-09", correct: true }],
        bank: [{ id: "fire-book-01", group: "fire-general" }, { id: "driving-saf18-09", group: "driving:Vehicle maintenance" }],
      },
    }),
    ...partial,
  };
}

describe("trainer error analytics", () => {
  it("aggregates deductions, weakest topics, rooms and rates", () => {
    const data = buildTrainerAnalytics([
      attempt({}),
      attempt({ scorePercent: 40, passed: false, withdrawn: true, grade: "WITHDRAWN" }),
      attempt({
        scenarioCode: "DEFENSIVE_DRIVING", scenarioTitle: "Driving", scenarioTitleAr: "القيادة",
        trainerId: "t2", trainerName: "Trainer Two", answers: "{}",
      }),
    ]);
    expect(data.summary.attempts).toBe(3);
    expect(data.summary.passRate).toBe(67);
    expect(data.summary.withdrawnRate).toBe(33);
    expect(data.deductions[0]).toMatchObject({ code: "PIN_ORDER", occurrences: 2, attemptsAffected: 2, affectedPercent: 67 });
    expect(data.weakestTopics[0].correctPercent).toBe(0);
    expect(data.weakestTopics[0].topicEn).toBe("Fires and their causes");
    expect(data.byRoom.map((r) => r.code)).toContain("DEFENSIVE_DRIVING");
    expect(data.trainers).toHaveLength(2);
  });

  it("handles empty and malformed answers", () => {
    const data = buildTrainerAnalytics([attempt({ answers: "not-json" })]);
    expect(data.deductions).toHaveLength(0);
    expect(data.weakestTopics).toHaveLength(0);
  });
});
