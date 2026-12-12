import { describe, expect, it } from "vitest";
import { gradeResponses } from "@/lib/simulations/grading";
import { checkWorkflowTransition, isEditableStatus, validateScenarioGraph, type ScenarioGraphInput } from "@/lib/simulations/scenario";

describe("attempt finalization rules", () => {
  it("forces FAIL on timeout even if the partial response score is perfect", () => {
    const outcome = gradeResponses(
      [{ score: 10, maxPoints: 10 }],
      { passScore: 80, criticalFailEnabled: true, timedOut: true },
    );
    expect(outcome.passed).toBe(false);
    expect(outcome.criticalFail).toBe(false);
    expect(outcome.grade).toBe("FAIL");
  });

  it("forces FAIL on a critical safety error even when the score is perfect", () => {
    const outcome = gradeResponses(
      [{ score: 10, maxPoints: 10, isCritical: true }],
      { passScore: 80, criticalFailEnabled: true },
    );
    expect(outcome.criticalFail).toBe(true);
    expect(outcome.passed).toBe(false);
    expect(outcome.grade).toBe("FAIL");
  });

  it("allows a normal pass if neither timeout nor critical fail is present", () => {
    const outcome = gradeResponses(
      [{ score: 8, maxPoints: 10 }, { score: 10, maxPoints: 10 }],
      { passScore: 80, criticalFailEnabled: true },
    );
    expect(outcome.scorePercent).toBe(90);
    expect(outcome.passed).toBe(true);
  });

  it("gives a custom pass threshold priority over the display band", () => {
    const outcome = gradeResponses(
      [{ score: 7, maxPoints: 10 }],
      { passScore: 70, criticalFailEnabled: true },
    );
    expect(outcome.scorePercent).toBe(70);
    expect(outcome.grade).toBe("GOOD");
  });
});

describe("workflow and editing locks", () => {
  it("only lets drafts be edited in place", () => {
    expect(isEditableStatus("DRAFT")).toBe(true);
    expect(isEditableStatus("PENDING_REVIEW")).toBe(false);
    expect(isEditableStatus("APPROVED")).toBe(false);
    expect(isEditableStatus("PUBLISHED")).toBe(false);
  });

  it("blocks publish for a non-admin", () => {
    expect(checkWorkflowTransition("publish", "APPROVED", { canApprove: true, isAdmin: false }).code).toBe("FORBIDDEN");
  });

  it("requires REVIEWER or ADMIN permission for approval actions", () => {
    expect(checkWorkflowTransition("approve", "PENDING_REVIEW", { canApprove: false, isAdmin: false }).code).toBe("FORBIDDEN");
  });

  it("allows a reviewer to approve without an admin role", () => {
    expect(checkWorkflowTransition("approve", "PENDING_REVIEW", { canApprove: true, isAdmin: false }).ok).toBe(true);
  });
});

describe("snapshot authoring guard", () => {
  const graph: ScenarioGraphInput = {
    title: "Snapshot test",
    titleAr: "اختبار اللقطة",
    category: "Fire",
    durationMinutes: 10,
    passScore: 80,
    maxAttempts: 3,
    retakeCooldownHours: 0,
    criticalFailEnabled: true,
    stages: [
      { key: "INTRO", title: "Intro", titleAr: "مقدمة", narrative: "Start", narrativeAr: "ابدأ", isDecision: false, questions: [] },
      {
        key: "DECISION",
        title: "Decision",
        titleAr: "قرار",
        narrative: "Choose",
        narrativeAr: "اختر",
        isDecision: true,
        questions: [
          {
            type: "DECISION",
            text: "What is safe?",
            textAr: "ما هو الآمن؟",
            points: 10,
            isActive: true,
            answers: [
              { text: "Evacuate", textAr: "أخلِ", isCorrect: true, isUnsafe: false, isCritical: false, scoreDelta: 0 },
              { text: "Stay", textAr: "ابق", isCorrect: false, isUnsafe: true, isCritical: true, scoreDelta: -10 },
            ],
          },
        ],
      },
    ],
  };

  it("accepts a complete graph that can be frozen as a snapshot", () => {
    expect(validateScenarioGraph(graph).errors).toEqual([]);
  });

  it("rejects invalid branch and unsafe answer combinations", () => {
    const changed = structuredClone(graph);
    changed.stages![1].questions![0].answers![1].nextStageKey = "NO_SUCH_STAGE";
    changed.stages![1].questions![0].answers![1].isUnsafe = false;
    const result = validateScenarioGraph(changed);
    expect(result.errors.join(" ")).toContain("does not exist");
    expect(result.errors.join(" ")).toContain("a critical error must also be marked unsafe");
  });
});
