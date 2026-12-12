import { describe, expect, it } from "vitest";
import { gradeForPercent, gradeResponses, scoreQuestion, shuffled } from "@/lib/simulations/grading";

const answer = (overrides: Partial<Parameters<typeof scoreQuestion>[1][number]> = {}) => ({
  id: "a1",
  isCorrect: false,
  scoreDelta: 0,
  isCritical: false,
  isUnsafe: false,
  ...overrides,
});

describe("scoreQuestion — single answer", () => {
  const single = { points: 10, type: "SINGLE_CHOICE" };

  it("awards the full question value for a correct answer", () => {
    const result = scoreQuestion(single, [answer({ isCorrect: true })], ["a1"]);
    expect(result).toMatchObject({ correct: true, score: 10, maxPoints: 10, isCritical: false });
  });

  it("honours partial credit when a correct answer carries a positive delta", () => {
    const result = scoreQuestion(single, [answer({ isCorrect: true, scoreDelta: 4 })], ["a1"]);
    expect(result.score).toBe(4);
  });

  it("never awards more than the question value", () => {
    const result = scoreQuestion(single, [answer({ isCorrect: true, scoreDelta: 40 })], ["a1"]);
    expect(result.score).toBe(10);
  });

  it("scores a wrong answer at zero and keeps it marked incorrect", () => {
    const result = scoreQuestion(single, [answer({ isCorrect: false })], ["a1"]);
    expect(result).toMatchObject({ correct: false, score: 0 });
  });

  it("applies the negative delta of an unsafe answer", () => {
    const result = scoreQuestion(
      single,
      [answer({ isCorrect: false, scoreDelta: -5, isUnsafe: true, isCritical: true })],
      ["a1"],
    );
    expect(result).toMatchObject({ correct: false, score: -5, isCritical: true });
  });

  it("treats an empty selection as unanswered, without a critical flag", () => {
    const result = scoreQuestion(single, [answer({ isCritical: true })], []);
    expect(result).toMatchObject({ correct: false, score: 0, isCritical: false });
  });
});

describe("scoreQuestion — multiple answers", () => {
  const multiple = { points: 12, type: "MULTIPLE_CHOICE" };
  const options = [
    answer({ id: "a1", isCorrect: true }),
    answer({ id: "a2", isCorrect: true }),
    answer({ id: "a3", isCorrect: false }),
    answer({ id: "a4", isCorrect: false, scoreDelta: -4, isUnsafe: true, isCritical: true }),
  ];

  it("requires the exact correct set", () => {
    expect(scoreQuestion(multiple, options, ["a1", "a2"])).toMatchObject({ correct: true, score: 12 });
  });

  it("is incorrect when one correct option is missing", () => {
    expect(scoreQuestion(multiple, options, ["a1"])).toMatchObject({ correct: false, score: 0 });
  });

  it("is incorrect when an extra option is selected and applies its penalty", () => {
    expect(scoreQuestion(multiple, options, ["a1", "a2", "a3"])).toMatchObject({
      correct: false,
      score: 0,
    });
    expect(scoreQuestion(multiple, options, ["a1", "a2", "a4"])).toMatchObject({
      correct: false,
      score: -4,
      isCritical: true,
    });
  });
});

describe("gradeForPercent", () => {
  it("maps bands in order", () => {
    expect(gradeForPercent(95, 80)).toBe("EXCELLENT");
    expect(gradeForPercent(85, 80)).toBe("VERY_GOOD");
    expect(gradeForPercent(75, 70)).toBe("GOOD");
    expect(gradeForPercent(72, 70)).toBe("GOOD");
    expect(gradeForPercent(69, 70)).toBe("FAIL");
  });
});

describe("gradeResponses", () => {
  const options = { passScore: 80, criticalFailEnabled: true };

  it("passes a clean run above the threshold", () => {
    const outcome = gradeResponses(
      [
        { score: 10, maxPoints: 10 },
        { score: 10, maxPoints: 10 },
        { score: 6, maxPoints: 10 },
      ],
      options,
    );
    expect(outcome).toMatchObject({ scorePercent: 87, passed: true, criticalFail: false, grade: "VERY_GOOD" });
  });

  it("fails an otherwise perfect run on a critical error", () => {
    const outcome = gradeResponses(
      [
        { score: 10, maxPoints: 10 },
        { score: -5, maxPoints: 10, isCritical: true },
      ],
      options,
    );
    expect(outcome.criticalFail).toBe(true);
    expect(outcome.passed).toBe(false);
    expect(outcome.grade).toBe("FAIL");
  });

  it("ignores the critical flag when the scenario disables that rule", () => {
    const outcome = gradeResponses(
      [{ score: 10, maxPoints: 10, isCritical: true }],
      { passScore: 80, criticalFailEnabled: false },
    );
    expect(outcome.criticalFail).toBe(false);
    expect(outcome.passed).toBe(true);
  });

  it("fails a timed-out attempt even at full score", () => {
    const outcome = gradeResponses([{ score: 10, maxPoints: 10 }], { ...options, timedOut: true });
    expect(outcome).toMatchObject({ scorePercent: 100, passed: false, grade: "FAIL" });
  });

  it("clamps negative totals to zero percent", () => {
    const outcome = gradeResponses([{ score: -8, maxPoints: 10 }], options);
    expect(outcome.scorePercent).toBe(0);
    expect(outcome.passed).toBe(false);
  });

  it("returns zero percent when nothing was scored", () => {
    expect(gradeResponses([], options)).toMatchObject({ scorePercent: 0, maxScore: 0, passed: false });
  });

  it("applies a custom pass threshold", () => {
    const responses = [{ score: 7, maxPoints: 10 }];
    expect(gradeResponses(responses, { passScore: 70, criticalFailEnabled: true }).passed).toBe(true);
    expect(gradeResponses(responses, { passScore: 80, criticalFailEnabled: true }).passed).toBe(false);
  });
});

describe("shuffled", () => {
  it("is deterministic for the same seed and keeps every item", () => {
    const input = [1, 2, 3, 4, 5, 6, 7, 8];
    const first = shuffled(input, 42);
    expect(shuffled(input, 42)).toEqual(first);
    expect([...first].sort((a, b) => a - b)).toEqual(input);
    expect(input).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});
