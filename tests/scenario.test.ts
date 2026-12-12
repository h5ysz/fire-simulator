import { describe, expect, it } from "vitest";
import { checkWorkflowTransition, validateScenarioGraph, type ScenarioGraphInput } from "@/lib/simulations/scenario";
import { resolveNextStageKey, type BranchStage } from "@/lib/simulations/branching";

describe("workflow transitions", () => {
  it("allows a trainer to submit a draft", () => {
    expect(checkWorkflowTransition("submit", "DRAFT", { canApprove: false, isAdmin: false })).toEqual({ ok: true });
  });

  it("requires approval permission to approve or return", () => {
    expect(checkWorkflowTransition("approve", "PENDING_REVIEW", { canApprove: false, isAdmin: false }).code).toBe("FORBIDDEN");
    expect(checkWorkflowTransition("approve", "PENDING_REVIEW", { canApprove: true, isAdmin: false }).ok).toBe(true);
  });

  it("only permits an admin to publish", () => {
    expect(checkWorkflowTransition("publish", "APPROVED", { canApprove: true, isAdmin: false }).code).toBe("FORBIDDEN");
    expect(checkWorkflowTransition("publish", "APPROVED", { canApprove: true, isAdmin: true }).ok).toBe(true);
  });

  it("rejects publishing before approval", () => {
    expect(checkWorkflowTransition("publish", "PENDING_REVIEW", { canApprove: true, isAdmin: true }).code).toBe("INVALID_TRANSITION");
  });

  it("rejects unknown actions", () => {
    expect(checkWorkflowTransition("explode", "DRAFT", { canApprove: false, isAdmin: false }).code).toBe("UNKNOWN_ACTION");
  });

  it("allows revision only for approved, published or archived scenarios", () => {
    expect(checkWorkflowTransition("revise", "APPROVED", { canApprove: false, isAdmin: true }).ok).toBe(true);
    expect(checkWorkflowTransition("revise", "DRAFT", { canApprove: false, isAdmin: true }).code).toBe("INVALID_TRANSITION");
  });
});

const validGraph = (): ScenarioGraphInput => ({
  title: "Test fire",
  titleAr: "حريق اختبار",
  description: "A training scenario",
  descriptionAr: "سيناريو تدريبي",
  category: "Fire",
  difficulty: "MEDIUM",
  durationMinutes: 15,
  passScore: 80,
  maxAttempts: 3,
  retakeCooldownHours: 24,
  criticalFailEnabled: true,
  stages: [
    {
      key: "INTRO",
      title: "Introduction",
      titleAr: "مقدمة",
      narrative: "Begin.",
      narrativeAr: "ابدأ.",
      isDecision: false,
      atmosphere: "NONE",
      nextStageKey: "DECISION",
      questions: [],
    },
    {
      key: "DECISION",
      title: "Choose",
      titleAr: "اختر",
      narrative: "Choose safely.",
      narrativeAr: "اختر بأمان.",
      isDecision: true,
      atmosphere: "SMOKE_AND_FLAME",
      nextStageKey: null,
      questions: [
        {
          type: "SINGLE_CHOICE",
          text: "What do you do?",
          textAr: "ماذا تفعل؟",
          points: 10,
          isActive: true,
          answers: [
            {
              text: "Evacuate",
              textAr: "أجل الإخلاء",
              isCorrect: true,
              isUnsafe: false,
              isCritical: false,
              scoreDelta: 0,
              nextStageKey: null,
            },
            {
              text: "Fight the fire",
              textAr: "حاول إطفاء الحريق",
              isCorrect: false,
              isUnsafe: true,
              isCritical: true,
              scoreDelta: -10,
              nextStageKey: null,
            },
          ],
        },
      ],
    },
  ],
});

describe("scenario graph validation", () => {
  it("accepts a valid graph", () => {
    expect(validateScenarioGraph(validGraph()).errors).toEqual([]);
  });

  it("rejects missing bilingual titles", () => {
    const graph = validGraph();
    graph.title = "";
    graph.titleAr = "";
    const result = validateScenarioGraph(graph);
    expect(result.errors).toContain("English title is required");
    expect(result.errors).toContain("Arabic title is required");
  });

  it("rejects a duration outside the supported range", () => {
    const graph = validGraph();
    graph.durationMinutes = 0;
    expect(validateScenarioGraph(graph).errors).toContain("Duration must be between 1 and 240 minutes");
  });

  it("rejects a duplicate stage key", () => {
    const graph = validGraph();
    graph.stages![1].key = "INTRO";
    expect(validateScenarioGraph(graph).errors.join(" ")).toContain("duplicate stage key");
  });

  it("rejects an unknown branch target", () => {
    const graph = validGraph();
    graph.stages![0].nextStageKey = "MISSING";
    expect(validateScenarioGraph(graph).errors.join(" ")).toContain("next stage \"MISSING\" does not exist");
  });

  it("rejects a critical answer that is not unsafe", () => {
    const graph = validGraph();
    graph.stages![1].questions![0].answers![1].isUnsafe = false;
    const result = validateScenarioGraph(graph);
    expect(result.errors.join(" ")).toContain("a critical error must also be marked unsafe");
  });

  it("rejects an unsafe answer that awards positive points", () => {
    const graph = validGraph();
    graph.stages![1].questions![0].answers![1].scoreDelta = 5;
    const result = validateScenarioGraph(graph);
    expect(result.errors.join(" ")).toContain("cannot award positive points");
  });

  it("rejects multiple correct answers in a single-choice question", () => {
    const graph = validGraph();
    graph.stages![1].questions![0].answers![1].isCorrect = true;
    graph.stages![1].questions![0].answers![1].isUnsafe = false;
    graph.stages![1].questions![0].answers![1].isCritical = false;
    const result = validateScenarioGraph(graph);
    expect(result.errors.join(" ")).toContain("can only have one correct answer");
  });

  it("warns instead of failing when a narrative stage contains questions", () => {
    const graph = validGraph();
    graph.stages![0].questions = graph.stages![1].questions;
    const result = validateScenarioGraph(graph);
    expect(result.errors).toEqual([]);
    expect(result.warnings.join(" ")).toContain("has questions but is marked as a narrative stage");
  });
});

describe("branch resolution", () => {
  const stages: BranchStage[] = [
    { key: "INTRO", isDecision: false, questions: [] },
    { key: "A", isDecision: true, questions: [{ id: "q1" }] },
    { key: "B", isDecision: false, questions: [] },
  ];

  it("prefers an explicit answer branch", () => {
    expect(resolveNextStageKey({ stages, index: 0, visited: new Set(["INTRO"]), answeredQuestionIds: new Set(), preferred: "B" })).toBe("B");
  });

  it("walks forward to the next unvisited stage", () => {
    expect(resolveNextStageKey({ stages, index: 0, visited: new Set(["INTRO"]), answeredQuestionIds: new Set() })).toBe("A");
  });

  it("skips a visited non-decision target", () => {
    expect(resolveNextStageKey({ stages, index: 0, visited: new Set(["INTRO", "B"]), answeredQuestionIds: new Set(), preferred: "B" })).toBe("A");
  });

  it("allows a loop back to a visited decision with an unanswered question", () => {
    expect(resolveNextStageKey({ stages, index: 2, visited: new Set(["INTRO", "B", "A"]), answeredQuestionIds: new Set(), preferred: "A" })).toBe("A");
  });

  it("does not loop to a visited decision after its question was answered", () => {
    expect(resolveNextStageKey({ stages, index: 2, visited: new Set(["INTRO", "B", "A"]), answeredQuestionIds: new Set(["q1"]), preferred: "A" })).toBe(null);
  });

  it("returns null after the final unvisited stage", () => {
    expect(resolveNextStageKey({ stages, index: 2, visited: new Set(["INTRO", "A", "B"]), answeredQuestionIds: new Set(["q1"]), preferred: null })).toBe(null);
  });
});
