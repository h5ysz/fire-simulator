// GCC LAB Fire Simulator — stage branch resolution
// =====================================================================
// Pure helper, kept out of the database layer so the routing rules can be
// unit-tested. The runner, the API and the tests all share this one function.

export interface BranchStage {
  key: string;
  isDecision: boolean;
  questions: Array<{ id: string }>;
}

/**
 * Works out which stage follows the current one.
 *
 *  1. An explicit target (chosen answer, then stage `nextStageKey`) wins.
 *  2. A target already visited is skipped, unless it still has an unanswered
 *     question — that lets an answer deliberately loop back to a decision.
 *  3. Otherwise walk forward to the next unvisited stage in order.
 *
 * `null` means "no stage left", i.e. the attempt is finished.
 */
export function resolveNextStageKey(params: {
  stages: BranchStage[];
  index: number;
  visited: Set<string>;
  answeredQuestionIds: Set<string>;
  preferred?: string | null;
}): string | null {
  const { stages, index, visited, answeredQuestionIds, preferred } = params;

  const hasOpenQuestion = (key: string) => {
    const candidate = stages.find((item) => item.key === key);
    if (!candidate || !candidate.isDecision) return false;
    return candidate.questions.some((question) => !answeredQuestionIds.has(question.id));
  };

  const nextInOrder = () =>
    stages.slice(index + 1).find((candidate) => !visited.has(candidate.key))?.key ?? null;

  if (preferred && (!visited.has(preferred) || hasOpenQuestion(preferred))) return preferred;
  return nextInOrder();
}
