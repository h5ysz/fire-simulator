// GCC LAB Fire Simulator — optional post-simulator questions
// =====================================================================
// When the administrator enables questions (SystemSetting defaults,
// questionsEnabled, default OFF), the trainee answers the editable
// question bank (defaults.sim3dQuestions, 1-10 questions; the 5 below
// are the factory default) AFTER the 3D simulator and before the
// final result. The bank is frozen into the pending attempt at
// simulator submit, so editing it mid-attempt cannot break grading.
// Final score = 70% simulator + 30% questions; pass >= 70 and the
// fire must be out; a simulator critical fail fails overall.
// Pure/DB-free so weighting + grading are unit-tested directly.
// The pending state lives in the attempt's existing answers JSON
// (no schema change); correct answers never leave the server.
//
// Banks are keyed by scenarioCode: the kitchen bank is admin-editable
// (defaults.sim3dQuestions, factory default SIM3D_QUESTIONS); the panel
// room uses its code bank below until an editor exists for it. Either
// way the bank is frozen into the pending attempt at submit time.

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


export const SIM3D_PANEL_QUESTIONS: Sim3dQuestion[] = [
  {
    id: "panel-water-danger",
    textEn: "A distribution panel is arcing and still live. What happens if you spray water on it?",
    textAr: "لوحة توزيع تُحدث قوسًا كهربائيًا وما زالت حية. ماذا يحدث إذا رششت الماء عليها؟",
    options: [
      { id: "a", en: "Water cools the cables and is the fastest option", ar: "الماء يبرّد الكابلات وهو الخيار الأسرع" },
      { id: "b", en: "Water conducts electricity — serious shock hazard; never use it before isolation", ar: "الماء موصل للكهرباء — خطر صعق شديد؛ لا تستخدمه أبدًا قبل العزل" },
      { id: "c", en: "Water is fine if you stand far enough away", ar: "الماء مقبول إذا وقفت بعيدًا بما يكفي" },
    ],
    correctId: "b",
  },
  {
    id: "panel-co2-choice",
    textEn: "Which extinguisher is preferred for an electrical panel fire?",
    textAr: "ما الطفاية المفضلة لحريق لوحة كهرباء؟",
    options: [
      { id: "a", en: "Water", ar: "الماء" },
      { id: "b", en: "CO₂ — non-conductive and leaves no residue (ABC powder also works but damages electronics)", ar: "CO₂ — غير موصل ولا يترك رواسب (بودرة ABC تعمل أيضًا لكنها تتلف الإلكترونيات)" },
      { id: "c", en: "Wet chemical", ar: "الكيميائية الرطبة" },
    ],
    correctId: "b",
  },
  {
    id: "panel-isolation-first",
    textEn: "The main breaker is safely reachable away from the arcing panel. What do you do first?",
    textAr: "القاطع الرئيسي يمكن الوصول إليه بأمان بعيدًا عن اللوحة المشتعلة. ماذا تفعل أولًا؟",
    options: [
      { id: "a", en: "Open the panel door to see the fault", ar: "أفتح باب اللوحة لرؤية العطل" },
      { id: "b", en: "Raise the alarm and isolate power at the main breaker if safe", ar: "أطلق الإنذار وأعزل التيار من القاطع الرئيسي إن كان آمنًا" },
      { id: "c", en: "Start spraying immediately, isolation can wait", ar: "أبدأ الرش فورًا، والعزل يمكن أن ينتظر" },
    ],
    correctId: "b",
  },
  {
    id: "panel-arc-distance",
    textEn: "Where should you stand while a panel is arcing?",
    textAr: "أين تقف أثناء حدوث قوس كهربائي في اللوحة؟",
    options: [
      { id: "a", en: "Directly in front of the panel, close, for the best aim", ar: "مباشرة أمام اللوحة وقريبًا منها لأفضل توجيه" },
      { id: "b", en: "Outside the marked arc-flash zone, to the side, at a safe distance with the exit behind you", ar: "خارج منطقة القوس المحددة، من الجانب، على مسافة آمنة والمخرج خلفك" },
      { id: "c", en: "Behind the panel", ar: "خلف اللوحة" },
    ],
    correctId: "b",
  },
  {
    id: "panel-withdrawal",
    textEn: "Arcing continues, you cannot isolate, and your extinguisher is empty. What do you do?",
    textAr: "القوس مستمر، ولا تستطيع العزل، وطفايتك فرغت. ماذا تفعل؟",
    options: [
      { id: "a", en: "Try water from the nearest tap", ar: "أجرّب الماء من أقرب صنبور" },
      { id: "b", en: "Withdraw, close the door if safe, ensure the alarm is raised and evacuate", ar: "أنسحب، وأغلق الباب إن كان آمنًا، وأتأكد من إطلاق الإنذار وأخلي المكان" },
      { id: "c", en: "Open the panel and pull the cables out", ar: "أفتح اللوحة وأسحب الكابلات" },
    ],
    correctId: "b",
  },
];

/** Question bank for a scenario (kitchen bank is the legacy default). */
export function getSim3dQuestions(scenarioCode?: string): Sim3dQuestion[] {
  return scenarioCode === "ELECTRICAL_PANEL_FIRE" ? SIM3D_PANEL_QUESTIONS : SIM3D_QUESTIONS;
}

export const SIM3D_QUESTIONS_MIN = 1;
export const SIM3D_QUESTIONS_MAX = 10;
export const SIM3D_OPTIONS_MIN = 2;
export const SIM3D_OPTIONS_MAX = 6;

export interface Sim3dBankError { en: string; ar: string }
export type Sim3dBankValidation =
  | { ok: true; questions: Sim3dQuestion[] }
  | { ok: false; errors: Sim3dBankError[] };

const OPTION_IDS = ["a", "b", "c", "d", "e", "f"];
const MAX_TEXT = 500;

function cleanText(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, MAX_TEXT) : "";
}

/**
 * Validates + normalises an admin-edited question bank. Used by the
 * admin editor (client), the settings save endpoint (server — junk is
 * rejected, never stored) and pending-attempt reads. Option ids are
 * re-lettered by position; the correct answer may arrive as correctId
 * or correctIndex. Question ids are kept when unique, else generated.
 */
export function validateSim3dQuestionBank(input: unknown): Sim3dBankValidation {
  const errors: Sim3dBankError[] = [];
  if (!Array.isArray(input) || input.length < SIM3D_QUESTIONS_MIN) {
    return { ok: false, errors: [{ en: "Add at least one question.", ar: "أضف سؤالًا واحدًا على الأقل." }] };
  }
  if (input.length > SIM3D_QUESTIONS_MAX) {
    return { ok: false, errors: [{ en: `At most ${SIM3D_QUESTIONS_MAX} questions are allowed.`, ar: `الحد الأقصى ${SIM3D_QUESTIONS_MAX} أسئلة.` }] };
  }
  const usedIds = new Set<string>();
  const questions: Sim3dQuestion[] = [];
  input.forEach((raw, qi) => {
    const q = (raw ?? {}) as Record<string, unknown>;
    const labelEn = `Question ${qi + 1}`;
    const labelAr = `السؤال ${qi + 1}`;
    const textEn = cleanText(q.textEn);
    const textAr = cleanText(q.textAr);
    if (!textAr) errors.push({ en: `${labelEn}: Arabic text is required.`, ar: `${labelAr}: النص العربي مطلوب.` });
    if (!textEn) errors.push({ en: `${labelEn}: English text is required.`, ar: `${labelAr}: النص الإنجليزي مطلوب.` });
    const rawOptions = Array.isArray(q.options) ? q.options : [];
    if (rawOptions.length < SIM3D_OPTIONS_MIN) {
      errors.push({ en: `${labelEn}: at least ${SIM3D_OPTIONS_MIN} options are required.`, ar: `${labelAr}: يلزم خياران على الأقل.` });
    }
    if (rawOptions.length > SIM3D_OPTIONS_MAX) {
      errors.push({ en: `${labelEn}: at most ${SIM3D_OPTIONS_MAX} options are allowed.`, ar: `${labelAr}: الحد الأقصى ${SIM3D_OPTIONS_MAX} خيارات.` });
    }
    const options = rawOptions.slice(0, SIM3D_OPTIONS_MAX).map((rawOption, oi) => {
      const option = (rawOption ?? {}) as Record<string, unknown>;
      const en = cleanText(option.en);
      const ar = cleanText(option.ar);
      if (!ar) errors.push({ en: `${labelEn}, option ${oi + 1}: Arabic text is required.`, ar: `${labelAr}، الخيار ${oi + 1}: النص العربي مطلوب.` });
      if (!en) errors.push({ en: `${labelEn}, option ${oi + 1}: English text is required.`, ar: `${labelAr}، الخيار ${oi + 1}: النص الإنجليزي مطلوب.` });
      return { id: OPTION_IDS[oi], en, ar, sourceId: typeof option.id === "string" ? option.id : null };
    });
    // Correct answer: correctIndex wins, else match correctId against
    // the options' incoming ids (before re-lettering).
    let correctIndex = -1;
    if (typeof q.correctIndex === "number" && Number.isInteger(q.correctIndex)) {
      correctIndex = q.correctIndex;
    } else if (typeof q.correctId === "string") {
      correctIndex = options.findIndex((o) => o.sourceId === q.correctId || o.id === q.correctId);
    }
    if (correctIndex < 0 || correctIndex >= options.length) {
      errors.push({ en: `${labelEn}: choose the correct answer.`, ar: `${labelAr}: اختر الإجابة الصحيحة.` });
      correctIndex = 0;
    }
    let id = typeof q.id === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(q.id) ? q.id : `q${qi + 1}`;
    if (usedIds.has(id)) id = `q${qi + 1}-${usedIds.size + 1}`;
    usedIds.add(id);
    questions.push({
      id,
      textEn,
      textAr,
      options: options.map(({ id: optionId, en, ar }) => ({ id: optionId, en, ar })),
      correctId: OPTION_IDS[correctIndex] ?? "a",
    });
  });
  return errors.length ? { ok: false, errors } : { ok: true, questions };
}

/** Stored/edited bank if valid, otherwise the factory default bank. */
export function resolveSim3dQuestionBank(input: unknown, scenarioCode?: string): Sim3dQuestion[] {
  const fallback = () => cloneSim3dQuestions(getSim3dQuestions(scenarioCode));
  if (input === undefined || input === null) return fallback();
  const result = validateSim3dQuestionBank(input);
  return result.ok ? result.questions : fallback();
}

export function cloneSim3dQuestions(bank: Sim3dQuestion[]): Sim3dQuestion[] {
  return bank.map((q) => ({ ...q, options: q.options.map((o) => ({ ...o })) }));
}

/** Questions as sent to the trainee — no correct answers. */
export function publicSim3dQuestions(bank: Sim3dQuestion[] = SIM3D_QUESTIONS) {
  return bank.map((q) => ({    id: q.id,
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
export function gradeSim3dQuestions(
  input: unknown,
  bank: Sim3dQuestion[] = SIM3D_QUESTIONS,
): Sim3dQuestionsGrade {
  const answers =
    input && typeof input === "object" && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {};
  const detail = bank.map((q) => {
    const selected = answers[q.id];
    const selectedId = typeof selected === "string" ? selected : null;
    return { id: q.id, selectedId, correct: selectedId === q.correctId };
  });
  const correct = detail.filter((d) => d.correct).length;
  return {
    correct,
    total: bank.length,
    scorePercent: bank.length ? Math.round((correct / bank.length) * 100) : 0,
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
  /** Panel room: a correct withdrawal passes like a fire-out. */
  correctWithdrawal?: boolean;
}): { finalScore: number; passed: boolean } {
  const finalScore = Math.round(
    input.simulatorScore * SIM3D_SIM_WEIGHT +
      input.questionsScorePercent * SIM3D_QUESTIONS_WEIGHT,
  );
  return {
    finalScore,
    passed: (input.fireOut || Boolean(input.correctWithdrawal)) && !input.criticalFail && finalScore >= 70,
  };
}

// ── Pending-questions state in answers JSON ────────────────────────────

export interface Sim3dPendingQuestions {
  sim3dPendingQuestions: {
    scenarioCode: string;
    submittedAt: string;
    /** Server-computed simulator mapping, frozen at simulator submit. */
    mapping: unknown;
    /** Question bank frozen at simulator submit (incl. correct ids,
     *  server-side only) so mid-attempt edits cannot break grading. */
    questions: Sim3dQuestion[];
  };
}

export function buildPendingQuestionsAnswers(
  existingAnswersJson: string,
  scenarioCode: string,
  mapping: unknown,
  now: Date,
  bank: Sim3dQuestion[] = SIM3D_QUESTIONS,
): string {
  const parsed = JSON.parse(existingAnswersJson) as Record<string, unknown>;
  return JSON.stringify({
    ...parsed,
    sim3dPendingQuestions: {
      scenarioCode,
      submittedAt: now.toISOString(),
      mapping,
      questions: cloneSim3dQuestions(bank),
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
      // Legacy pending rows have no frozen bank: factory default.
      return { ...pending, questions: resolveSim3dQuestionBank(pending.questions, pending.scenarioCode) };
    }
  } catch {
    // Not JSON / legacy answers: no pending questions.
  }
  return null;
}
