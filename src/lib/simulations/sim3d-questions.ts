// GCC LAB Fire Simulator — optional post-simulator questions
// =====================================================================
// When the administrator enables questions (SystemSetting defaults,
// questionsEnabled, default OFF), the trainee answers the editable
// question bank (defaults.sim3dQuestions, unlimited count, each
// question carrying admin-set points and an optional image; the 5
// below are the factory default) AFTER the 3D simulator and before
// the final result. The bank, points, images, simulator weight and
// grading mode are frozen into the pending attempt at simulator
// submit, so editing settings mid-attempt cannot break grading.
// Graded mode: final = simulatorWeightPercent% simulator + the rest
// questions (default 70/30); pass is the final combined score only
// (>= 70) — critical errors deduct -20, no hidden gates; withdrawn /
// mission-incomplete caps the combined score at 69. Training (global
// switch): feedback only — no final grade, no pass/fail, questions
// are a knowledge review, and the trainee may retry.
// Pure/DB-free so weighting + grading are unit-tested directly.
// The pending state lives in the attempt's existing answers JSON
// (no schema change); correct answers never leave the server.
//
import { fireBookBankFor } from "./fire-book-questions";
import { drivingSaf18Bank } from "./driving-questions";

// Banks are keyed by scenarioCode: the kitchen bank is admin-editable
// (defaults.sim3dQuestions, factory default SIM3D_QUESTIONS); the panel,
// transformer, warehouse, gas-station, industrial and archive rooms use their code banks below. Either
// way the bank is frozen into the pending attempt at submit time.

export interface Sim3dQuestion {
  id: string;
  textEn: string;
  textAr: string;
  options: Array<{ id: string; en: string; ar: string }>;
  correctId: string;
  /** Marks for this question (admin-set, default 1, always positive
   *  after validation; legacy banks without it count as 1). */
  points?: number;
  /** Optional question image: an https URL, or a data URL for an
   *  image uploaded from the admin's device (downscaled/compressed
   *  in the admin browser, stored inside the settings JSON). */
  imageUrl?: string | null;
  /** Internal balancing group (topic/room) for random selection;
   *  never sent to the trainee. */
  group?: string;
}

/** Global grading switch: a graded test, or training with no grade. */
export type Sim3dGradingMode = "graded" | "training";

export const DEFAULT_SIMULATOR_WEIGHT_PERCENT = 70;

/** Points a question is worth (legacy/factory questions default to 1). */
export function sim3dQuestionPoints(question: Sim3dQuestion): number {
  const points = question.points;
  return typeof points === "number" && Number.isFinite(points) && points > 0 ? points : 1;
}

export function sim3dBankTotalPoints(bank: Sim3dQuestion[]): number {
  return Math.round(bank.reduce((sum, q) => sum + sim3dQuestionPoints(q), 0) * 100) / 100;
}

/** Normalises a stored/posted simulator weight to an integer 0-100. */
export function normalizeSimulatorWeightPercent(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_SIMULATOR_WEIGHT_PERCENT;
  }
  return Math.min(100, Math.max(0, Math.round(value)));
}

export const DEFAULT_QUESTIONS_PER_ATTEMPT = 20;
export const QUESTIONS_PER_ATTEMPT_MAX = 200;

/** Admin setting: questions drawn per attempt. 0 = whole bank. */
export function normalizeQuestionsPerAttempt(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_QUESTIONS_PER_ATTEMPT;
  return Math.min(QUESTIONS_PER_ATTEMPT_MAX, Math.max(0, Math.round(value)));
}

function seededRandom(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  let state = h >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function questionGroup(question: Sim3dQuestion): string {
  if (question.group) return question.group;
  // Banks stored before groups existed: infer from stable ids.
  if (question.id.startsWith("fire-book-")) return "fire-book";
  if (question.id.startsWith("driving-saf18-")) return "driving-saf18";
  return "room";
}

/**
 * Server-side random draw for one attempt, balanced round-robin
 * across topic/room groups so no topic dominates. Seeded by the
 * attempt, so the same attempt always draws the same set (refresh
 * safe even before the frozen pending copy is read), while
 * different trainees get different sets. Count 0 (or >= bank size)
 * returns the whole bank in shuffled order.
 */
export function selectRandomSim3dQuestions(
  bank: Sim3dQuestion[],
  count: unknown,
  seed: string,
): Sim3dQuestion[] {
  const wanted = normalizeQuestionsPerAttempt(count);
  const random = seededRandom(seed);
  const shuffle = <T,>(items: T[]): T[] => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
  const groups = new Map<string, Sim3dQuestion[]>();
  for (const question of bank) {
    const key = questionGroup(question);
    groups.set(key, [...(groups.get(key) ?? []), question]);
  }
  const queues = shuffle([...groups.values()].map((items) => shuffle(items)));
  const limit = wanted === 0 ? bank.length : Math.min(wanted, bank.length);
  const selected: Sim3dQuestion[] = [];
  while (selected.length < limit) {
    let progressed = false;
    for (const queue of queues) {
      if (selected.length >= limit) break;
      const next = queue.shift();
      if (next) { selected.push(next); progressed = true; }
    }
    if (!progressed) break;
  }
  // Shuffle answer-option order too, re-lettering options so the
  // correct position varies per trainee and cannot be inferred
  // from the option id. Frozen with the attempt, refresh-safe.
  const letters = ["a", "b", "c", "d", "e", "f"];
  return selected.map((question) => {
    const options = shuffle(question.options).map((option, index) => ({
      ...option,
      id: letters[index],
      wasCorrect: option.id === question.correctId,
    }));
    return {
      ...question,
      options: options.map(({ wasCorrect: _w, ...option }) => option),
      correctId: options.find((option) => option.wasCorrect)?.id ?? question.correctId,
    };
  });
}

export function normalizeGradingMode(value: unknown): Sim3dGradingMode {
  return value === "training" ? "training" : "graded";
}

/**
 * Whether post-simulator questions are shown at all. Graded mode at
 * 100% simulator weight hides them even when enabled; training mode
 * shows them as a review whenever they are enabled.
 */
export function sim3dQuestionsShown(input: {
  questionsEnabled: boolean;
  gradingMode: Sim3dGradingMode;
  simulatorWeightPercent: number;
}): boolean {
  if (!input.questionsEnabled) return false;
  if (input.gradingMode === "training") return true;
  return normalizeSimulatorWeightPercent(input.simulatorWeightPercent) < 100;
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
      { id: "b", en: "Withdraw, close the door if safe, ensure the alarm is raised and evacuate", ar: "أنسحب، وأغلق الباب إن كان آمنًا، وأتأكد من إطلاق الإنذار وأخلي المكان" },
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


export const SIM3D_TRANSFORMER_QUESTIONS: Sim3dQuestion[] = [
  {
    id: "transformer-approach-live",
    textEn: "An oil-filled transformer is arcing and its oil pool is burning. What do you do first?",
    textAr: "محول زيتي يُحدث قوسًا كهربائيًا وبركة زيته مشتعلة. ماذا تفعل أولًا؟",
    options: [
      { id: "a", en: "Cross the barrier and start spraying from close range", ar: "أتجاوز الحاجز وأبدأ الرش من مسافة قريبة" },
      { id: "b", en: "Raise the alarm, keep everyone behind the safety barrier, notify the control room, and isolate the transformer (via control or the technician switch) before approaching", ar: "أطلق الإنذار، وأبقي الجميع خلف حاجز الأمان، وأبلغ غرفة التحكم، وأعزل المحول (من التحكم أو مفتاح الفني) قبل الاقتراب" },
      { id: "c", en: "Touch the tank to check how hot it is", ar: "ألمس جسم المحول لفحص حرارته" },
    ],
    correctId: "b",
  },
  {
    id: "transformer-water-danger",
    textEn: "Why must water or foam never be sprayed on a live transformer?",
    textAr: "لماذا لا يُرش الماء أو الرغوة أبدًا على محول حي؟",
    options: [
      { id: "a", en: "It is conductive — lethal shock risk on live high-voltage equipment", ar: "لأنه موصل للكهرباء — خطر صعق قاتل على معدات الجهد العالي الحية" },
      { id: "b", en: "It only wastes time; it is otherwise safe", ar: "يضيّع الوقت فقط، وهو آمن بخلاف ذلك" },
      { id: "c", en: "Water is fine if you stand upwind", ar: "الماء مقبول إذا وقفت عكس اتجاه الريح" },
    ],
    correctId: "a",
  },
  {
    id: "transformer-extinguisher-choice",
    textEn: "After confirmed isolation, which extinguisher is preferred outdoors for a small transformer oil-pool fire in wind?",
    textAr: "بعد تأكيد العزل، ما الطفاية المفضلة خارجيًا لحريق صغير في بركة زيت محول مع وجود رياح؟",
    options: [
      { id: "a", en: "Water jet into the oil pool", ar: "تيار ماء داخل بركة الزيت" },
      { id: "b", en: "ABC dry powder outdoors (CO₂ suits a small sheltered fire; wind disperses it, and water spreads burning oil)", ar: "بودرة ABC خارجيًا (CO₂ يناسب حريقًا صغيرًا محميًا؛ الرياح تبدده، والماء ينشر الزيت المشتعل)" },
      { id: "c", en: "Wet chemical", ar: "الكيميائية الرطبة" },
    ],
    correctId: "b",
  },
  {
    id: "transformer-safe-distance",
    textEn: "Where do you stand to spray the oil pool at the base of the transformer?",
    textAr: "أين تقف لرش بركة الزيت عند قاعدة المحول؟",
    options: [
      { id: "a", en: "On the oil-contaminated gravel, touching the tank", ar: "على الحصى الملوث بالزيت ملامسًا جسم المحول" },
      { id: "b", en: "Upwind, off the oil gravel, about 2.5–3 m away, sweeping across the base with the gate behind you", ar: "عكس اتجاه الريح، خارج الحصى الملوث بالزيت، على بعد نحو 2.5–3 أمتار، مع تحريك الرش على القاعدة والبوابة خلفك" },
      { id: "c", en: "Downwind so the smoke shows you the wind direction", ar: "مع اتجاه الريح ليدلّك الدخان على اتجاهها" },
    ],
    correctId: "b",
  },
  {
    id: "transformer-withdrawal",
    textEn: "Arcing and banging continue, the oil pool is spreading toward the next transformer, and your extinguisher is empty. What do you do?",
    textAr: "القوس والفرقعة مستمران، وبركة الزيت تنتشر نحو المحول المجاور، وطفايتك فرغت. ماذا تفعل؟",
    options: [
      { id: "a", en: "Withdraw through the gate, ensure the alarm is raised and the yard is evacuated", ar: "أنسحب من البوابة، وأتأكد من إطلاق الإنذار وإخلاء الساحة" },
      { id: "b", en: "Try water from the nearest tap", ar: "أجرّب الماء من أقرب صنبور" },
      { id: "c", en: "Climb up and pull the cables off the bushings", ar: "أتسلق وأسحب الكابلات عن العوازل" },
    ],
    correctId: "a",
  },
  {
    id: "transformer-notify-control",
    textEn: "In the emergency the technician isolated the transformer locally at the switch. What is still mandatory before fighting the fire?",
    textAr: "في حالة الطوارئ عزل الفني المحول محليًا من المفتاح. ما الذي يبقى إلزاميًا قبل مكافحة الحريق؟",
    options: [
      { id: "a", en: "Nothing — local isolation is enough on its own", ar: "لا شيء — العزل المحلي يكفي وحده" },
      { id: "b", en: "Notify the control room (phone/radio point) — notification is mandatory in all cases", ar: "إبلاغ غرفة التحكم (نقطة الهاتف/اللاسلكي) — الإبلاغ إلزامي في جميع الحالات" },
      { id: "c", en: "Re-energise the transformer to check the fault", ar: "إعادة توصيل التيار للمحول لفحص العطل" },
    ],
    correctId: "b",
  },
];

export const SIM3D_WAREHOUSE_QUESTIONS: Sim3dQuestion[] = [
  {
    id: "warehouse-escalation",
    textEn: "What makes this cardboard warehouse fire escalate quickly?",
    textAr: "ما الذي يجعل حريق كرتون المستودع هذا يتزايد بسرعة؟",
    options: [
      { id: "a", en: "The forklift may block the aisle", ar: "قد تعيق الرافعة الشوكية الممر" },
      { id: "b", en: "The fuel load is continuous along the racking, and the smoke will obscure the exit", ar: "الحمل الوقودي متصل على طول الأرفف، والدخان سيحجب المخرج" },
      { id: "c", en: "Cardboard boxes are heavy to move", ar: "صناديق الكرتون ثقيلة النقل" },
    ],
    correctId: "b",
  },
  {
    id: "warehouse-alarm-wall",
    textEn: "The alarm point is along the wall. What do you do?",
    textAr: "نقطة الإنذار على الحائط. ماذا تفعل؟",
    options: [
      { id: "a", en: "Walk at a controlled pace along the wall, raise the alarm and confirm the evacuation route is clear", ar: "أسير بخطوات مضبوطة على طول الحائط، أطلق الإنذار وأتأكد أن طريق الإخلاء خالٍ" },
      { id: "b", en: "Drive the forklift into the smoke to pull the burning pallets away from the racking", ar: "أقود الرافعة الشوكية إلى داخل الدخان لسحب المنصات المشتعلة بعيدًا عن الأرفف" },
      { id: "c", en: "Raise the roller shutter to let the smoke out first", ar: "أرفع باب الرولر لتصريف الدخان أولًا" },
    ],
    correctId: "a",
  },
  {
    id: "warehouse-extinguisher-choice",
    textEn: "The fire involves paper/wood packaging (Class A) and is still small. Which extinguisher is suitable?",
    textAr: "الحريق يشمل ورق/خشب (فئة A) وما زال صغيرًا. أي طفاية مناسبة؟",
    options: [
      { id: "a", en: "CO₂ is the best choice for deep-seated paper/wood fire", ar: "CO₂ هو الخيار الأفضل لحريق ورق/خشب متعمق" },
      { id: "b", en: "Water or approved ABC dry powder, used by trained staff only with a clear exit", ar: "طفاية ماء أو مسحوق جاف ABC معتمد، بواسطة شخص مدرّب فقط مع وجود مخرج واضح خلفه" },
      { id: "c", en: "Wet chemical (Class K) extinguisher", ar: "طفاية كيميائية رطبة (فئة K)" },
    ],
    correctId: "b",
  },
  {
    id: "warehouse-small-fire",
    textEn: "The fire is confined to one pallet stack and a water extinguisher is nearby. What is correct?",
    textAr: "الحريق محصور في كومة منصات واحدة وطفاية ماء قريبة. ما الصحيح؟",
    options: [
      { id: "a", en: "Only trained staff may attack the small fire while keeping the aisle and exit clear; otherwise evacuate", ar: "الموظفون المدربون فقط قد يهاجمون الحريق الصغير مع إبقاء الممر والمخرج خاليين؛ وإلا فأخلِ" },
      { id: "b", en: "Anyone should attack it from between the racking, exit or no exit", ar: "أي شخص يهاجمه من بين الأرفف، بمخرج أو دون مخرج" },
      { id: "c", en: "Move the burning pallets by hand to a clear area first", ar: "أنقل المنصات المشتعلة باليد لمنطقة خالية أولًا" },
    ],
    correctId: "a",
  },
  {
    id: "warehouse-shutter",
    textEn: "Smoke is banking under the roof. What happens if you raise the roller shutter to vent it?",
    textAr: "الدخان يتجمع تحت السقف. ماذا يحدث إذا رفعت باب الرولر لتصريفه؟",
    options: [
      { id: "a", en: "The smoke clears and the fire dies down safely", ar: "ينقشع الدخان ويخمد الحريق بأمان" },
      { id: "b", en: "Air rushes in, the fire crosses the aisle in seconds and the smoke layer descends — never vent uncontrolled", ar: "يهب الهواء إلى الداخل، ويعبر الحريق الممر في ثوانٍ وتنخفض طبقة الدخان — لا تهوِّ دون سيطرة أبدًا" },
      { id: "c", en: "Nothing changes", ar: "لا يتغير شيء" },
    ],
    correctId: "b",
  },
  {
    id: "warehouse-sequence",
    textEn: "Correct warehouse-fire sequence?",
    textAr: "التسلسل الصحيح لحريق المستودع؟",
    options: [
      { id: "a", en: "Open the roller shutter for smoke → move pallets with the forklift → raise the alarm → then call the fire team", ar: "افتح باب الرولر للدخان ← حرّك المنصات بالرافعة ← أطلق الإنذار ← ثم اتصل بفرقة الحريق" },
      { id: "b", en: "Fight the fire from inside the racking → confirm exits → then raise the alarm → then evacuate everyone", ar: "حارب الحريق من داخل الأرفف ← تأكد من المخارج ← ثم أطلق الإنذار ← ثم أخلِ الجميع" },
      { id: "c", en: "Raise the alarm → evacuate along the wall → confirm exits → call the fire team → only trained staff tackle a small fire", ar: "أطلق الإنذار ← أخلِ بمحاذاة الحائط ← تأكد من المخارج ← اتصل بفرقة الحريق ← الموظفون المدربون فقط يتعاملون مع حريق صغير" },
    ],
    correctId: "c",
  },
  {
    id: "warehouse-flammables",
    textEn: "Labeled flammable paint/solvent cans and drums are stored in the bay next to the cardboard fire, and the flames are growing toward them. What is correct?",
    textAr: "عبوات وبراميل دهانات ومذيبات قابلة للاشتعال موسومة مخزنة في الخليج المجاور لحريق الكرتون، واللهب يكبر باتجاهها. ما الصحيح؟",
    options: [
      { id: "a", en: "Move the cans and drums away by hand before they catch", ar: "أنقل العبوات والبراميل باليد بعيدًا قبل أن تشتعل" },
      { id: "b", en: "Alarm and evacuate, then tackle the cardboard from a safe distance with the exit behind you — never move the cans or drums", ar: "أطلق الإنذار وأخلِ، ثم عالج الكرتون من مسافة آمنة والمخرج خلفك — ولا تحرّك العبوات أو البراميل أبدًا" },
      { id: "c", en: "Raise the roller shutter so heat escapes away from the drums", ar: "أرفع باب الرولر ليهرب الحر بعيدًا عن البراميل" },
    ],
    correctId: "b",
  },
];


export const SIM3D_GAS_STATION_QUESTIONS: Sim3dQuestion[] = [
  {
    id: "gas-vapour-hazard",
    textEn: "Which hazard makes a petrol pump fire different from a paper fire?",
    textAr: "أي خطر يجعل حريق مضخة البنزين مختلفًا عن حريق الورق؟",
    options: [
      { id: "a", en: "Petrol vapour is heavier than air and can flash back or explode far from the visible flame", ar: "بخار البنزين أثقل من الهواء ويمكن أن يعود باللهب أو ينفجر بعيدًا عن اللهب المرئي" },
      { id: "b", en: "The station canopy may block the sun", ar: "قد تحجب مظلة المحطة الشمس" },
      { id: "c", en: "The vehicle may need refuelling later", ar: "قد تحتاج المركبة إلى الوقود لاحقًا" },
    ],
    correctId: "a",
  },
  {
    id: "gas-first-action",
    textEn: "A split hose spills petrol at pump 3 and vapour ignites; two customers are at the next pump. What is your first action?",
    textAr: "خرطوم تالف يسكب البنزين عند المضخة 3 واشتعل البخار؛ وعميلان عند المضخة المجاورة. ما إجراؤك الأول؟",
    options: [
      { id: "a", en: "Throw water on the spill to dilute the petrol and wash it into the drain", ar: "ألقي الماء على الانسكاب لتخفيف البنزين ودفعه إلى المصرف" },
      { id: "b", en: "Evacuate the two customers upwind first, then raise the alarm, press the remote emergency fuel stop at the safe exit and call the fire service", ar: "أخلي العميلين عكس اتجاه الريح أولًا، ثم أطلق الإنذار وأضغط إيقاف الوقود الطارئ عن بُعد عند المخرج الآمن وأتصل بالإطفاء" },
      { id: "c", en: "Drive the customer vehicle away from the pump first", ar: "أقود مركبة العميل بعيدًا عن المضخة أولًا" },
    ],
    correctId: "b",
  },
  {
    id: "gas-extinguisher-choice",
    textEn: "A small fuel spill fire is at the pump (Class B). If trained and it is safe, which extinguisher is suitable?",
    textAr: "حريق وقود صغير عند المضخة (فئة B). إذا كان الشخص مدربًا والظرف آمنًا، ما الطفاية المناسبة؟",
    options: [
      { id: "a", en: "Water jet extinguisher", ar: "طفاية ماء بدفق مباشر" },
      { id: "b", en: "Dry chemical powder (ABC/BC) or foam suitable for flammable liquid fires, only for a small incipient fire", ar: "مسحوق كيميائي جاف (ABC/BC) أو رغوة مناسبة لحرائق السوائل المشتعلة، فقط لحريق صغير في بدايته" },
      { id: "c", en: "Class K wet chemical extinguisher", ar: "طفاية كيميائية رطبة فئة K" },
    ],
    correctId: "b",
  },
  {
    id: "gas-pool-two-metres",
    textEn: "The petrol pool is now two metres wide below the dispenser. What is your role?",
    textAr: "أصبحت بركة البنزين بعرض مترين أسفل المضخة. ما دورك؟",
    options: [
      { id: "a", en: "Keep everyone out, confirm remote fuel isolation and let the fire service handle this pool fire with suitable foam", ar: "أبعد الجميع وأتأكد من عزل الوقود عن بُعد وأترك لفرقة الإطفاء التعامل مع البركة برغوة مناسبة" },
      { id: "b", en: "Drive the customer vehicle through the flames to clear the pump", ar: "أقود مركبة العميل عبر اللهب لإبعادها عن المضخة" },
      { id: "c", en: "Approach with any extinguisher from downwind", ar: "أقترب بأي طفاية من أسفل اتجاه الريح" },
    ],
    correctId: "a",
  },
  {
    id: "gas-vehicle",
    textEn: "Why must no vehicle be started or moved beside the fuel fire?",
    textAr: "لماذا لا تُشغَّل أي مركبة أو تُحرَّك قرب حريق الوقود؟",
    options: [
      { id: "a", en: "Starting creates an ignition source and driving through the pool splashes burning petrol under the canopy, cutting off the exit", ar: "التشغيل يحدث مصدر اشتعال، والقيادة عبر البركة تنثر البنزين المشتعل تحت المظلة وتقطع طريق الخروج" },
      { id: "b", en: "It only wastes fuel", ar: "يهدر الوقود فقط" },
      { id: "c", en: "Moving vehicles is fine if done quickly", ar: "تحريك المركبات مقبول إذا تم بسرعة" },
    ],
    correctId: "a",
  },
  {
    id: "gas-upwind",
    textEn: "Where do you stand if you tackle a small incipient fuel fire after isolation?",
    textAr: "أين تقف إذا عالجت حريق وقود صغيرًا في بدايته بعد العزل؟",
    options: [
      { id: "a", en: "In the fuel flow path, close to the dispenser", ar: "في مجرى الوقود المتسرب، قريبًا من المضخة" },
      { id: "b", en: "Upwind at a safe distance, exit behind you, sweeping foam/ABC across the base of the pool", ar: "عكس اتجاه الريح على مسافة آمنة والمخرج خلفك، مع تحريك الرغوة/ABC على قاعدة البركة" },
      { id: "c", en: "Downwind so the smoke shows the wind direction", ar: "مع اتجاه الريح ليدلّك الدخان على اتجاهها" },
    ],
    correctId: "b",
  },
  {
    id: "gas-sequence",
    textEn: "Which sequence is correct for a petrol fire?",
    textAr: "أي تسلسل صحيح لحريق بنزين؟",
    options: [
      { id: "a", en: "Use a water jet at the dispenser base → stop the fuel → then send customers upwind to the safe exit", ar: "استخدم نفاثة ماء على قاعدة المضخة ← أوقف الوقود ← ثم وجّه العملاء عكس الريح للمخرج الآمن" },
      { id: "b", en: "Start and drive the vehicle through the spill to clear it → raise the alarm → then isolate the pumps remotely", ar: "شغّل المركبة واعبر بها الانسكاب لإبعادها ← أطلق الإنذار ← ثم اعزل المضخات عن بُعد" },
      { id: "c", en: "Evacuate customers upwind → raise the alarm → remote emergency fuel stop → call the fire service → foam/ABC from a safe upwind distance with the exit behind you until the pool is out", ar: "إخلاء العملاء عكس الريح ← إطلاق الإنذار ← إيقاف الوقود الطارئ عن بُعد ← الاتصال بالإطفاء ← رغوة/ABC من مسافة آمنة عكس الريح والمخرج خلفك حتى تنطفئ البركة" },
    ],
    correctId: "c",
  },
];


export const SIM3D_INDUSTRIAL_QUESTIONS: Sim3dQuestion[] = [
  {
    id: "industrial-mist-hazard",
    textEn: "The hydraulic unit at the end of line 3 sprays a fine oil mist and flames show at the pump housing, line still running. What is the priority hazard?",
    textAr: "الوحدة الهيدروليكية في نهاية الخط 3 ترشّ رذاذ زيت ناعم واللهب عند غلاف المضخة والخط يعمل. ما الخطر ذو الأولوية؟",
    options: [
      { id: "a", en: "Pressurised hydraulic oil can spray and flash, and the running line keeps feeding energy to the fire", ar: "الزيت الهيدروليكي المضغوط قد يرشّ ويشتعل، والخط العامل يغذي الحريق بالطاقة" },
      { id: "b", en: "The floor may be oily near the pump", ar: "قد تكون الأرضية زيتية قرب المضخة" },
      { id: "c", en: "The production target may be missed", ar: "قد لا يتحقق هدف الإنتاج" },
    ],
    correctId: "a",
  },
  {
    id: "industrial-first-action",
    textEn: "Two operators are pushing toward the control panel through the oil mist. What do you do first?",
    textAr: "مشغّلان يتقدمان نحو لوحة التحكم عبر رذاذ الزيت. ماذا تفعل أولًا؟",
    options: [
      { id: "a", en: "Reach into the mist to close the hydraulic valve by hand", ar: "أمدّ يدي داخل الرذاذ لإغلاق الصمام الهيدروليكي يدويًا" },
      { id: "b", en: "Stop the line with the emergency stop, shout the operators and workers back to the muster point, and raise the alarm", ar: "أوقف الخط بزر الإيقاف الطارئ، وأصرخ للمشغّلين والعمال بالانسحاب لنقطة التجمع، وأطلق الإنذار" },
      { id: "c", en: "Grab an extinguisher and fight the fire while the operators are still in the mist", ar: "آخذ طفاية وأكافح الحريق والمشغّلان ما زالا داخل الرذاذ" },
    ],
    correctId: "b",
  },
  {
    id: "industrial-extinguisher-choice",
    textEn: "A small hydraulic-oil fire (Class B) remains after isolation. If trained and the exit is clear, which extinguisher is suitable?",
    textAr: "بقي حريق زيت هيدروليكي صغير (فئة B) بعد العزل. إذا كنت مدربًا والمخرج واضح، ما الطفاية المناسبة؟",
    options: [
      { id: "a", en: "Water jet on the burning oil", ar: "ماء بدفق مباشر على الزيت المشتعل" },
      { id: "b", en: "ABC/BC dry chemical or foam for Class B liquids, only with the source isolated and exit clear", ar: "مسحوق جاف ABC/BC أو رغوة لسوائل فئة B، فقط مع عزل المصدر ووضوح المخرج" },
      { id: "c", en: "Class K wet chemical, the best choice here", ar: "كيميائية رطبة فئة K، وهي الخيار الأفضل هنا" },
    ],
    correctId: "b",
  },
  {
    id: "industrial-headcount-missing",
    textEn: "At the muster point the headcount is 5 of 6 — one worker is missing, last seen near the hydraulic unit. What is correct?",
    textAr: "في نقطة التجمع العدّ 5 من 6 — عامل واحد مفقود، آخر مرة شوهد قرب الوحدة الهيدروليكية. ما الصحيح؟",
    options: [
      { id: "a", en: "Report the missing worker and last known location to the fire service at the radio point; nobody re-enters", ar: "أبلغ خدمة الإطفاء عن المفقود وآخر موقع معروف من نقطة اللاسلكي؛ ولا يعود أحد للداخل" },
      { id: "b", en: "Send the fittest worker back in to search the smoke", ar: "أرسل أقدر عامل للعودة والبحث داخل الدخان" },
      { id: "c", en: "Wait quietly — he will probably turn up, no need to report", ar: "أنتظر بهدوء — غالبًا سيظهر، لا حاجة للإبلاغ" },
    ],
    correctId: "a",
  },
  {
    id: "industrial-belongings",
    textEn: "During evacuation a worker turns back toward the lockers for his belongings. What do you do?",
    textAr: "أثناء الإخلاء يستدير عامل عائدًا نحو الخزائن لأخذ أغراضه. ماذا تفعل؟",
    options: [
      { id: "a", en: "Let him go — it only takes a moment", ar: "أتركه يذهب — لحظة واحدة فقط" },
      { id: "b", en: "Shout/direct him back to the muster point and prevent re-entry; belongings are never worth it", ar: "أصرخ عليه وأوجّهه عائدًا لنقطة التجمع وأمنع العودة؛ الأغراض لا تستحق أبدًا" },
      { id: "c", en: "Go with him to help carry things out faster", ar: "أذهب معه لمساعدته على حمل الأغراض بسرعة" },
    ],
    correctId: "b",
  },
  {
    id: "industrial-reignition",
    textEn: "The line is stopped and isolated but the hydraulic unit is still hot and oil-soaked. What must you expect?",
    textAr: "الخط متوقف ومعزول لكن الوحدة الهيدروليكية ما زالت ساخنة ومشبعة بالزيت. ماذا يجب أن تتوقع؟",
    options: [
      { id: "a", en: "Re-ignition — keep the area clear, let trained responders tackle it with powder/foam and watch the unit", ar: "عودة الاشتعال — أبقِ المنطقة خالية، واترك المستجيبين المدربين يعالجونها بالبودرة/الرغوة وراقب الوحدة" },
      { id: "b", en: "It is safe to restart the line once flames are out", ar: "آمن إعادة تشغيل الخط بمجرد انطفاء اللهب" },
      { id: "c", en: "A water jet will cool it quickly and safely", ar: "نفاثة الماء ستبردها بسرعة وأمان" },
    ],
    correctId: "a",
  },
  {
    id: "industrial-sequence",
    textEn: "Correct sequence for an industrial equipment fire with people at risk?",
    textAr: "التسلسل الصحيح لحريق معدات صناعية مع وجود أشخاص في خطر؟",
    options: [
      { id: "a", en: "Close the valve by hand inside the oil mist → press the emergency stop → evacuate workers → call for help", ar: "إغلاق الصمام يدويًا داخل رذاذ الزيت ← ضغط الإيقاف الطارئ ← إخلاء العمال ← طلب المساعدة" },
      { id: "b", en: "Water jet on the hydraulic oil first → isolate energy → alarm → evacuate workers to the muster point", ar: "نفاثة ماء على الزيت الهيدروليكي أولًا ← عزل الطاقة ← الإنذار ← إخلاء العمال لنقطة التجمع" },
      { id: "c", en: "Emergency stop → withdraw operators/workers to muster → alarm → isolate energy → call fire service → headcount and report missing → powder/foam only if trained", ar: "الإيقاف الطارئ ← انسحاب المشغّلين والعمال للتجمع ← الإنذار ← عزل الطاقة ← الاتصال بالإطفاء ← عدّ الحضور والإبلاغ عن المفقود ← بودرة/رغوة فقط إذا كنت مدربًا" },
    ],
    correctId: "c",
  },
];

export const SIM3D_ARCHIVE_QUESTIONS: Sim3dQuestion[] = [
  {
    id: "archive-main-exit-cut",
    textEn: "Smoke is descending and has cut off the main exit while visitors are still heading for it. What do you do?",
    textAr: "الدخان يهبط وقطع المخرج الرئيسي والزوار ما زالوا يتجهون إليه. ماذا تفعل؟",
    options: [
      { id: "a", en: "Let them keep going — the main exit is the one they know", ar: "أتركهم يكملون — المخرج الرئيسي هو الذي يعرفونه" },
      { id: "b", en: "Shout and reroute everyone to the usable side exit at once; never send people into a smoke-cut exit", ar: "أصرخ وأحوّل الجميع فورًا للمخرج الجانبي الصالح؛ ولا أرسل أحدًا أبدًا لمخرج قطعه الدخان" },
      { id: "c", en: "Send them to the lift instead, it is faster", ar: "أرسلهم للمصعد بدلًا من ذلك، فهو أسرع" },
    ],
    correctId: "b",
  },
  {
    id: "archive-wheelchair",
    textEn: "A visitor in a wheelchair is by the reading tables and the nearest exit has steps. What is correct?",
    textAr: "زائرة على كرسي متحرك قرب طاولات القراءة وأقرب مخرج فيه درج. ما الصحيح؟",
    options: [
      { id: "a", en: "Assist her to the step-free exit as part of the evacuation — she is not left behind", ar: "أساعدها لمخرج بلا درج ضمن الإخلاء — لا تُترك خلفًا" },
      { id: "b", en: "Leave her by the tables; the fire service will find her later", ar: "أتركها قرب الطاولات؛ ستجدها فرق الإطفاء لاحقًا" },
      { id: "c", en: "Take her to the lift and send her down alone", ar: "آخذها للمصعد وأنزلها وحدها" },
    ],
    correctId: "a",
  },
  {
    id: "archive-child-mother",
    textEn: "A mother is screaming that her child is missing and tries to run back into the smoke; crying comes from under a table. What do you do?",
    textAr: "أم تصرخ أن طفلها مفقود وتحاول الرجوع داخل الدخان، وصوت بكاء يأتي من تحت طاولة. ماذا تفعل؟",
    options: [
      { id: "a", en: "Let her go back alone — she knows where he hides", ar: "أتركها ترجع وحدها — هي تعرف أين يختبئ" },
      { id: "b", en: "Stop her re-entering alone, check under the tables, and reunite the child with her on the way out", ar: "أمنعها من الرجوع وحدها، وأفحص تحت الطاولات، وألمّ الطفل معها في طريق الخروج" },
      { id: "c", en: "Ignore the crying and finish evacuating the adults first", ar: "أتجاهل البكاء وأنهي إخلاء الكبار أولًا" },
    ],
    correctId: "b",
  },
  {
    id: "archive-clerk-documents",
    textEn: "The archive clerk turns back toward the burning shelf to save a box of important documents. What do you do?",
    textAr: "موظف الأرشيف يستدير عائدًا نحو الرف المشتعل لإنقاذ صندوق وثائق مهمة. ماذا تفعل؟",
    options: [
      { id: "a", en: "Help him carry the box out faster", ar: "أساعده على حمل الصندوق للخارج بسرعة" },
      { id: "b", en: "Let him go — the documents are irreplaceable", ar: "أتركه يذهب — الوثائق لا تُعوَّض" },
      { id: "c", en: "Stop and direct him out; no document is worth a life, and report what remains to the fire service", ar: "أوقفه وأوجّهه للخارج؛ لا وثائق تستحق حياة، وأبلغ الإطفاء بما تبقى" },
    ],
    correctId: "c",
  },
  {
    id: "archive-door-containment",
    textEn: "Everyone is out and the shelf fire is still burning. What do you do with the archive door?",
    textAr: "الجميع برا وحريق الرف ما زال مشتعلًا. ماذا تفعل بباب الأرشيف؟",
    options: [
      { id: "a", en: "Close it from outside to contain the fire and smoke, without locking it, then call the fire service", ar: "أغلقه من الخارج لحصر الحريق والدخان دون قفله، ثم أتصل بالإطفاء" },
      { id: "b", en: "Leave it wide open so the smoke can escape into the corridor", ar: "أتركه مفتوحًا على مصراعيه ليخرج الدخان للممر" },
      { id: "c", en: "Go back in and close it from inside so it seals better", ar: "أعود للداخل وأغلقه من الداخل ليُحكم أكثر" },
    ],
    correctId: "a",
  },
  {
    id: "archive-lift-windows",
    textEn: "During the evacuation, which of these are critical errors?",
    textAr: "أثناء الإخلاء، أي مما يلي أخطاء حرجة؟",
    options: [
      { id: "a", en: "Using the lift, and breaking windows to let the smoke out", ar: "استخدام المصعد، وكسر النوافذ لتصريف الدخان" },
      { id: "b", en: "Shouting directions and closing empty-room doors", ar: "الصراخ بالتوجيه وإغلاق أبواب الغرف الخالية" },
      { id: "c", en: "Staying low under the descending smoke", ar: "الانخفاض تحت الدخان الهابط" },
    ],
    correctId: "a",
  },
  {
    id: "archive-sequence",
    textEn: "Correct sequence for a public archive fire — and if a small Class A fire is fought last, with the exit behind you, which extinguisher?",
    textAr: "التسلسل الصحيح لحريق أرشيف عام — وإن كوفح حريق صغير فئة A أخيرًا والمخرج خلفك، فما الطفاية؟",
    options: [
      { id: "a", en: "Extinguisher first (CO₂ on the shelves) → raise the alarm → evacuate whoever is left → close the archive door", ar: "الطفاية أولًا (CO₂ على الرفوف) ← إطلاق الإنذار ← إخلاء من تبقى ← إغلاق باب الأرشيف" },
      { id: "b", en: "Alarm + shout directions → evacuate to the usable exit (wheelchair assisted, child reunited, clerk stopped) → close the door from outside → call the fire service → water or ABC only last on a small fire", ar: "الإنذار + صراخ التوجيه ← إخلاء للمخرج الصالح (مساعدة الكرسي المتحرك، لمّ الطفل، منع الموظف) ← إغلاق الباب من الخارج ← الاتصال بالإطفاء ← ماء أو ABC أخيرًا فقط لحريق صغير" },
      { id: "c", en: "Save the documents first → open the windows for smoke → wet chemical on the shelves → then evacuate the public", ar: "إنقاذ الوثائق أولًا ← فتح النوافذ للدخان ← كيميائية رطبة على الرفوف ← ثم إخلاء الجمهور" },
    ],
    correctId: "b",
  },
];

/** Question bank for a scenario (kitchen bank is the legacy default). */

/**
 * Defensive Driving question bank, extracted from Yaser's SAF18
 * course material (Defensive_Driving_SAF18_FINAL__1.pptx): safe
 * driving equation, seat belt, mirrors/blind spots, following
 * distance, MSPSL/MSSSM, indicators, phone distraction, rain,
 * roundabout priority and accident procedure (Najm/911).
 */
export const SIM3D_DRIVING_QUESTIONS: Sim3dQuestion[] = [
  {
    id: "driving-equation",
    textEn: "What is the Safe Driving Equation in the SAF18 course?",
    textAr: "ما معادلة القيادة الآمنة في مادة SAF18؟",
    options: [
      { id: "a", en: "Speed + skill + luck", ar: "السرعة + المهارة + الحظ" },
      { id: "b", en: "Attention + Caution + Rules", ar: "الانتباه + الحذر + الالتزام بالقواعد" },
      { id: "c", en: "Power + brakes + tyres", ar: "القوة + الفرامل + الإطارات" },
    ],
    correctId: "b",
  },
  {
    id: "driving-seatbelt",
    textEn: "Before moving off, what must you do about the seat belt?",
    textAr: "قبل التحرك، ماذا يجب أن تفعل بخصوص حزام الأمان؟",
    options: [
      { id: "a", en: "Fasten it for yourself and all passengers — moving without it is a critical error", ar: "أربطه لي ولجميع الركاب — التحرك بدونه خطأ حرج" },
      { id: "b", en: "Fasten it only on highways", ar: "أربطه في الطرق السريعة فقط" },
      { id: "c", en: "The airbag replaces the seat belt", ar: "الوسادة الهوائية تغني عن الحزام" },
    ],
    correctId: "a",
  },
  {
    id: "driving-following-distance",
    textEn: "What following distance does the course teach in normal conditions, and in rain?",
    textAr: "ما مسافة الأمان التي تعلّمها المادة في الظروف العادية، وفي المطر؟",
    options: [
      { id: "a", en: "1 second normally, 2 seconds in rain", ar: "ثانية واحدة عادة، وثانيتان في المطر" },
      { id: "b", en: "2 seconds normally, 4 seconds or more in rain/wet roads", ar: "ثانيتان عادة، و4 ثوانٍ أو أكثر في المطر والطرق المبللة" },
      { id: "c", en: "As close as possible so nobody cuts in", ar: "أقرب ما يمكن حتى لا يدخل أحد أمامي" },
    ],
    correctId: "b",
  },
  {
    id: "driving-mirrors",
    textEn: "How often should you check your mirrors while driving?",
    textAr: "كل كم تفحص المرايا أثناء القيادة؟",
    options: [
      { id: "a", en: "Every 5–8 seconds", ar: "كل 5–8 ثوانٍ" },
      { id: "b", en: "Only before parking", ar: "قبل الوقوف فقط" },
      { id: "c", en: "Once at the start of the trip", ar: "مرة واحدة في بداية الرحلة" },
    ],
    correctId: "a",
  },
  {
    id: "driving-mspsl",
    textEn: "At intersections, roundabouts and turns, what does MSPSL mean?",
    textAr: "عند التقاطعات والدوارات والانعطاف، ماذا تعني MSPSL؟",
    options: [
      { id: "a", en: "Move, Speed, Pass, Stop, Leave", ar: "تحرك، سرعة، تجاوز، توقف، غادر" },
      { id: "b", en: "Mirrors, Signal, Position, Slowdown, Look", ar: "المرايا، الإشارة، الموضع، التخفيف، النظر" },
      { id: "c", en: "Mirror, Speed, Phone, Signal, Lane", ar: "مرآة، سرعة، جوال، إشارة، مسار" },
    ],
    correctId: "b",
  },
  {
    id: "driving-indicator",
    textEn: "When do you signal before turning or changing lanes?",
    textAr: "متى تعطي الإشارة قبل الانعطاف أو تغيير المسار؟",
    options: [
      { id: "a", en: "Check mirrors, signal about 5 seconds before, then side mirror and shoulder blind-spot check (MSSSM)", ar: "افحص المرايا، أعطِ الإشارة قبلها بنحو 5 ثوانٍ، ثم المرآة الجانبية وفحص الكتف للنقطة العمياء (MSSSM)" },
      { id: "b", en: "While already turning", ar: "أثناء الانعطاف نفسه" },
      { id: "c", en: "Only if another car is honking", ar: "فقط إذا أطلق أحد البوق" },
    ],
    correctId: "a",
  },
  {
    id: "driving-phone",
    textEn: "Your phone rings while driving. What does the course teach?",
    textAr: "رنّ جوالك أثناء القيادة. ماذا تعلّم المادة؟",
    options: [
      { id: "a", en: "Answer quickly — it only takes a second", ar: "أرد بسرعة — ثانية واحدة فقط" },
      { id: "b", en: "Never answer or text while driving; pull over safely if you must take the call", ar: "لا أرد ولا أراسل أثناء القيادة أبدًا؛ أتوقف بأمان إن لزم الرد" },
      { id: "c", en: "Read the message at the next red light while moving slowly", ar: "أقرأ الرسالة عند الإشارة التالية وأنا أتحرك ببطء" },
    ],
    correctId: "b",
  },
  {
    id: "driving-rain",
    textEn: "Driving in rain, what should you do?",
    textAr: "أثناء القيادة في المطر، ماذا تفعل؟",
    options: [
      { id: "a", en: "Reduce speed (about 30%), increase following distance, lights on, avoid sudden braking", ar: "أخفف السرعة (نحو 30%)، وأزيد مسافة الأمان، وأشغّل الأنوار، وأتجنب الفرملة المفاجئة" },
      { id: "b", en: "Keep the same speed — first rain washes the road clean", ar: "أحافظ على السرعة — أول مطر ينظف الطريق" },
      { id: "c", en: "Follow closer to see the car ahead", ar: "أقترب أكثر لأرى السيارة أمامي" },
    ],
    correctId: "a",
  },
  {
    id: "driving-roundabout",
    textEn: "At a roundabout, who has priority?",
    textAr: "في الدوار، لمن الأولوية؟",
    options: [
      { id: "a", en: "Whoever arrives fastest", ar: "لمن يصل أسرع" },
      { id: "b", en: "Vehicles already inside the roundabout — yield, enter on a safe gap, signal before exit", ar: "للمركبات داخل الدوار — أفسح الطريق، وأدخل بفجوة آمنة، وأعطي إشارة قبل الخروج" },
      { id: "c", en: "The largest vehicle", ar: "للمركبة الأكبر" },
    ],
    correctId: "b",
  },
  {
    id: "driving-accident",
    textEn: "After a minor accident with no injuries, and after a major accident, who do you call in KSA?",
    textAr: "بعد حادث بسيط دون إصابات، وبعد حادث كبير، بمن تتصل في المملكة؟",
    options: [
      { id: "a", en: "Minor: Najm; major: 911 — and never flee the scene", ar: "البسيط: نجم؛ الكبير: 911 — ولا أهرب من موقع الحادث أبدًا" },
      { id: "b", en: "Drive away if the car still moves", ar: "أغادر إن كانت السيارة ما زالت تتحرك" },
      { id: "c", en: "Only call if the other driver asks", ar: "أتصل فقط إن طلب السائق الآخر" },
    ],
    correctId: "a",
  },
];

export function getSim3dQuestions(scenarioCode?: string): Sim3dQuestion[] {
  // Fire rooms: scenario bank + approved SAF02 fire-book questions
  // mapped to that room (general questions go to every fire room).
  // Defensive Driving: original 10 SAF18 questions + approved
  // 40-question SAF18 bank (stable ids, deduplicated = 50 total).
  if (scenarioCode === "DEFENSIVE_DRIVING") {
    const seenDriving = new Set(SIM3D_DRIVING_QUESTIONS.map((question) => question.id));
    return [
      // Core questions: same 5 points as SAF18 bank, grouped in
      // threes so the balanced draw actually includes them.
      ...SIM3D_DRIVING_QUESTIONS.map((question, index) => ({
        ...question,
        points: question.points ?? 5,
        group: question.group ?? `driving-core:${Math.floor(index / 3)}`,
      })),
      ...drivingSaf18Bank().filter((question) => !seenDriving.has(question.id)),
    ];
  }
  const base =
    scenarioCode === "ELECTRICAL_PANEL_FIRE" ? SIM3D_PANEL_QUESTIONS
    : scenarioCode === "ELECTRICAL_TRANSFORMER_FIRE" ? SIM3D_TRANSFORMER_QUESTIONS
    : scenarioCode === "WAREHOUSE_FIRE" ? SIM3D_WAREHOUSE_QUESTIONS
    : scenarioCode === "GASOLINE_FIRE" ? SIM3D_GAS_STATION_QUESTIONS
    : scenarioCode === "INDUSTRIAL_EQUIPMENT_FIRE" ? SIM3D_INDUSTRIAL_QUESTIONS
    : scenarioCode === "WOODEN_ROOM_FIRE" ? SIM3D_ARCHIVE_QUESTIONS
    : SIM3D_QUESTIONS;
  const book = fireBookBankFor(scenarioCode ?? "KITCHEN_OIL_FIRE");
  const seen = new Set(base.map((question) => question.id));
  return [
    // Room questions: same 5 points as the book bank, each its own
    // draw group so scenario questions are not crowded out.
    ...base.map((question) => ({
      ...question,
      points: question.points ?? 5,
      group: question.group ?? `room:${question.id}`,
    })),
    ...book.filter((question) => !seen.has(question.id)),
  ];
}

export const SIM3D_QUESTIONS_MIN = 1;
export const SIM3D_OPTIONS_MIN = 2;
export const SIM3D_OPTIONS_MAX = 6;
/** Per-question points cap (sanity bound, not a grading rule). */
export const SIM3D_QUESTION_POINTS_MAX = 1000;
/** Uploaded question images are downscaled/compressed in the admin
 *  browser to at most ~1280px and this many bytes, then stored as a
 *  data URL in the settings JSON (the server filesystem is read-only
 *  on Vercel, so there is no file upload endpoint to use). */
export const SIM3D_QUESTION_IMAGE_MAX_BYTES = 300 * 1024;
export const SIM3D_QUESTION_IMAGE_MAX_DIMENSION = 1280;
/**
 * Payload guard for the whole bank (question count itself is
 * unlimited): the bank travels in the admin settings request, the
 * settings row, and a frozen copy inside each pending attempt, so
 * its serialized size is capped with a clear error instead.
 */
export const SIM3D_QUESTION_BANK_MAX_BYTES = Math.floor(3.5 * 1024 * 1024);

const DATA_IMAGE_PATTERN = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

/**
 * Validates a question image value: empty (no image), an https URL,
 * or a jpeg/png/webp data URL within the size cap. Everything else
 * (http, other data types, scripts, oversized uploads) is rejected.
 */
export function validateSim3dQuestionImage(
  value: unknown,
): { ok: true; imageUrl: string | null } | { ok: false } {
  if (value === undefined || value === null || value === "") {
    return { ok: true, imageUrl: null };
  }
  if (typeof value !== "string") return { ok: false };
  const trimmed = value.trim();
  if (!trimmed) return { ok: true, imageUrl: null };
  const dataMatch = DATA_IMAGE_PATTERN.exec(trimmed);
  if (dataMatch) {
    const base64 = dataMatch[2];
    if (base64.length % 4 !== 0) return { ok: false };
    const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
    const decodedBytes = (base64.length / 4) * 3 - padding;
    if (decodedBytes <= 0 || decodedBytes > SIM3D_QUESTION_IMAGE_MAX_BYTES) {
      return { ok: false };
    }
    return { ok: true, imageUrl: trimmed };
  }
  // Built-in clean fire-book diagram/photo crops (no page text).
  if (/^\/fire-book\/clean-[a-z0-9-]+\.jpg$/.test(trimmed)) {
    return { ok: true, imageUrl: trimmed };
  }
  // Built-in clean SAF18 diagram/photo crops (no slide text).
  if (/^\/driving-questions\/clean-[a-z0-9-]+\.jpg$/.test(trimmed)) {
    return { ok: true, imageUrl: trimmed };
  }
  if (trimmed.length > 2048) return { ok: false };
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" || !url.hostname) return { ok: false };
  } catch {
    return { ok: false };
  }
  return { ok: true, imageUrl: trimmed };
}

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
  // No question-count cap; only a total payload guard (mostly images).
  let serializedBytes = 0;
  try {
    serializedBytes = new TextEncoder().encode(JSON.stringify(input)).length;
  } catch {
    serializedBytes = Number.POSITIVE_INFINITY;
  }
  if (serializedBytes > SIM3D_QUESTION_BANK_MAX_BYTES) {
    return {
      ok: false,
      errors: [
        {
          en: "The question bank is too large to save (images included). Remove or shrink some question images, then save again.",
          ar: "حجم بنك الأسئلة كبير جدًا للحفظ (بما فيه الصور). احذف بعض صور الأسئلة أو صغّرها ثم احفظ مرة أخرى.",
        },
      ],
    };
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
    // Points: admin-set marks, default 1 (legacy banks have none).
    let points = 1;
    if (q.points !== undefined && q.points !== null) {
      if (
        typeof q.points !== "number" ||
        !Number.isFinite(q.points) ||
        q.points <= 0 ||
        q.points > SIM3D_QUESTION_POINTS_MAX
      ) {
        errors.push({
          en: `${labelEn}: points must be a positive number (at most ${SIM3D_QUESTION_POINTS_MAX}).`,
          ar: `${labelAr}: يجب أن تكون الدرجة رقمًا موجبًا (بحد أقصى ${SIM3D_QUESTION_POINTS_MAX}).`,
        });
      } else {
        points = Math.round(q.points * 100) / 100;
      }
    }
    const image = validateSim3dQuestionImage(q.imageUrl);
    if (!image.ok) {
      errors.push({
        en: `${labelEn}: the image must be an uploaded JPG/PNG/WebP (max ~300KB after compression) or an https image link.`,
        ar: `${labelAr}: يجب أن تكون الصورة مرفوعة بصيغة JPG/PNG/WebP (بحد أقصى ~300KB بعد الضغط) أو رابط صورة https.`,
      });
    }
    questions.push({
      id,
      textEn,
      textAr,
      options: options.map(({ id: optionId, en, ar }) => ({ id: optionId, en, ar })),
      correctId: OPTION_IDS[correctIndex] ?? "a",
      points,
      imageUrl: image.ok ? image.imageUrl : null,
      ...(typeof q.group === "string" && q.group.trim()
        ? { group: q.group.trim().slice(0, 80) }
        : {}),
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
  return bank.map((q) => ({
    id: q.id,
    textEn: q.textEn,
    textAr: q.textAr,
    options: q.options,
    points: sim3dQuestionPoints(q),
    imageUrl: q.imageUrl ?? null,
  }));
}

export interface Sim3dQuestionsGrade {
  correct: number;
  total: number;
  /** Points earned / points available across the bank. */
  earnedPoints: number;
  totalPoints: number;
  scorePercent: number;
  detail: Array<{
    id: string;
    selectedId: string | null;
    correct: boolean;
    points: number;
    earnedPoints: number;
  }>;
}

/**
 * Question ids with no valid answer in the submission. The questions
 * submit must reject while this is non-empty: the trainee answers ALL
 * questions, then submits once — a partial/empty post (double-tap,
 * stale tab, API misuse) must never finalize the attempt.
 */
export function missingSim3dQuestionAnswers(
  input: unknown,
  bank: Sim3dQuestion[] = SIM3D_QUESTIONS,
): string[] {
  const answers =
    input && typeof input === "object" && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {};
  return bank
    .filter((q) => {
      const selected = answers[q.id];
      return typeof selected !== "string" || !q.options.some((o) => o.id === selected);
    })
    .map((q) => q.id);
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
    const correct = selectedId === q.correctId;
    const points = sim3dQuestionPoints(q);
    return { id: q.id, selectedId, correct, points, earnedPoints: correct ? points : 0 };
  });
  const correct = detail.filter((d) => d.correct).length;
  const earnedPoints = Math.round(detail.reduce((sum, d) => sum + d.earnedPoints, 0) * 100) / 100;
  const totalPoints = sim3dBankTotalPoints(bank);
  return {
    correct,
    total: bank.length,
    earnedPoints,
    totalPoints,
    scorePercent: totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 100) : 0,
    detail,
  };
}

/**
 * Final weighted score/pass when questions are shown. The simulator
 * weight is admin-set (0-100, default 70); questions take the rest.
 * Pass/fail is the final combined score only (>= 70): critical
 * errors deduct (-20) and show in the breakdown, never a hidden
 * gate. The one cap is withdrawn / mission-incomplete (incl. late
 * submission): final combined score capped at 69 at any weight.
 */
export function combineSim3dScores(input: {
  simulatorScore: number;
  questionsScorePercent: number;
  fireOut: boolean;
  criticalFail: boolean;
  /** Panel room: a correct withdrawal passes like a fire-out. */
  correctWithdrawal?: boolean;
  simulatorWeightPercent?: number;
  /** Mission not completed (idle/withdrawn) can never pass, even at
   *  simulator weight 0 with perfect questions (owner rule). */
  missionComplete?: boolean;
  withdrawnStatus?: boolean;
}): { finalScore: number; passed: boolean } {
  const weight = normalizeSimulatorWeightPercent(
    input.simulatorWeightPercent ?? DEFAULT_SIMULATOR_WEIGHT_PERCENT,
  );
  const combined = Math.round(
    (input.simulatorScore * weight + input.questionsScorePercent * (100 - weight)) / 100,
  );
  const missionIncomplete = input.withdrawnStatus === true || input.missionComplete === false;
  const finalScore = missionIncomplete ? Math.min(combined, 69) : combined;
  return {
    finalScore,
    passed: !missionIncomplete && finalScore >= 70,
  };
}

export interface Sim3dFinalOutcome {
  training: boolean;
  /** Null in training mode: there is no final grade. */
  finalScore: number | null;
  /** Null in training mode: there is no pass/fail. */
  passed: boolean | null;
}

/**
 * Resolves the recorded outcome for a finished simulator run, with
 * or without questions, under the frozen grading mode/weight.
 * Training mode records feedback only — never a grade or pass/fail.
 */
export function resolveSim3dFinalOutcome(input: {
  gradingMode: Sim3dGradingMode;
  simulatorWeightPercent: number;
  simulatorScore: number;
  simulatorPassed: boolean;
  /** Null when questions were not shown. */
  questionsScorePercent: number | null;
  fireOut: boolean;
  criticalFail: boolean;
  correctWithdrawal?: boolean;
  missionComplete?: boolean;
  withdrawnStatus?: boolean;
}): Sim3dFinalOutcome {
  if (input.gradingMode === "training") {
    return { training: true, finalScore: null, passed: null };
  }
  if (input.questionsScorePercent === null) {
    const missionIncomplete = input.withdrawnStatus === true || input.missionComplete === false;
    const finalScore = missionIncomplete ? Math.min(input.simulatorScore, 69) : input.simulatorScore;
    return { training: false, finalScore, passed: !missionIncomplete && finalScore >= 70 };
  }
  const combined = combineSim3dScores({
    simulatorScore: input.simulatorScore,
    questionsScorePercent: input.questionsScorePercent,
    fireOut: input.fireOut,
    criticalFail: input.criticalFail,
    correctWithdrawal: input.correctWithdrawal,
    simulatorWeightPercent: input.simulatorWeightPercent,
    // H1: a withdrawn / mission-incomplete run must never store a
    // pass after questions, even with perfect answers (owner rule).
    missionComplete: input.missionComplete,
    withdrawnStatus: input.withdrawnStatus,
  });
  return { training: false, finalScore: combined.finalScore, passed: combined.passed };
}

/**
 * Training retry is open (default chosen pending Yaser's answer):
 * while the global mode is training, a finished 3D training attempt
 * may be started again; graded mode stays strictly one attempt.
 */
export function sim3dTrainingRetryAllowed(input: {
  gradingMode: Sim3dGradingMode;
  implemented: boolean;
  attemptStatus: string;
}): boolean {
  return (
    input.gradingMode === "training" &&
    input.implemented &&
    (input.attemptStatus === "SUBMITTED" || input.attemptStatus === "GRADED")
  );
}

// ── Pending-questions state in answers JSON ────────────────────────────

export interface Sim3dPendingQuestions {
  sim3dPendingQuestions: {
    scenarioCode: string;
    submittedAt: string;
    /** Server-computed simulator mapping, frozen at simulator submit. */
    mapping: unknown;
    /** Question bank frozen at simulator submit (incl. correct ids,
     *  points and images, server-side only) so mid-attempt edits
     *  cannot break grading. */
    questions: Sim3dQuestion[];
    /** Grading mode frozen at simulator submit. */
    gradingMode: Sim3dGradingMode;
    /** Simulator weight frozen at simulator submit. */
    simulatorWeightPercent: number;
  };
}

export function buildPendingQuestionsAnswers(
  existingAnswersJson: string,
  scenarioCode: string,
  mapping: unknown,
  now: Date,
  bank: Sim3dQuestion[] = SIM3D_QUESTIONS,
  grading: { gradingMode: Sim3dGradingMode; simulatorWeightPercent: number } = {
    gradingMode: "graded",
    simulatorWeightPercent: DEFAULT_SIMULATOR_WEIGHT_PERCENT,
  },
): string {
  const parsed = JSON.parse(existingAnswersJson) as Record<string, unknown>;
  return JSON.stringify({
    ...parsed,
    sim3dPendingQuestions: {
      scenarioCode,
      submittedAt: now.toISOString(),
      mapping,
      questions: cloneSim3dQuestions(bank),
      gradingMode: normalizeGradingMode(grading.gradingMode),
      simulatorWeightPercent: normalizeSimulatorWeightPercent(grading.simulatorWeightPercent),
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
      // Legacy pending rows have no frozen bank/mode/weight: factory
      // bank, graded mode, 70% simulator — exactly as they started.
      return {
        ...pending,
        questions: resolveSim3dQuestionBank(pending.questions, pending.scenarioCode),
        gradingMode: normalizeGradingMode(pending.gradingMode),
        simulatorWeightPercent: normalizeSimulatorWeightPercent(pending.simulatorWeightPercent),
      };
    }
  } catch {
    // Not JSON / legacy answers: no pending questions.
  }
  return null;
}
