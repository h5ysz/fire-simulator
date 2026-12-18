// GCC LAB Fire Simulator — scenario authoring rules
// =====================================================================
// Pure functions shared by the scenario API, the editor UI and the tests:
//   - the approval state machine
//   - validation of an authoring payload
//   - safe serialisation helpers
//
// No database access here, so every rule is directly unit-testable.

export const SCENARIO_STATUSES = [
  "DRAFT",
  "PENDING_REVIEW",
  "APPROVED",
  "PUBLISHED",
  "ARCHIVED",
] as const;

export type ScenarioStatusValue = (typeof SCENARIO_STATUSES)[number];

export const SCENARIO_STATUS_LABELS: Record<ScenarioStatusValue, { en: string; ar: string }> = {
  DRAFT: { en: "Draft", ar: "مسودة" },
  PENDING_REVIEW: { en: "Pending review", ar: "بانتظار المراجعة" },
  APPROVED: { en: "Approved", ar: "معتمد" },
  PUBLISHED: { en: "Published", ar: "منشور" },
  ARCHIVED: { en: "Archived", ar: "مؤرشف" },
};

export type WorkflowAction = "submit" | "approve" | "return" | "publish" | "archive" | "revise";

interface Transition {
  from: ScenarioStatusValue[];
  to: ScenarioStatusValue;
  needsApprove?: boolean;
  adminOnly?: boolean;
  /** Editing an approved/published scenario forks a new draft version. */
  forks?: boolean;
}

export const WORKFLOW_TRANSITIONS: Record<WorkflowAction, Transition> = {
  submit: { from: ["DRAFT"], to: "PENDING_REVIEW" },
  approve: { from: ["PENDING_REVIEW"], to: "APPROVED", needsApprove: true },
  return: { from: ["PENDING_REVIEW"], to: "DRAFT", needsApprove: true },
  publish: { from: ["APPROVED"], to: "PUBLISHED", needsApprove: true, adminOnly: true },
  archive: { from: ["PUBLISHED", "APPROVED"], to: "ARCHIVED", adminOnly: true },
  revise: { from: ["APPROVED", "PUBLISHED", "ARCHIVED"], to: "DRAFT", forks: true },
};

export interface WorkflowCheck {
  ok: boolean;
  error?: string;
  code?: string;
}

/** Validates a transition. Role facts are derived server-side, never trusted. */
export function checkWorkflowTransition(
  action: string,
  status: ScenarioStatusValue,
  opts: { canApprove: boolean; isAdmin: boolean },
): WorkflowCheck {
  const transition = WORKFLOW_TRANSITIONS[action as WorkflowAction];
  if (!transition) return { ok: false, error: "Unknown workflow action", code: "UNKNOWN_ACTION" };
  if (!transition.from.includes(status)) {
    return { ok: false, error: `Action "${action}" is not allowed from status ${status}`, code: "INVALID_TRANSITION" };
  }
  if (transition.needsApprove && !opts.canApprove) {
    return { ok: false, error: "Approval permission required", code: "FORBIDDEN" };
  }
  if (transition.adminOnly && !opts.isAdmin) {
    return { ok: false, error: "Only the system administrator can perform this action", code: "FORBIDDEN" };
  }
  return { ok: true };
}

/** Only drafts can be edited in place; anything else must be revised (forked). */
export function isEditableStatus(status: string): boolean {
  return status === "DRAFT";
}

// ── Graph payloads ────────────────────────────────────────────────────────

export interface AnswerInput {
  text?: string;
  textAr?: string;
  order?: number;
  isCorrect?: boolean;
  scoreDelta?: number;
  isCritical?: boolean;
  nextStageKey?: string | null;
  outcomeMediaId?: string | null;
  consequence?: string | null;
  consequenceAr?: string | null;
  isUnsafe?: boolean;
}

export interface QuestionInput {
  type?: string;
  text?: string;
  textAr?: string;
  points?: number;
  order?: number;
  explanation?: string | null;
  explanationAr?: string | null;
  isActive?: boolean;
  answers?: AnswerInput[];
}

export interface StageInput {
  key?: string;
  order?: number;
  title?: string;
  titleAr?: string;
  narrative?: string;
  narrativeAr?: string;
  mediaId?: string | null;
  audioMediaId?: string | null;
  isDecision?: boolean;
  timeLimitSec?: number | null;
  atmosphere?: string | null;
  nextStageKey?: string | null;
  questions?: QuestionInput[];
}

export interface ScenarioGraphInput {
  title?: string;
  titleAr?: string;
  description?: string | null;
  descriptionAr?: string | null;
  category?: string;
  fireClass?: string | null;
  difficulty?: string;
  durationMinutes?: number;
  passScore?: number;
  maxAttempts?: number;
  retakeCooldownHours?: number;
  criticalFailEnabled?: boolean;
  coverImageUrl?: string | null;
  sceneVideoUrl?: string | null;
  scene?: string | null;
  stages?: StageInput[];
}

export interface ValidationResult {
  errors: string[];
  warnings: string[];
}

const STAGE_KEY = /^[A-Z][A-Z0-9_]{0,39}$/;
export const QUESTION_TYPES = [
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "TRUE_FALSE",
  "HAZARD_ID",
  "SEQUENCE",
  "DECISION",
] as const;
const QUESTION_TYPE_SET = new Set<string>(QUESTION_TYPES);

const ATMOSPHERES = new Set(["NONE", "SMOKE", "FLAME", "SPARKS", "SMOKE_AND_FLAME"]);

/**
 * Validates an authoring payload. Returns every problem at once so the editor
 * can show a complete list instead of one error per save attempt.
 */
export function validateScenarioGraph(graph: ScenarioGraphInput): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!graph.title?.trim()) errors.push("English title is required");
  if (!graph.titleAr?.trim()) errors.push("Arabic title is required");
  if (!graph.category?.trim()) errors.push("Category is required");

  const duration = graph.durationMinutes ?? 15;
  if (!Number.isFinite(duration) || duration < 1 || duration > 240) {
    errors.push("Duration must be between 1 and 240 minutes");
  }
  const passScore = graph.passScore ?? 80;
  if (!Number.isFinite(passScore) || passScore < 1 || passScore > 100) {
    errors.push("Pass score must be between 1 and 100");
  }
  const attempts = graph.maxAttempts ?? 1;
  if (!Number.isFinite(attempts) || attempts < 1 || attempts > 10) {
    errors.push("Max attempts must be between 1 and 10");
  }
  const cooldown = graph.retakeCooldownHours ?? 0;
  if (!Number.isFinite(cooldown) || cooldown < 0 || cooldown > 720) {
    errors.push("Retake cooldown must be between 0 and 720 hours");
  }

  const stages = graph.stages ?? [];
  if (stages.length < 2) errors.push("A scenario needs at least two stages");

  const keys = new Set<string>();
  for (const [i, stage] of stages.entries()) {
    const label = `Stage ${i + 1}`;
    const key = (stage.key ?? "").trim();
    if (!STAGE_KEY.test(key)) {
      errors.push(`${label}: key must be uppercase letters/digits/underscore (e.g. INTRO)`);
    } else if (keys.has(key)) {
      errors.push(`${label}: duplicate stage key "${key}"`);
    } else {
      keys.add(key);
    }
    if (!stage.title?.trim()) errors.push(`${label}: English title is required`);
    if (!stage.titleAr?.trim()) errors.push(`${label}: Arabic title is required`);
    if (!stage.narrative?.trim()) errors.push(`${label}: English narrative is required`);
    if (!stage.narrativeAr?.trim()) errors.push(`${label}: Arabic narrative is required`);
    if (stage.atmosphere && !ATMOSPHERES.has(stage.atmosphere)) {
      errors.push(`${label}: unknown atmosphere preset "${stage.atmosphere}"`);
    }
  }

  // Second pass: branch targets need the full key set.
  for (const [i, stage] of stages.entries()) {
    const label = `Stage ${i + 1} (${stage.key ?? "?"})`;
    if (stage.nextStageKey && !keys.has(stage.nextStageKey)) {
      errors.push(`${label}: next stage "${stage.nextStageKey}" does not exist`);
    }
    if (stage.nextStageKey && stage.nextStageKey === stage.key) {
      errors.push(`${label}: a stage cannot lead to itself`);
    }
    const questions = (stage.questions ?? []).filter((q) => q.isActive !== false);
    if (stage.isDecision && questions.length === 0) {
      errors.push(`${label}: a decision stage needs at least one question`);
    }
    if (!stage.isDecision && questions.length > 0) {
      warnings.push(`${label}: has questions but is marked as a narrative stage`);
    }

    for (const [qi, question] of questions.entries()) {
      const qLabel = `${label} question ${qi + 1}`;
      const type = question.type ?? "SINGLE_CHOICE";
      if (!QUESTION_TYPE_SET.has(type)) errors.push(`${qLabel}: unknown question type`);
      if (!question.text?.trim()) errors.push(`${qLabel}: English text is required`);
      if (!question.textAr?.trim()) errors.push(`${qLabel}: Arabic text is required`);
      const points = question.points ?? 10;
      if (!Number.isFinite(points) || points < 1 || points > 1000) {
        errors.push(`${qLabel}: points must be between 1 and 1000`);
      }
      const answers = question.answers ?? [];
      if (answers.length < 2) errors.push(`${qLabel}: at least two answers are required`);
      const correct = answers.filter((a) => a.isCorrect);
      if (correct.length === 0) errors.push(`${qLabel}: at least one correct answer is required`);
      if (type === "SINGLE_CHOICE" && correct.length > 1) {
        errors.push(`${qLabel}: a single-choice question can only have one correct answer`);
      }

      for (const [ai, answer] of answers.entries()) {
        const aLabel = `${qLabel} answer ${ai + 1}`;
        if (!answer.text?.trim()) errors.push(`${aLabel}: English text is required`);
        if (!answer.textAr?.trim()) errors.push(`${aLabel}: Arabic text is required`);
        if (answer.isCorrect && answer.isUnsafe) {
          errors.push(`${aLabel}: cannot be both correct and unsafe`);
        }
        if (answer.isCritical && !answer.isUnsafe) {
          errors.push(`${aLabel}: a critical error must also be marked unsafe`);
        }
        if (answer.isUnsafe && (answer.scoreDelta ?? 0) > 0) {
          errors.push(`${aLabel}: an unsafe answer cannot award positive points`);
        }
        if (answer.nextStageKey && !keys.has(answer.nextStageKey)) {
          errors.push(`${aLabel}: branch target "${answer.nextStageKey}" does not exist`);
        }
      }
    }
  }

  const hasDecision = stages.some((s) => s.isDecision && (s.questions ?? []).some((q) => q.isActive !== false));
  if (!hasDecision) warnings.push("The scenario has no decision stage — assessments need at least one");

  return { errors, warnings };
}

// ── Serialisation ─────────────────────────────────────────────────────────

export interface ParsedAnswer {
  id: string;
  text: string;
  textAr: string;
  order: number;
  isCorrect: boolean;
  scoreDelta: number;
  isCritical: boolean;
  nextStageKey: string | null;
  consequence: string | null;
  consequenceAr: string | null;
  isUnsafe: boolean;
}

export interface ParsedQuestion {
  id: string;
  type: string;
  text: string;
  textAr: string;
  points: number;
  order: number;
  explanation: string | null;
  explanationAr: string | null;
  isActive: boolean;
  answers: ParsedAnswer[];
}

export interface ParsedStage {
  id: string;
  key: string;
  order: number;
  title: string;
  titleAr: string;
  narrative: string;
  narrativeAr: string;
  mediaId: string | null;
  isDecision: boolean;
  timeLimitSec: number | null;
  atmosphere: string | null;
  nextStageKey: string | null;
  questions: ParsedQuestion[];
}

/** Nested, stable shape for the library UI (answers included). */
export function serializeScenario<T extends { stages?: ParsedStage[]; media?: unknown[] }>(row: T) {
  return {
    ...row,
    stages: [...(row.stages ?? [])]
      .sort((a, b) => a.order - b.order)
      .map((stage) => ({
        ...stage,
        questions: [...(stage.questions ?? [])]
          .sort((a, b) => a.order - b.order)
          .map((question) => ({
            ...question,
            answers: [...(question.answers ?? [])].sort((a, b) => a.order - b.order),
          })),
      })),
    media: row.media ?? [],
  };
}

/**
 * Trainee-safe serialisation: strips every grading flag (isCorrect,
 * scoreDelta, critical/unsafe, branch target, consequence, explanation)
 * so a published scenario fetched by a trainee account leaks no answers.
 */
export function serializeScenarioForTrainee<T extends { stages?: ParsedStage[]; media?: unknown[] }>(row: T) {
  const full = serializeScenario(row);
  return {
    ...full,
    stages: full.stages.map((stage) => ({
      ...stage,
      questions: stage.questions.map((question) => ({
        ...question,
        explanation: null,
        explanationAr: null,
        answers: question.answers.map((answer) => ({
          id: answer.id,
          text: answer.text,
          textAr: answer.textAr,
          order: answer.order,
        })),
      })),
    })),
  };
}

/** Cheap server-side shape guard — JSON columns must never crash a request. */
export function safeJsonArray<T>(value: string | null | undefined, fallback: T[] = []): T[] {
  if (!value) return fallback;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

export function safeJsonObject<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}
