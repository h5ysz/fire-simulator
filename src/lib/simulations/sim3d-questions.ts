// GCC LAB Fire Simulator — optional post-simulator questions
// =====================================================================
// When the administrator enables questions (SystemSetting defaults,
// questionsEnabled, default OFF), the trainee answers 5 knowledge
// questions AFTER the 3D simulator and before the final result.
// Final score = 70% simulator + 30% questions; pass >= 70 and the
// fire must be out; a simulator critical fail fails overall.
// Pure/DB-free so weighting + grading are unit-tested directly.
// The pending state lives in the attempt's existing answers JSON
// (no schema change); correct answers never leave the server.

export interface Sim3dQuestion {
  id: string;
  textEn: string;
  textAr: string;
  options: Array<{ id: string; en: string; ar: string }>;
  correctId: string;
}

export const SIM3D_QUESTIONS: Sim3dQuestion[] = [
  {
    id: "water-on-oil",
    textEn: "A pan of cooking oil is on fire. What happens if you pour water on it?",
    textAr: "قدر زيت طهي مشتعل. ماذا يحدث إذا صببت الماء عليه؟",
    options: [
      { id: "a", en: "It cools the oil and puts the fire out safely", ar: "يبرّد الزيت ويطفئ الحريق بأمان" },
      { id: "b", en: "It can erupt into a fireball and spread burning oil", ar: "قد ينفجر على شكل كرة نار وينشر الزيت المشتعل" },
      { id: "c", en: "Nothing happens", ar: "لا يحدث شيء" },
    ],
    correctId: "b",
  },
  {
    id: "extinguisher-type",
    textEn: "Which extinguisher is correct for a cooking-oil fire (Class F/K)?",
    textAr: "ما الطفاية الصحيحة لحريق زيوت الطهي (الفئة F/K)؟",
    options: [
      { id: "a", en: "Water", ar: "الماء" },
      { id: "b", en: "Wet chemical", ar: "الكيميائية الرطبة" },
      { id: "c", en: "Foam jet aimed into the pan", ar: "رغوة تُوجَّه بقوة داخل القدر" },
    ],
    correctId: "b",
  },
  {
    id: "gas-isolation",
    textEn: "When it is safe to reach, what should you do about the heat/gas source?",
    textAr: "عندما يكون الوصول آمنًا، ماذا تفعل بمصدر الحرارة/الغاز؟",
    options: [
      { id: "a", en: "Leave it on so the oil stays hot", ar: "أتركه يعمل ليبقى الزيت ساخنًا" },
      { id: "b", en: "Isolate it from the side, never reaching over the flames", ar: "أعزله من الجانب، دون مدّ اليد فوق اللهب أبدًا" },
      { id: "c", en: "Move the burning pan to the sink first", ar: "أنقل القدر المشتعل إلى المغسلة أولًا" },
    ],
    correctId: "b",
  },
  {
    id: "pass-order",
    textEn: "What is the correct PASS order?",
    textAr: "ما ترتيب PASS الصحيح؟",
    options: [
      { id: "a", en: "Squeeze, aim, pull the pin, sweep", ar: "الضغط، التوجيه، سحب المسمار، التحريك" },
      { id: "b", en: "Pull the pin, aim at the base, squeeze, sweep side to side", ar: "سحب المسمار، التوجيه لقاعدة الحريق، الضغط، التحريك يمينًا ويسارًا" },
      { id: "c", en: "Aim at the top of the flames, squeeze, pull the pin", ar: "التوجيه لأعلى اللهب، الضغط، سحب المسمار" },
    ],
    correctId: "b",
  },
  {
    id: "withdrawal",
    textEn: "The extinguisher is empty and the fire is still burning. What do you do?",
    textAr: "فرغت الطفاية والحريق ما زال مشتعلًا. ماذا تفعل؟",
    options: [
      { id: "a", en: "Keep trying with water from the tap", ar: "أواصل المحاولة بماء الصنبور" },
      { id: "b", en: "Withdraw, close the door if safe, raise the alarm and evacuate", ar: "أنسحب، وأغلق الباب إن كان آمنًا، وأطلق الإنذار وأخلي المكان" },
      { id: "c", en: "Carry the pan outside", ar: "أحمل القدر إلى الخارج" },
    ],
    correctId: "b",
  },
];

/** Questions as sent to the trainee — no correct answers. */
export function publicSim3dQuestions() {
  return SIM3D_QUESTIONS.map((q) => ({
    id: q.id,
    textEn: q.textEn,
    textAr: q.textAr,
    options: q.options,
  }));
}

export interface Sim3dQuestionsGrade {
  correct: number;
  total: number;
  scorePercent: number;
  detail: Array<{ id: string; selectedId: string | null; correct: boolean }>;
}

/** Grades submitted answers ({questionId: optionId}); unknown ids ignored. */
export function gradeSim3dQuestions(input: unknown): Sim3dQuestionsGrade {
  const answers =
    input && typeof input === "object" && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {};
  const detail = SIM3D_QUESTIONS.map((q) => {
    const selected = answers[q.id];
    const selectedId = typeof selected === "string" ? selected : null;
    return { id: q.id, selectedId, correct: selectedId === q.correctId };
  });
  const correct = detail.filter((d) => d.correct).length;
  return {
    correct,
    total: SIM3D_QUESTIONS.length,
    scorePercent: Math.round((correct / SIM3D_QUESTIONS.length) * 100),
    detail,
  };
}

export const SIM3D_SIM_WEIGHT = 0.7;
export const SIM3D_QUESTIONS_WEIGHT = 0.3;

/** Final weighted score/pass when questions are enabled. */
export function combineSim3dScores(input: {
  simulatorScore: number;
  questionsScorePercent: number;
  fireOut: boolean;
  criticalFail: boolean;
}): { finalScore: number; passed: boolean } {
  const finalScore = Math.round(
    input.simulatorScore * SIM3D_SIM_WEIGHT +
      input.questionsScorePercent * SIM3D_QUESTIONS_WEIGHT,
  );
  return {
    finalScore,
    passed: input.fireOut && !input.criticalFail && finalScore >= 70,
  };
}

// ── Pending-questions state in answers JSON ────────────────────────────

export interface Sim3dPendingQuestions {
  sim3dPendingQuestions: {
    scenarioCode: string;
    submittedAt: string;
    /** Server-computed simulator mapping, frozen at simulator submit. */
    mapping: unknown;
  };
}

export function buildPendingQuestionsAnswers(
  existingAnswersJson: string,
  scenarioCode: string,
  mapping: unknown,
  now: Date,
): string {
  const parsed = JSON.parse(existingAnswersJson) as Record<string, unknown>;
  return JSON.stringify({
    ...parsed,
    sim3dPendingQuestions: {
      scenarioCode,
      submittedAt: now.toISOString(),
      mapping,
    },
  });
}

export function readPendingQuestions(
  answers: string | null | undefined,
): Sim3dPendingQuestions["sim3dPendingQuestions"] | null {
  if (!answers) return null;
  try {
    const parsed = JSON.parse(answers) as Partial<Sim3dPendingQuestions>;
    const pending = parsed?.sim3dPendingQuestions;
    if (pending && typeof pending.scenarioCode === "string" && pending.mapping) {
      return pending;
    }
  } catch {
    // Not JSON / legacy answers: no pending questions.
  }
  return null;
}
