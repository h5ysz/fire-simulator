// GCC LAB Fire Simulator — grading rules
// =====================================================================
// Pure, framework-free scoring so the same rules run in the API, the tests
// and (for previews only) the UI. The browser never receives correct flags.

export type Grade = "EXCELLENT" | "VERY_GOOD" | "GOOD" | "PASS" | "FAIL";

export interface ResponseScore {
  /** Points actually awarded (may be negative for unsafe decisions). */
  score: number;
  /** Points this question was worth when the decision was made. */
  maxPoints: number;
  isCritical?: boolean;
}

export interface GradeOutcome {
  rawScore: number;
  maxScore: number;
  scorePercent: number;
  criticalFail: boolean;
  passed: boolean;
  grade: Grade;
}

export interface GradeOptions {
  passScore: number;
  criticalFailEnabled: boolean;
  /** Legacy decision-flow timeout flag (3D rooms: combined score
   *  only, withdrawn/incomplete capped at 69 — no hidden gates). */
  timedOut?: boolean;
}

export const GRADE_THRESHOLDS: Array<{ min: number; grade: Grade }> = [
  { min: 90, grade: "EXCELLENT" },
  { min: 80, grade: "VERY_GOOD" },
  { min: 70, grade: "GOOD" },
];

/** Yaser's rule: pass/fail is the final (combined) score only. */
export const FINAL_PASS_SCORE = 70;
export function passedForFinalScore(scorePercent: number | null | undefined, storedPassed?: boolean | null, grade?: string | null): boolean | null {
  if (grade === "TRAINING") return storedPassed ?? null;
  if (typeof scorePercent === "number") return scorePercent >= FINAL_PASS_SCORE;
  return storedPassed ?? null;
}
export type ResultStatus = "PASS" | "FAIL" | "WITHDRAWN" | "TRAINING";
/** «منسحب / Withdrawn»: left before completing the mission — distinct
 * from fail, never a pass. Derived from the stored sim3d record. */
export function readWithdrawnStatus(answers: string | null | undefined): boolean {
  if (!answers) return false;
  try {
    const parsed = JSON.parse(answers) as { sim3d?: { withdrawnStatus?: unknown; endedBy?: unknown; missionComplete?: unknown; deductions?: Array<{ code?: string }> } };
    const sim = parsed.sim3d;
    if (!sim) return false;
    if (sim.withdrawnStatus === true) return true;
    if (sim.endedBy !== "withdrawn") return false;
    if (sim.missionComplete === true) return false;
    return (sim.deductions ?? []).some((d) => d.code === "UNJUSTIFIED_WITHDRAWAL" || d.code === "MISSION_NOT_COMPLETED");
  } catch { return false; }
}
export function resultStatusFor(input: { passed?: boolean | null; grade?: string | null; withdrawn?: boolean }): ResultStatus {
  if (input.grade === "TRAINING") return "TRAINING";
  if (input.withdrawn) return "WITHDRAWN";
  return input.passed ? "PASS" : "FAIL";
}
export function gradeForFinalScore(scorePercent: number | null | undefined, storedGrade?: string | null): string {
  if (storedGrade === "TRAINING") return storedGrade;
  if (typeof scorePercent === "number") return gradeForPercent(scorePercent, FINAL_PASS_SCORE);
  return storedGrade ?? "FAIL";
}

export function gradeForPercent(percent: number, passScore: number): Grade {
  if (percent < passScore) return "FAIL";
  for (const band of GRADE_THRESHOLDS) {
    if (percent >= band.min) return band.grade;
  }
  return "PASS";
}

export function gradeResponses(responses: ResponseScore[], options: GradeOptions): GradeOutcome {
  const maxScore = responses.reduce((total, response) => total + Math.max(0, response.maxPoints), 0);
  const rawScore = responses.reduce((total, response) => total + response.score, 0);
  const scorePercent =
    maxScore > 0 ? Math.max(0, Math.min(100, Math.round((rawScore / maxScore) * 100))) : 0;
  const criticalFail =
    Boolean(options.criticalFailEnabled) && responses.some((response) => Boolean(response.isCritical));
  const passed = !criticalFail && !options.timedOut && maxScore > 0 && scorePercent >= options.passScore;
  return {
    rawScore,
    maxScore,
    scorePercent,
    criticalFail,
    passed,
    grade: passed ? gradeForPercent(scorePercent, options.passScore) : "FAIL",
  };
}

/**
 * Score for one question. Single-select questions use the answer's scoreDelta
 * (falling back to the question points when it is correct). Multi-select is
 * only correct when the selected set exactly matches the correct set.
 */
export function scoreQuestion(
  question: { points: number; type: string },
  answers: Array<{ id: string; isCorrect: boolean; scoreDelta: number; isCritical: boolean; isUnsafe: boolean }>,
  selectedIds: string[],
): { correct: boolean; score: number; maxPoints: number; isCritical: boolean } {
  const selected = answers.filter((answer) => selectedIds.includes(answer.id));
  const correctAnswers = answers.filter((answer) => answer.isCorrect);
  const maxPoints = Math.max(1, question.points);

  if (selected.length === 0) {
    return { correct: false, score: 0, maxPoints, isCritical: false };
  }

  if (question.type === "MULTIPLE_CHOICE") {
    const selectedSet = new Set(selected.map((answer) => answer.id));
    const correctSet = new Set(correctAnswers.map((answer) => answer.id));
    const exact =
      selectedSet.size === correctSet.size && [...selectedSet].every((id) => correctSet.has(id));
    const isCritical = selected.some((answer) => answer.isCritical);
    if (exact) return { correct: true, score: maxPoints, maxPoints, isCritical: false };
    const penalty = selected.reduce((total, answer) => total + (answer.scoreDelta < 0 ? answer.scoreDelta : 0), 0);
    return { correct: false, score: penalty, maxPoints, isCritical };
  }

  const answer = selected[0];
  const correct = Boolean(answer.isCorrect);
  // Positive scoreDelta on a correct answer means partial credit; zero/negative
  // means "award the full question value".
  const score = correct
    ? answer.scoreDelta > 0
      ? Math.min(answer.scoreDelta, maxPoints)
      : maxPoints
    : Math.min(0, answer.scoreDelta < 0 ? answer.scoreDelta : 0);
  return { correct, score, maxPoints, isCritical: Boolean(answer.isCritical) };
}

/** Deterministic shuffle used by "randomise stage order" settings. */
export function shuffled<T>(items: T[], seed = 1): T[] {
  const output = [...items];
  let state = seed % 2147483647 || 1;
  for (let i = output.length - 1; i > 0; i -= 1) {
    state = (state * 16807) % 2147483647;
    const j = state % (i + 1);
    [output[i], output[j]] = [output[j], output[i]];
  }
  return output;
}

/** Competency mapping used in the printed report. */
export const COMPETENCY_BY_TYPE: Record<string, { en: string; ar: string }> = {
  HAZARD_ID: { en: "Hazard recognition", ar: "التعرف على المخاطر" },
  DECISION: { en: "Decision making under pressure", ar: "اتخاذ القرار تحت الضغط" },
  SEQUENCE: { en: "Correct procedural order", ar: "الترتيب الصحيح للإجراءات" },
  TRUE_FALSE: { en: "Fire-safety knowledge", ar: "معرفة السلامة من الحرائق" },
  SINGLE_CHOICE: { en: "Fire-safety knowledge", ar: "معرفة السلامة من الحرائق" },
  MULTIPLE_CHOICE: { en: "Hazard awareness", ar: "الوعي بالمخاطر" },
};
