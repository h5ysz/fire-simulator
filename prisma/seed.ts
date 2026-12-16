// GCC LAB Fire Simulator — database seed
// =====================================================================
// Creates the demo accounts, one company, four trainees and the seven
// bilingual fire scenarios. Safe to re-run: scenarios without attempts are
// rebuilt, scenarios with attempts keep their history and only get metadata
// refreshed.
//
//   npm run db:seed

import type { Prisma } from "@prisma/client";
import { hashPassword } from "../src/lib/auth/password";
import { db } from "../src/lib/db";

type Pair = [string, string];
type PairList = Pair[];

// ── Flow template ─────────────────────────────────────────────────────────

const POINTS = { hazard: 20, action1: 25, action2: 25, final: 30 };

interface AnswerSpec {
  en: string;
  ar: string;
  correct?: boolean;
  score: number;
  critical?: boolean;
  unsafe?: boolean;
  next: string;
  consequence?: string;
  consequenceAr?: string;
}

interface FlowSpec {
  intro: Pair;
  hazard: { en: string; ar: string; correct: Pair; wrong: PairList };
  action1: {
    en: string;
    ar: string;
    correct: Pair;
    acceptable?: Pair;
    unsafe: Pair;
    safeNote: Pair;
    riskNote: Pair;
  };
  extinguisher: {
    en: string;
    ar: string;
    correct: Pair;
    wrong: PairList;
    note: Pair;
  };
  action2: {
    en: string;
    ar: string;
    correct: Pair;
    acceptable?: Pair;
    critical: Pair;
    safeEnd: Pair;
    riskEnd: Pair;
  };
  finalCheck: { en: string; ar: string; correct: Pair; wrong: PairList };
  debrief: Pair;
  atmosphere?: string;
}

interface StageSpec {
  key: string;
  en: string;
  ar: string;
  narrative: string;
  narrativeAr: string;
  atmosphere?: string;
  decision?: boolean;
  next?: string | null;
  question?: {
    type: string;
    en: string;
    ar: string;
    points: number;
    answers: AnswerSpec[];
  };
}

const TITLES = {
  INTRO: ["The scene", "المشهد"],
  DISCOVERY: ["What is the real hazard?", "ما الخطر الحقيقي؟"],
  ACTION_1: ["Your first action", "تصرفك الأول"],
  SAFE_PATH: ["You kept control", "أبقيت الموقف تحت السيطرة"],
  RISK_PATH: ["The situation escalates", "الموقف يتصاعد"],
  EXTINGUISHER: ["Choose the extinguisher", "اختر الطفاية المناسبة"],
  ACTION_2: ["Choosing the response", "اختيار الاستجابة"],
  SAFE_END: ["The area is secured", "تم تأمين الموقع"],
  RISK_END: ["The fire grows", "الحريق يكبر"],
  FINAL_CHECK: ["Check the sequence", "تحقق من التسلسل"],
  DEBRIEF: ["Debrief", "استخلاص الدروس"],
};

function buildStages(flow: FlowSpec): StageSpec[] {
  const stage = (key: keyof typeof TITLES, narrative: string, narrativeAr: string, extra: Partial<StageSpec> = {}): StageSpec => ({
    key,
    en: TITLES[key][0],
    ar: TITLES[key][1],
    narrative,
    narrativeAr,
    atmosphere: flow.atmosphere ?? "SMOKE",
    ...extra,
  });

  // The extinguisher choice is part of every published GCC LAB fire scenario.
  // It must not depend on a deployment-time environment switch.
  const includeExtinguisherQuestion = true;
  const postAction1Next = "EXTINGUISHER";

  return [
    stage("INTRO", flow.intro[0], flow.intro[1], { atmosphere: "SMOKE_AND_FLAME", next: "DISCOVERY" }),
    stage("DISCOVERY", "Look at the scene before you move. A wrong priority here costs points and can cost time.", "انظر إلى المشهد قبل أن تتحرك. الأولوية الخاطئة هنا تكلف نقاطاً وقد تكلف وقتاً.", {
      decision: true,
      atmosphere: "SMOKE",
      next: "ACTION_1",
      question: {
        type: "HAZARD_ID",
        en: flow.hazard.en,
        ar: flow.hazard.ar,
        points: POINTS.hazard,
        answers: [
          {
            en: flow.hazard.correct[0],
            ar: flow.hazard.correct[1],
            correct: true,
            score: POINTS.hazard,
            next: "ACTION_1",
          },
          ...flow.hazard.wrong.map(([en, ar]) => ({
            en,
            ar,
            score: -10,
            next: "ACTION_1",
            unsafe: false,
          })),
        ],
      },
    }),
    stage("ACTION_1", "People are watching you. The next few seconds matter.", "الناس يراقبونك. الثواني القادمة مهمة.", {
      decision: true,
      atmosphere: "SMOKE_AND_FLAME",
      question: {
        type: "DECISION",
        en: flow.action1.en,
        ar: flow.action1.ar,
        points: POINTS.action1,
        answers: [
          {
            en: flow.action1.correct[0],
            ar: flow.action1.correct[1],
            correct: true,
            score: POINTS.action1,
            next: "SAFE_PATH",
            consequence: flow.action1.safeNote[0],
            consequenceAr: flow.action1.safeNote[1],
          },
          ...(flow.action1.acceptable
            ? [
                {
                  en: flow.action1.acceptable[0],
                  ar: flow.action1.acceptable[1],
                  correct: true,
                  score: 15,
                  next: "SAFE_PATH",
                  consequence: flow.action1.safeNote[0],
                  consequenceAr: flow.action1.safeNote[1],
                },
              ]
            : []),
          {
            en: flow.action1.unsafe[0],
            ar: flow.action1.unsafe[1],
            score: -25,
            unsafe: true,
            critical: true,
            next: "RISK_PATH",
            consequence: flow.action1.riskNote[0],
            consequenceAr: flow.action1.riskNote[1],
          },
        ],
      },
    }),
    stage("SAFE_PATH", flow.action1.safeNote[0], flow.action1.safeNote[1], { atmosphere: "SMOKE", next: postAction1Next }),
    stage("RISK_PATH", flow.action1.riskNote[0], flow.action1.riskNote[1], { atmosphere: "SMOKE_AND_FLAME", next: postAction1Next }),
    ...(includeExtinguisherQuestion
      ? [
          stage("EXTINGUISHER", flow.extinguisher.note[0], flow.extinguisher.note[1], {
            decision: true,
            atmosphere: "SMOKE_AND_FLAME",
            question: {
              type: "DECISION",
              en: flow.extinguisher.en,
              ar: flow.extinguisher.ar,
              points: 10,
              answers: [
                {
                  en: flow.extinguisher.correct[0],
                  ar: flow.extinguisher.correct[1],
                  correct: true,
                  score: 10,
                  next: "ACTION_2",
                  consequence: flow.extinguisher.note[0],
                  consequenceAr: flow.extinguisher.note[1],
                },
                ...flow.extinguisher.wrong.map(([en, ar]) => ({
                  en,
                  ar,
                  score: -10,
                  next: "ACTION_2",
                  unsafe: true,
                  consequence: flow.extinguisher.note[0],
                  consequenceAr: flow.extinguisher.note[1],
                })),
              ],
            },
          }),
        ]
      : []),
    stage("ACTION_2", "The alarm is sounding. You have one more decision to make.", "صافرة الإنذار تعمل. أمامك قرار أخير.", {
      decision: true,
      atmosphere: "SMOKE_AND_FLAME",
      question: {
        type: "DECISION",
        en: flow.action2.en,
        ar: flow.action2.ar,
        points: POINTS.action2,
        answers: [
          {
            en: flow.action2.correct[0],
            ar: flow.action2.correct[1],
            correct: true,
            score: POINTS.action2,
            next: "SAFE_END",
          },
          ...(flow.action2.acceptable
            ? [
                {
                  en: flow.action2.acceptable[0],
                  ar: flow.action2.acceptable[1],
                  correct: true,
                  score: 15,
                  next: "SAFE_END",
                },
              ]
            : []),
          {
            en: flow.action2.critical[0],
            ar: flow.action2.critical[1],
            score: -25,
            unsafe: true,
            critical: true,
            next: "RISK_END",
          },
        ],
      },
    }),
    stage("SAFE_END", flow.action2.safeEnd[0], flow.action2.safeEnd[1], { atmosphere: "SMOKE", next: "FINAL_CHECK" }),
    stage("RISK_END", flow.action2.riskEnd[0], flow.action2.riskEnd[1], { atmosphere: "SMOKE_AND_FLAME", next: "FINAL_CHECK" }),
    stage("FINAL_CHECK", "One last question before the debrief.", "سؤال أخير قبل المراجعة.", {
      decision: true,
      atmosphere: "NONE",
      question: {
        type: "SEQUENCE",
        en: flow.finalCheck.en,
        ar: flow.finalCheck.ar,
        points: POINTS.final,
        answers: [
          {
            en: flow.finalCheck.correct[0],
            ar: flow.finalCheck.correct[1],
            correct: true,
            score: POINTS.final,
            next: "DEBRIEF",
          },
          ...flow.finalCheck.wrong.map(([en, ar]) => ({
            en,
            ar,
            score: -30,
            next: "DEBRIEF",
          })),
        ],
      },
    }),
    stage("DEBRIEF", flow.debrief[0], flow.debrief[1], { atmosphere: "NONE", next: null }),
  ];
}

// ── Scenario definitions ──────────────────────────────────────────────────

interface ScenarioSpec {
  code: string;
  title: Pair;
  description: Pair;
  category: string;
  fireClass: string;
  difficulty: string;
  minutes: number;
  scene: string;
  published: boolean;
  flow: FlowSpec;
}

const SCENARIOS: ScenarioSpec[] = [
  {
    code: "ELECTRICAL_TRANSFORMER_FIRE",
    title: ["Transformer fire in the substation yard", "حريق محول في ساحة المحطة الفرعية"],
    description: [
      "An 11 kV oil-filled transformer fails during a test run. Smoke, burning oil and a live compound test your priorities.",
      "محول زيتي 11 ك.ف يتعطل أثناء التشغيل التجريبي. الدخان والزيت المشتعل والمنطقة المكهربة تختبر أولوياتك.",
    ],
    category: "ELECTRICAL_TRANSFORMER_FIRE",
    fireClass: "ELECTRICAL",
    difficulty: "HARD",
    minutes: 18,
    scene: "TRANSFORMER",
    published: true,
    flow: {
      intro: [
        "It is 14:20 in the substation yard. The 11 kV oil-filled transformer that feeds the high-voltage test bay makes a low thump, and black smoke pushes out from under its cover. Burning oil is running across the gravel towards the cable trench. Two colleagues are still working 15 metres away near the test cage, and the compound gate is behind you.",
        "الساعة 14:20 في ساحة المحطة الفرعية. محول زيتي 11 ك.ف يغذي قاعة الاختبارات الكهربائية يُصدر صوت ارتطام خفيف، ويتصاعد دخان أسود من تحت غطائه. الزيت المشتعل يسيل على الحصى باتجاه خندق الكابلات. زميلان ما زالا يعملان على بعد 15 متراً قرب قفص الاختبار، وبوابة الساحة خلفك.",
      ],
      hazard: {
        en: "Which hazard should drive your next action?",
        ar: "أي خطر يجب أن يحدد إجراؤك التالي؟",
        correct: [
          "The transformer is still energised and may fail explosively; burning oil and toxic smoke spread fast.",
          "المحول ما زال مكهرباً وقد ينفجر؛ الزيت المشتعل والدخان السام ينتشران بسرعة.",
        ],
        wrong: [
          ["The gravel may be slippery underfoot.", "قد يكون الحصى زلقاً تحت قدميك."],
          ["The test bay is noisy, so warnings may not be heard.", "قاعة الاختبار صاخبة، وقد لا تُسمع التحذيرات."],
        ],
      },
      action1: {
        en: "What do you do in the first ten seconds?",
        ar: "ماذا تفعل في أول عشر ثوانٍ؟",
        correct: [
          "Stop at a safe distance, raise the alarm, move the two colleagues away and call the emergency number.",
          "توقف على مسافة آمنة، أطلق الإنذار، أبعد الزميلين، واتصل برقم الطوارئ.",
        ],
        acceptable: [
          "Shout a warning and run to the control room to report the fire and request isolation.",
          "اصرخ بالتحذير واركض إلى غرفة التحكم للإبلاغ عن الحريق وطلب فصل التيار.",
        ],
        unsafe: [
          "Grab the water hose and spray the transformer to cool it down.",
          "التقط خرطوم الماء ورشّ المحول لتبريده.",
        ],
        safeNote: [
          "You stop at the fence line. The alarm is raised, the two colleagues withdraw to the assembly point and the emergency call is made from a safe distance. Nobody approaches the compound.",
          "توقفت عند سياج الساحة. أُطلق الإنذار، وانسحب الزميلان إلى نقطة التجمع، وتم الاتصال بالطوارئ من مسافة آمنة. لم يقترب أحد من الساحة.",
        ],
        riskNote: [
          "Water reaches the live transformer. It flashes to steam, the jet conducts current back along the hose and an arc jumps from the cover. You are now part of the emergency instead of managing it.",
          "وصل الماء إلى المحول المكهرب. تبخر فوراً، ووصل التيار عبر الخرطوم، وقفز قوس كهربائي من الغطاء. أصبحت جزءاً من الحادث بدلاً من إدارته.",
        ],
      },
      extinguisher: {
        en: "For this 11 kV transformer fire, which extinguisher should the trainee use first?",
        ar: "في حريق محول 11 ك.ف هذا، أي طفاية يجب أن يستخدمها المتدرب أولاً؟",
        correct: [
          "No portable extinguisher by the trainee. Evacuate, keep the perimeter, and let authorized isolation and specialist fire crews handle it.",
          "لا يستخدم المتدرب أي طفاية يدوية. يتم الإخلاء وإبعاد الجميع، ويترك العزل لجهة كهربائية مخولة والإخماد لفرق الإطفاء المختصة.",
        ],
        wrong: [
          ["Water extinguisher to cool the transformer.", "طفاية ماء لتبريد المحول."],
          ["CO2 extinguisher while the transformer is still energized.", "طفاية CO2 بينما المحول ما زال مكهرباً."],
          ["Foam extinguisher to cover the burning oil from close range.", "طفاية رغوة لتغطية الزيت المشتعل من مسافة قريبة."],
        ],
        note: [
          "Correct: do not attack an energized transformer. Isolate by authorized staff and let specialist crews respond under the site emergency plan.",
          "الصحيح: لا تهاجم محولاً مكهرباً. يتم العزل من مختص مخول ويتدخل فريق الإطفاء المختص وفق خطة الطوارئ.",
        ],
      },
      action2: {
        en: "The 11 kV transformer is burning and the fire service is on the way. What is your role?",
        ar: "المحول 11 ك.ف مشتعل وفرقة الإطفاء في الطريق. ما دورك؟",
        correct: [
          "Keep everyone outside the exclusion zone, confirm isolation through the authorised utility team and leave fire suppression to the fire service.",
          "أبقِ الجميع خارج نطاق العزل، وتأكد من الفصل عبر فريق الكهرباء المخوّل، واترك الإخماد لفرقة الإطفاء.",
        ],
        acceptable: [
          "Keep the area clear, note the wind direction and wait for the fire service without attempting to extinguish.",
          "أبقِ المنطقة خالية، راقب اتجاه الريح، وانتظر الإطفاء دون محاولة الإخماد.",
        ],
        critical: [
          "Open the transformer inspection hatch to see exactly where the fire is.",
          "افتح فتحة تفتيش المحول لترى مكان الحريق بدقة.",
        ],
        safeEnd: [
          "The authorised utility confirms isolation, the compound stays cordoned and the fire service takes over suppression. Staff do not approach or use portable extinguishers on this transformer.",
          "أكد فريق الكهرباء المخوّل فصل التيار، وبقيت الساحة معزولة وتسلمت فرقة الإطفاء مهمة الإخماد. لا يقترب الموظفون ولا يستخدمون طفايات يدوية على هذا المحول.",
        ],
        riskEnd: [
          "The hatch opens and air rushes into the oil chamber. A fireball pushes out of the opening and the fire spreads to the cable trench. An inspection hatch is never opened on a live, burning transformer.",
          "تُفتح الفتحة فيندفع الهواء إلى غرفة الزيت. تخرج كرة لهب من الفتحة ويمتد الحريق إلى خندق الكابلات. لا تُفتح فتحة التفتيش أبداً على محول مكهرب مشتعل.",
        ],
      },
      finalCheck: {
        en: "Which sequence is correct for an electrical transformer fire?",
        ar: "أي تسلسل صحيح لحريق محول كهربائي؟",
        correct: [
          "Raise the alarm → evacuate and cordon the area → call the fire service → authorised utility team isolates the transformer → fire crews handle suppression.",
          "أطلق الإنذار ← أخلِ المنطقة واعزلها ← اتصل بالإطفاء ← يعزل فريق الكهرباء المخوّل المحول ← تتولى فرق الإطفاء الإخماد.",
        ],
        wrong: [
          ["Isolate the supply → fight the fire → raise the alarm → evacuate.", "افصل التيار ← أخمد الحريق ← أطلق الإنذار ← أخلِ المبنى."],
          ["Fight the fire → call the fire service → evacuate the area.", "أخمد الحريق ← اتصل بالإطفاء ← أخلِ المنطقة."],
        ],
      },
      debrief: [
        "An 11 kV oil-filled transformer fire is an exclusion-zone emergency. Raise the alarm, evacuate, keep clear, request authorised isolation, and let specialist fire crews handle suppression under the site plan. Staff do not approach or attempt portable-extinguisher attack.",
        "حريق محول زيتي بجهد 11 ك.ف حالة طوارئ تستلزم العزل. أطلق الإنذار وأخلِ الموقع وابتعد واطلب الفصل من الجهة المخوّلة، واترك الإخماد لفرق مختصة وفق خطة الموقع. لا يقترب الموظفون ولا يحاولون استخدام طفايات يدوية.",
      ],
    },
  },
  {
    code: "WOODEN_ROOM_FIRE",
    title: ["Fire in a wooden archive room", "حريق في غرفة أرشيف خشبية"],
    description: [
      "A waste-bin fire has spread to shelving in a small archive room full of paper and wooden furniture.",
      "حريق في سلة مهملات امتد إلى الأرفف في غرفة أرشيف صغيرة مليئة بالورق والأثاث الخشبي.",
    ],
    category: "WOODEN_ROOM_FIRE",
    fireClass: "A",
    difficulty: "MEDIUM",
    minutes: 15,
    scene: "WOODEN_ROOM",
    published: true,
    flow: {
      intro: [
        "You open the archive door to return a file and find the waste bin alight. Flames are licking the side of a wooden shelf and the room is filling with grey smoke. The door opens inwards, the corridor behind you is clear, and a water extinguisher is fixed beside the door.",
        "تفتح باب الأرشيف لإعادة ملف فتجد سلة المهملات مشتعلة. ألسنة اللهب تلامس رفاً خشبياً والغرفة تمتلئ بدخان رمادي. الباب يفتح للداخل، والممر خلفك خالٍ، وطفاية ماء مثبتة بجانب الباب.",
      ],
      hazard: {
        en: "What is the main hazard right now?",
        ar: "ما الخطر الرئيسي الآن؟",
        correct: [
          "Rapid fire growth from paper and wood, combined with smoke that will make the room untenable.",
          "نمو سريع للحريق بسبب الورق والخشب، مع دخان يجعل الغرفة غير قابلة للبقاء.",
        ],
        wrong: [
          ["The files may be damaged by water.", "قد تتلف الملفات بفعل الماء."],
          ["The door handle may be hot.", "قد يكون مقبض الباب ساخناً."],
        ],
      },
      action1: {
        en: "The fire is still small. What is your first action?",
        ar: "الحريق ما زال صغيراً. ما إجراؤك الأول؟",
        correct: [
          "Leave the door open, raise the alarm and evacuate the corridor before deciding whether to attack the fire.",
          "اترك الباب مفتوحاً، أطلق الإنذار وأخلِ الممر قبل أن تقرر مهاجمة الحريق.",
        ],
        acceptable: [
          "Shout for help, confirm the corridor is clear and send someone to call the fire service.",
          "اصرخ طالباً المساعدة، تأكد أن الممر خالٍ، وأرسل شخصاً للاتصال بالإطفاء.",
        ],
        unsafe: [
          "Step inside, close the door behind you and fight the fire alone so it cannot spread.",
          "ادخل وأغلق الباب خلفك وحاول إخماد الحريق وحدك حتى لا ينتشر.",
        ],
        safeNote: [
          "You keep your exit behind you, the alarm sounds and the corridor is cleared. The fire is still confined to one room, so a trained member of staff can make a short extinguisher attempt.",
          "أبقيت مخرجك خلفك، وعمل الإنذار، وأُخلي الممر. الحريق ما زال محصوراً في غرفة واحدة، لذا يمكن لموظف مدرب أن يحاول الإخماد لفترة قصيرة.",
        ],
        riskNote: [
          "The door closes behind you and the smoke layer drops. You lose sight of the exit, the heat builds and the fire gains the air it needs. A closed door is not a fire-fighting tactic.",
          "أُغلق الباب خلفك وانخفضت طبقة الدخان. فقدت رؤية المخرج، وارتفعت الحرارة، وحصل الحريق على الهواء الذي يحتاجه. إغلاق الباب ليس أسلوب مكافحة.",
        ],
      },
      extinguisher: {
        en: "The fire involves paper and wood (Class A) and is still small. Which extinguisher is correct?",
        ar: "الحريق يشمل ورقاً وخشباً (فئة A) وما زال صغيراً. ما الطفاية الصحيحة؟",
        correct: [
          "Water (Class A) or approved ABC dry powder extinguisher, used by trained staff only while keeping the exit behind you.",
          "طفاية ماء (فئة A) أو مسحوق جاف ABC معتمد، بواسطة شخص مدرّب فقط مع إبقاء المخرج خلفك.",
        ],
        wrong: [
          ["Class K wet chemical extinguisher.", "طفاية كيميائية رطبة فئة K."],
          ["CO2 only, because it works best on deep paper/wood fires.", "CO2 فقط لأنها الأفضل لحرائق الورق/الخشب المتعمقة."],
          ["Use water only after closing yourself inside the room.", "استخدم الماء فقط بعد إغلاق الباب عليك داخل الغرفة."],
        ],
        note: [
          "Paper/wood fires are Class A: water cools the fuel; ABC powder is also suitable for small contained fires. Always keep an exit behind you.",
          "حرائق الورق/الخشب فئة A: الماء يبرد الوقود، ومسحوق ABC مناسب أيضاً للحريق الصغير المحصور. أبقِ مخرجاً خلفك دائماً.",
        ],
      },
      action2: {
        en: "You are trained and the fire is small. Which action is correct?",
        ar: "أنت مدرب والحريق صغير. أي إجراء صحيح؟",
        correct: [
          "Use the water extinguisher in short bursts, keeping the door open and your exit behind you; withdraw if smoke thickens.",
          "استخدم طفاية الماء على دفعات قصيرة، مع إبقاء الباب مفتوحاً ومخرجك خلفك؛ وانسحب إذا كثف الدخان.",
        ],
        acceptable: [
          "Close the door, leave the building and let the fire service handle it.",
          "أغلق الباب، اخرج من المبنى، واترك الإطفاء يتولى المهمة.",
        ],
        critical: [
          "Break the windows to let the smoke out, then continue extinguishing.",
          "اكسر النوافذ لتصريف الدخان، ثم تابع الإخماد.",
        ],
        safeEnd: [
          "The fire is knocked down, the room is ventilated by the fire service and the cause is investigated. Your escape route stayed open the whole time.",
          "تم إخماد الحريق، ووفرت فرقة الإطفاء التهوية، وبُحث السبب. بقي طريق هروبك مفتوحاً طوال الوقت.",
        ],
        riskEnd: [
          "Breaking the windows feeds fresh air to the fire. The room flashes over and the smoke turns black. You created the conditions for a much larger fire.",
          "كسر النوافذ يغذي الحريق بالهواء النقي. تشتعل الغرفة بالكامل ويتحول الدخان إلى أسود. لقد خلقت ظروف حريق أكبر بكثير.",
        ],
      },
      finalCheck: {
        en: "Put the archive-room response in the right order.",
        ar: "رتّب استجابة غرفة الأرشيف بالترتيب الصحيح.",
        correct: [
          "Raise the alarm → keep the exit behind you → call the fire service → extinguish only a small fire if trained → evacuate if smoke thickens.",
          "أطلق الإنذار ← أبقِ المخرج خلفك ← اتصل بالإطفاء ← أخمد الحريق الصغير فقط إذا كنت مدرباً ← أخلِ إذا كثف الدخان.",
        ],
        wrong: [
          ["Extinguish first → then raise the alarm → then evacuate.", "أخمد أولاً ← ثم أطلق الإنذار ← ثم أخلِ."],
          ["Close all doors → break windows → fight the fire.", "أغلق كل الأبواب ← اكسر النوافذ ← حارب الحريق."],
        ],
      },
      debrief: [
        "Paper and wood fires grow quickly and produce dense smoke. The extinguisher is only for a small, contained fire with the exit behind you. Closing yourself in, breaking windows or fighting alone turns a manageable bin fire into a fatal one.",
        "حرائق الورق والخشب تنمو بسرعة وتنتج دخاناً كثيفاً. الطفاية مخصصة فقط لحريق صغير محصور مع بقاء المخرج خلفك. إغلاق نفسك في الغرفة أو كسر النوافذ أو المحاربة وحدك يحول حريق سلة مهملات بسيطاً إلى حريق قاتل.",
      ],
    },
  },
  {
    code: "GASOLINE_FIRE",
    title: ["Petrol pump fire at a filling station", "حريق عند مضخة وقود في محطة تعبئة"],
    description: [
      "A leaking dispenser hose spills petrol beside a vehicle. Vapour ignites at the pump and the pool fire spreads across the forecourt.",
      "خرطوم مضخة متسرب يسكب البنزين بجانب مركبة. يشتعل البخار عند المضخة ويمتد الحريق على ساحة المحطة.",
    ],
    category: "GASOLINE_FIRE",
    fireClass: "B",
    difficulty: "HARD",
    minutes: 15,
    scene: "GASOLINE",
    published: true,
    flow: {
      intro: [
        "At pump 3, a split delivery hose spills petrol beside a customer vehicle. Vapour flashes at the dispenser base and a low flame runs across the growing pool. Two customers remain at the next pump; a remote emergency stop is beside the safe exit.",
        "عند المضخة 3، يسكب خرطوم تالف البنزين بجانب مركبة أحد العملاء. يشتعل البخار عند قاعدة المضخة ويمتد لهب منخفض فوق البركة المتزايدة. لا يزال عميلان عند المضخة المجاورة؛ وزر الإيقاف الطارئ عن بُعد قرب المخرج الآمن.",
      ],
      hazard: {
        en: "Which hazard makes this fire different from a paper fire?",
        ar: "أي خطر يجعل هذا الحريق مختلفاً عن حريق الورق؟",
        correct: [
          "Petrol vapour is heavier than air and can flash back or explode far from the visible flame.",
          "بخار البنزين أثقل من الهواء ويمكن أن يعود باللهب أو ينفجر بعيداً عن اللهب المرئي.",
        ],
        wrong: [
          ["The station canopy may block the sun.", "قد تحجب مظلة المحطة الشمس."],
          ["The vehicle may need refuelling later.", "قد تحتاج المركبة إلى الوقود لاحقاً."],
        ],
      },
      action1: {
        en: "What is your first action?",
        ar: "ما إجراؤك الأول؟",
        correct: [
          "Raise the manual alarm from the safe exit, operate the remote pump emergency stop only if safely reachable, evacuate upwind and call the fire service.",
          "أطلق الإنذار اليدوي من المخرج الآمن، واضغط إيقاف المضخة عن بُعد فقط إن أمكن بأمان، وأخلِ عكس اتجاه الريح واتصل بالإطفاء.",
        ],
        acceptable: [
          "Warn customers to withdraw upwind and call the station control room to isolate the fuel supply remotely.",
          "حذّر العملاء لينسحبوا عكس اتجاه الريح واتصل بغرفة التحكم لعزل الوقود عن بُعد.",
        ],
        unsafe: [
          "Throw water on the spill to dilute the petrol and wash it into the drain.",
          "ألقِ الماء على الانسكاب لتخفيف البنزين ودفعه إلى المصرف.",
        ],
        safeNote: [
          "The manual alarm sounds, the remote stop shuts the dispenser and customers withdraw upwind. The forecourt is cleared; nobody approaches the pump or creates an ignition source.",
          "يعمل الإنذار اليدوي ويتوقف تدفق الوقود بالإيقاف عن بُعد وينسحب العملاء عكس اتجاه الريح. أُخليت الساحة ولم يقترب أحد من المضخة أو يُحدث مصدر اشتعال.",
        ],
        riskNote: [
          "Water pushes burning petrol beneath the parked vehicle and toward the next dispenser. Vapour flashes back under the canopy, trapping customers between the fire and the exit.",
          "يدفع الماء البنزين المشتعل تحت المركبة المتوقفة ونحو المضخة المجاورة. يعود البخار للاشتعال تحت المظلة ويحاصر العملاء بين الحريق والمخرج.",
        ],
      },
      extinguisher: {
        en: "A small fuel spill fire is at the pump (Class B). If trained and it is safe, which extinguisher type is suitable?",
        ar: "حريق وقود صغير عند المضخة (فئة B). إذا كان الشخص مدرباً والظرف آمناً، ما نوع الطفاية المناسبة؟",
        correct: [
          "Dry chemical powder (ABC/BC) or foam suitable for flammable liquid fires, only for a small incipient fire.",
          "مسحوق كيميائي جاف (ABC/BC) أو رغوة مناسبة لحرائق السوائل المشتعلة، فقط لحريق صغير في بدايته.",
        ],
        wrong: [
          ["Water jet extinguisher.", "طفاية ماء بدفق مباشر."],
          ["Class K wet chemical extinguisher.", "طفاية كيميائية رطبة فئة K."],
          ["No extinguisher type matters; use anything available at close range.", "النوع لا يهم؛ استخدم أي شيء متاح من مسافة قريبة."],
        ],
        note: [
          "Flammable liquid (Class B) fires need ABC/BC dry chemical or foam. Never use water jet on fuel; and only attempt if small, isolated, and you have a safe exit.",
          "حرائق السوائل المشتعلة (فئة B) تحتاج مسحوقاً جافاً ABC/BC أو رغوة. لا تستخدم ماءً بدفق مباشر على الوقود، ولا تحاول الإخماد إلا إذا كان الحريق صغيراً ومعزولاً ويوجد مخرج آمن.",
        ],
      },
      action2: {
        en: "The petrol pool is now two metres wide below the dispenser. What is your role?",
        ar: "أصبحت بركة البنزين بعرض مترين أسفل المضخة. ما دورك؟",
        correct: [
          "Keep everyone out, confirm remote fuel isolation and let the fire service handle this pool fire with suitable foam. Trainees do not approach with extinguishers.",
          "أبعد الجميع وتأكد من عزل الوقود عن بُعد واترك لفرقة الإطفاء التعامل مع البركة برغوة مناسبة. لا يقترب المتدربون بالطفايات.",
        ],
        acceptable: [
          "Warn arriving vehicles away, extend the cordon and wait for fire crews without entering the forecourt.",
          "امنع المركبات القادمة من الاقتراب، ووسّع نطاق العزل، وانتظر فرق الإطفاء دون دخول الساحة.",
        ],
        critical: [
          "Drive the customer vehicle through the flames to clear the pump.",
          "قد مركبة العميل عبر اللهب لإبعادها عن المضخة.",
        ],
        safeEnd: [
          "The forecourt remains cordoned. Fire crews extinguish the spill with foam after fuel isolation, inspect dispensers and reopen only when vapours are safe.",
          "بقيت ساحة المحطة معزولة. أطفأت الفرق الانسكاب بالرغوة بعد عزل الوقود وفحصت المضخات ولم تفتح الموقع إلا بعد زوال الأبخرة الخطرة.",
        ],
        riskEnd: [
          "The vehicle crosses the burning pool. Petrol splashes under the canopy, flames reach the dispenser and the route out is cut off. Never drive through a fuel fire.",
          "تعبر المركبة البركة المشتعلة. يتناثر البنزين تحت المظلة ويصل اللهب إلى المضخة وينقطع طريق الخروج. لا تقد مركبة عبر حريق وقود أبداً.",
        ],
      },
      finalCheck: {
        en: "Which sequence is correct for a petrol fire?",
        ar: "أي تسلسل صحيح لحريق بنزين؟",
        correct: [
          "Raise the manual alarm → use the remote fuel stop if safe → evacuate upwind and block entry → call the fire service → leave foam attack to trained fire crews.",
          "أطلق الإنذار اليدوي ← استخدم إيقاف الوقود عن بُعد إن كان آمناً ← أخلِ عكس الريح وامنع الدخول ← اتصل بالإطفاء ← اترك استخدام الرغوة لفرق مختصة.",
        ],
        wrong: [
          ["Drive through the spill to move the vehicle → then isolate the pumps.", "اعبر الانسكاب بالمركبة لإبعادها ← ثم اعزل المضخات."],
          ["Use a water jet at the dispenser → then send customers to the exit.", "استخدم نفاثة ماء على المضخة ← ثم وجّه العملاء إلى المخرج."],
        ],
      },
      debrief: [
        "Petrol vapour can travel and flash back beneath the station canopy. Raise the manual alarm, stop fuel remotely only if safe, evacuate upwind and keep all vehicles out. A two-metre dispenser fire is for fire crews, who use suitable foam under the site emergency plan; do not use water.",
        "قد ينتقل بخار البنزين ويشتعل مجدداً تحت مظلة المحطة. أطلق الإنذار اليدوي وأوقف الوقود عن بُعد إن كان آمناً وأخلِ عكس الريح وامنع المركبات. حريق مضخة بعرض مترين من اختصاص فرق الإطفاء التي تستخدم رغوة مناسبة وفق خطة الموقع؛ لا تستخدم الماء.",
      ],
    },
  },
  {
    code: "KITCHEN_OIL_FIRE",
    title: ["Cooking oil fire in the staff kitchen", "حريق زيت طهي في مطبخ الموظفين"],
    description: [
      "A deep fryer overheats in the staff kitchen. Flames rise from the oil and a colleague reaches for a glass of water.",
      "قلاية عميقة ترتفع حرارتها في مطبخ الموظفين. يتصاعد اللهب من الزيت ويمد زميل يده إلى كوب ماء.",
    ],
    category: "KITCHEN_OIL_FIRE",
    fireClass: "K",
    difficulty: "MEDIUM",
    minutes: 12,
    scene: "KITCHEN",
    published: true,
    flow: {
      intro: [
        "The staff kitchen is busy at lunchtime. The deep fryer has been left on and the oil is smoking. Flames appear above the oil, the extractor hood starts to stain with soot, and a colleague picks up a jug of water.",
        "مطبخ الموظفين مزدحم وقت الغداء. القلاية العميقة تُركت تعمل والزيت يتصاعد منه الدخان. يظهر لهب فوق الزيت، ويبدأ الشفاط في التلطخ بالسخام، ويلتقط زميل إبريق ماء.",
      ],
      hazard: {
        en: "What is the critical hazard in a chip-pan fire?",
        ar: "ما الخطر الحرج في حريق زيت القلي؟",
        correct: [
          "Water turns to steam and throws burning oil into the air, creating a fireball.",
          "الماء يتحول إلى بخار ويقذف الزيت المشتعل في الهواء، مكوناً كرة لهب.",
        ],
        wrong: [
          ["The extractor hood may be noisy.", "قد يكون الشفاط صاخباً."],
          ["The kitchen floor may become greasy.", "قد تصبح أرضية المطبخ دهنية."],
        ],
      },
      action1: {
        en: "Your colleague is about to throw water. What do you do first?",
        ar: "زميلك على وشك إلقاء الماء. ماذا تفعل أولاً؟",
        correct: [
          "Stop them, raise the alarm and clear everyone from the kitchen.",
          "أوقفه، أطلق الإنذار، وأخرج الجميع من المطبخ.",
        ],
        acceptable: [
          "Shout a warning and switch off the fryer at the wall if it is safe to reach.",
          "اصرخ بالتحذير وأطفئ القلاية من المفتاح الجداري إذا كان الوصول آمناً.",
        ],
        unsafe: [
          "Let them throw the water while you fetch the extinguisher.",
          "دعهم يلقون الماء بينما تجلب الطفاية.",
        ],
        safeNote: [
          "The water is stopped, the alarm sounds and the kitchen is cleared. The fire is still inside the fryer, so there is one controlled option left.",
          "أُوقف الماء، وعمل الإنذار، وأُخلي المطبخ. الحريق ما زال داخل القلاية، لذا تبقى هناك خيارات محدودة.",
        ],
        riskNote: [
          "The water hits the hot oil. Steam explodes through the oil, a fireball reaches the ceiling and burning oil sprays across the kitchen. Your colleague is burned.",
          "يصل الماء إلى الزيت الساخن. ينفجر البخار عبر الزيت، وتصل كرة اللهب إلى السقف، ويتطاير الزيت المشتعل في المطبخ. يُصاب زميلك بحروق.",
        ],
      },
      extinguisher: {
        en: "After the hood suppression system is activated and power is isolated, which extinguisher is appropriate for hot cooking oil (Class K)?",
        ar: "بعد تفعيل نظام الإخماد الثابت وعزل الطاقة، ما الطفاية المناسبة لزيت طهي حار (فئة K)؟",
        correct: [
          "Class K wet chemical extinguisher, used by trained staff only after suppression/isolation.",
          "طفاية كيميائية رطبة فئة K، يستخدمها شخص مدرّب فقط بعد تفعيل الإخماد/العزل.",
        ],
        wrong: [
          ["Water extinguisher to cool the burning oil.", "طفاية ماء لتبريد الزيت المشتعل."],
          ["CO2 only, aimed into the oil from close range.", "CO2 فقط، مع توجيهها داخل الزيت من مسافة قريبة."],
          ["Foam/water jet to blanket the fryer.", "رغوة/دفق ماء لتغطية المقلاة."],
        ],
        note: [
          "Class K wet chemical cools and saponifies hot cooking oil. Water on hot oil causes violent fire spread.",
          "طفاية K الكيميائية الرطبة تبرد الزيت وتحوّله إلى طبقة صابونية. الماء على زيت حار يسبب انتشاراً عنيفاً للحريق.",
        ],
      },
      action2: {
        en: "The fixed hood suppression has discharged and power is isolated. A Class K wet-chemical extinguisher is by the exit. What is correct?",
        ar: "عمل نظام الإخماد الثابت في الشفاط وفُصلت الطاقة. توجد طفاية كيميائية رطبة فئة K عند المخرج. ما الصحيح؟",
        correct: [
          "If trained, the fire is still small and the exit is clear, use the Class K extinguisher as labelled after the fixed system has activated; otherwise withdraw and call the fire service.",
          "إذا كنت مدرباً والحريق ما زال صغيراً والمخرج واضحاً، فاستخدم طفاية K حسب ملصقها بعد عمل النظام الثابت؛ وإلا فانسحب واتصل بالإطفاء.",
        ],
        acceptable: [
          "Leave the kitchen, close the door and wait for the fire service.",
          "اخرج من المطبخ، أغلق الباب وانتظر فرقة الإطفاء.",
        ],
        critical: [
          "Carry the burning pan outside through the busy canteen.",
          "احمل المقلاة المشتعلة إلى الخارج عبر الكافتيريا المزدحمة.",
        ],
        safeEnd: [
          "The hood system has contained the fire, the appliance is isolated and the fire service checks the kitchen before the fryer is tagged out for service.",
          "احتوى نظام الشفاط الحريق، وعُزل الجهاز، وتفحص فرقة الإطفاء المطبخ قبل وضع بطاقة على القلاية وإخراجها من الخدمة للصيانة.",
        ],
        riskEnd: [
          "The pan is unstable, oil spills over the rim and the fire spreads across the floor. Moving burning oil is one of the most common causes of serious kitchen burns.",
          "المقلاة غير مستقرة، ينسكب الزيت من الحافة، ويمتد الحريق على الأرض. تحريك الزيت المشتعل من أكثر أسباب حروق المطابخ الخطيرة.",
        ],
      },
      finalCheck: {
        en: "Correct order for a cooking-oil fire?",
        ar: "الترتيب الصحيح لحريق زيت الطهي؟",
        correct: [
          "Stop water → raise the alarm and clear the kitchen → activate fixed hood suppression if safe → isolate heat → use Class K only after fixed suppression and only if trained.",
          "أوقف الماء ← أطلق الإنذار وأخلِ المطبخ ← فعّل نظام الشفاط الثابت إن كان آمناً ← افصل الحرارة ← استخدم طفاية K بعد النظام الثابت وبواسطة مدرّب فقط.",
        ],
        wrong: [
          ["Throw water → then cover the pan → then call the fire service.", "ألقِ الماء ← ثم غطِّ المقلاة ← ثم اتصل بالإطفاء."],
          ["Carry the pan outside → then raise the alarm → then return to the kitchen.", "احمل المقلاة للخارج ← ثم أطلق الإنذار ← ثم عد إلى المطبخ."],
        ],
      },
      debrief: [
        "Cooking-oil fires are Class K. Stop water, raise the alarm, clear the kitchen, activate the fixed hood system and isolate heat if safe. Use the Class K wet-chemical extinguisher only after fixed suppression has activated, only if trained, and according to its label. Otherwise withdraw and call the fire service.",
        "حرائق زيت الطهي من الفئة K. أوقف الماء وأطلق الإنذار وأخلِ المطبخ وفعّل نظام الشفاط الثابت وافصل الحرارة إن كان ذلك آمناً. لا تستخدم طفاية K الكيميائية الرطبة إلا بعد عمل النظام الثابت، وبواسطة مدرّب ووفق ملصق الطفاية. وإلا فانسحب واتصل بالإطفاء.",
      ],
    },
  },
  {
    code: "WAREHOUSE_FIRE",
    title: ["Cardboard fire in a storage warehouse", "حريق كرتون في مستودع تخزين"],
    description: [
      "A stack of cardboard pallets is burning beside racking loaded with packaging. A forklift is parked nearby.",
      "كومة من منصات الكرتون تحترق بجانب أرفف محملة بمواد التغليف. رافعة شوكية متوقفة قربها.",
    ],
    category: "WAREHOUSE_FIRE",
    fireClass: "A",
    difficulty: "MEDIUM",
    minutes: 15,
    scene: "WAREHOUSE",
    published: true,
    flow: {
      intro: [
        "The warehouse is 40 metres wide and the racking runs the full length. A stack of flattened cardboard has caught fire beside an aisle, and flames are reaching the lower shelf of packaging. The smoke is banking across the roof. Your forklift is parked with the keys in it, and the main exit is 30 metres behind you.",
        "المستودع بعرض 40 متراً والأرفف تمتد بطوله. كومة من الكرتون المسطح اشتعلت بجانب ممر، واللهب يلامس الرف السفلي لمواد التغليف. الدخان يتجمع تحت السقف. رافعتك الشوكية متوقفة والمفتاح فيها، والمخرج الرئيسي على بعد 30 متراً خلفك.",
      ],
      hazard: {
        en: "What makes this fire escalate quickly?",
        ar: "ما الذي يجعل هذا الحريق يتزايد بسرعة؟",
        correct: [
          "The fuel load is continuous along the racking, and the smoke will obscure the 30-metre exit.",
          "الحمل الوقودي متصل على طول الأرفف، والدخان سيحجب المخرج على بعد 30 متراً.",
        ],
        wrong: [
          ["The forklift may block the aisle.", "قد تعيق الرافعة الشوكية الممر."],
          ["Cardboard boxes are heavy to move.", "صناديق الكرتون ثقيلة النقل."],
        ],
      },
      action1: {
        en: "The alarm point is 20 metres along the wall. What do you do?",
        ar: "نقطة الإنذار على بعد 20 متراً على الحائط. ماذا تفعل؟",
        correct: [
          "Walk at a controlled pace along the wall, raise the alarm and confirm the evacuation route is clear.",
          "سِر بخطوات مضبوطة على طول الحائط، أطلق الإنذار وتأكد أن طريق الإخلاء خالٍ.",
        ],
        acceptable: [
          "Call the emergency number on your radio and start moving people towards the main exit.",
          "اتصل برقم الطوارئ عبر جهاز اللاسلكي وابدأ بإخراج الناس نحو المخرج الرئيسي.",
        ],
        unsafe: [
          "Drive the forklift into the smoke to pull the burning pallets away from the racking.",
          "قد الرافعة الشوكية إلى داخل الدخان لسحب المنصات المشتعلة بعيداً عن الأرفف.",
        ],
        safeNote: [
          "The alarm is raised and the fire team is called. The aisle stays clear for the evacuation, and nobody enters the smoke.",
          "أُطلق الإنذار واستُدعيت فرقة الحريق. بقي الممر خالياً للإخلاء، ولم يدخل أحد إلى الدخان.",
        ],
        riskNote: [
          "The forklift enters the smoke, the driver loses the aisle line and strikes the racking. Now there is a fire, a blocked exit and a machine in the middle of it.",
          "تدخل الرافعة الشوكية إلى الدخان، فيفقد السائق خط الممر ويرتطم بالأرفف. أصبح لدينا حريق ومخرج مسدود وآلة في المنتصف.",
        ],
      },
      extinguisher: {
        en: "The fire involves paper/wood packaging (Class A) and is still small. Which extinguisher is suitable?",
        ar: "الحريق يشمل ورق/خشب (فئة A) وما زال صغيراً. أي طفاية مناسبة؟",
        correct: [
          "Water or approved ABC dry powder extinguisher for a small Class A fire, used by trained staff only with a clear exit.",
          "طفاية ماء أو مسحوق جاف ABC معتمد لحريق فئة A صغير، بواسطة شخص مدرّب فقط مع وجود مخرج واضح خلفه.",
        ],
        wrong: [
          ["CO2 is the best choice for deep-seated paper/wood fire.", "CO2 هو الخيار الأفضل لحريق ورق/خشب متعمق."],
          ["Wet chemical (Class K) extinguisher.", "طفاية كيميائية رطبة (فئة K)."],
          ["Any extinguisher is fine; type does not matter.", "أي طفاية مناسبة؛ النوع لا يهم."],
        ],
        note: [
          "Class A (paper/wood) is controlled with water cooling or approved ABC powder when small and contained. The user must be trained and keep an exit behind them.",
          "حرائق الفئة A (ورق/خشب) تُكافح بالماء للتبريد أو مسحوق ABC المعتمد عندما تكون صغيرة ومحصورة. يجب أن يكون المستخدم مدرباً ويحافظ على مخرج خلفه.",
        ],
      },
      action2: {
        en: "The fire is confined to one pallet stack. A water extinguisher is 5 metres away. What is correct?",
        ar: "الحريق محصور في كومة منصات واحدة. طفاية ماء على بعد 5 أمتار. ما الصحيح؟",
        correct: [
          "Only trained staff may attack a small fire with the water extinguisher while keeping the aisle and exit clear; otherwise evacuate.",
          "الموظفون المدربون فقط قد يهاجمون حريقاً صغيراً بطفاية الماء مع إبقاء الممر والمخرج خاليين؛ وإلا فأخلِ.",
        ],
        acceptable: [
          "Close the nearest fire door, keep away and let the fire team take over.",
          "أغلق أقرب باب حريق، ابقَ بعيداً واترك فرقة الحريق تتولى المهمة.",
        ],
        critical: [
          "Raise the roller shutter door to let the smoke out.",
          "ارفع باب المستودع لتصريف الدخان.",
        ],
        safeEnd: [
          "The fire is knocked down or kept in check until the fire team arrives. The evacuation route stayed open and the racking was protected.",
          "تم إخماد الحريق أو احتواؤه حتى وصول فرقة الحريق. بقي طريق الإخلاء مفتوحاً وحُمت الأرفف.",
        ],
        riskEnd: [
          "The shutter rises and air rushes in. The fire crosses the aisle in seconds and the smoke layer descends. Venting a warehouse fire without control is never safe.",
          "يرتفع الباب ويهب الهواء إلى الداخل. يعبر الحريق الممر في ثوانٍ وتنخفض طبقة الدخان. تهوية حريق مستودع دون سيطرة ليست آمنة أبداً.",
        ],
      },
      finalCheck: {
        en: "Correct warehouse-fire sequence?",
        ar: "التسلسل الصحيح لحريق المستودع؟",
        correct: [
          "Raise the alarm → evacuate along the wall → confirm exits → call the fire team → only trained staff tackle a small fire.",
          "أطلق الإنذار ← أخلِ بمحاذاة الحائط ← تأكد من المخارج ← اتصل بفرقة الحريق ← الموظفون المدربون فقط يتعاملون مع حريق صغير.",
        ],
        wrong: [
          ["Open the shutter → move pallets with the forklift → then call the fire team.", "افتح الباب ← حرّك المنصات بالرافعة ← ثم اتصل بفرقة الحريق."],
          ["Fight the fire from the racking → then raise the alarm → then evacuate.", "حارب الحريق من الأرفف ← ثم أطلق الإنذار ← ثم أخلِ."],
        ],
      },
      debrief: [
        "Warehouse fires spread through continuous fuel loads and produce smoke that hides exits within seconds. People first, alarm second, fire team third. Vehicles and shutters are never part of the first response, and only trained staff attempt a small fire with a clear escape route.",
        "حرائق المستودعات تنتشر عبر أحمال وقودية متصلة وتنتج دخاناً يخفي المخارج في ثوانٍ. الأشخاص أولاً، الإنذار ثانياً، فرقة الحريق ثالثاً. المركبات والأبواب ليست جزءاً من الاستجابة الأولى، والموظفون المدربون فقط يحاولون إخماد حريق صغير مع طريق هروب واضح.",
      ],
    },
  },
  {
    code: "ELECTRICAL_PANEL_FIRE",
    title: ["Distribution board fire in the workshop", "حريق لوحة توزيع في الورشة"],
    description: [
      "A workshop distribution board starts sparking and smoking while technicians are working nearby.",
      "لوحة توزيع في الورشة تبدأ بإصدار شرارات ودخان بينما يعمل الفنيون بالقرب منها.",
    ],
    category: "ELECTRICAL_PANEL_FIRE",
    fireClass: "ELECTRICAL",
    difficulty: "MEDIUM",
    minutes: 12,
    scene: "ELECTRICAL_PANEL",
    published: true,
    flow: {
      intro: [
        "Sparks and white smoke come from a distribution board on the workshop wall. The panel is still live, a stanley knife and metal conduit are on the bench below it, and two technicians are working within arm's reach.",
        "شرارات ودخان أبيض يخرجان من لوحة توزيع على جدار الورشة. اللوحة ما زالت مكهربة، وسكين وماسورة معدنية على الطاولة تحتها، وفنيان يعملان على مرمى ذراع منها.",
      ],
      hazard: {
        en: "Why is this more than a small electrical fault?",
        ar: "لماذا هذا أكثر من عطل كهربائي صغير؟",
        correct: [
          "The panel is live and the fire can arc or re-ignite until the supply is isolated.",
          "اللوحة مكهربة والحريق قد يقوس أو يعود للاشتعال حتى فصل التيار.",
        ],
        wrong: [
          ["The panel is only dusty.", "اللوحة مغبرة فقط."],
          ["The workshop lights may go out.", "قد تنطفئ أنوار الورشة."],
        ],
      },
      action1: {
        en: "What is your first action?",
        ar: "ما إجراؤك الأول؟",
        correct: [
          "Move the technicians back, raise the alarm and have an authorised person isolate the board.",
          "أبعد الفنيين، أطلق الإنذار، واطلب من شخص معتمد فصل اللوحة.",
        ],
        acceptable: [
          "Clear the area and call the site electrician before doing anything else.",
          "أخلِ المنطقة واتصل بكهربائي الموقع قبل أي إجراء آخر.",
        ],
        unsafe: [
          "Spray the panel with the nearest water extinguisher.",
          "رشّ اللوحة بأقرب طفاية ماء.",
        ],
        safeNote: [
          "The technicians step back, the alarm is raised and the board is isolated by an authorised electrician. The area is clear before any extinguisher is considered.",
          "تراجع الفنيون، وأُطلق الإنذار، وفصل الكهربائي المعتمد اللوحة. المنطقة خالية قبل التفكير في أي طفاية.",
        ],
        riskNote: [
          "Water hits the live panel. Current travels through the jet, the panel arcs and the technician holding the extinguisher receives a shock.",
          "يصل الماء إلى اللوحة المكهربة. ينتقل التيار عبر النفاثة، وتقوس اللوحة، ويتعرض الفني الحامل للطفاية لصعقة كهربائية.",
        ],
      },
      extinguisher: {
        en: "The panel is still energized. Which extinguisher/response is correct for the trainee?",
        ar: "اللوحة ما زالت مكهربة. ما الطفاية/الاستجابة الصحيحة للمتدرب؟",
        correct: [
          "Do not use water. Keep clear and let authorized personnel isolate power; only a suitable non-conductive extinguisher (e.g. CO2/clean agent) is used after isolation by trained responders.",
          "لا تستخدم الماء. ابتعد ودع المختص المخول يعزل التيار؛ ولا تُستخدم إلا طفاية غير موصلة مناسبة (مثل CO2/عامل نظيف) بعد العزل وبواسطة مستجيبين مدربين.",
        ],
        wrong: [
          ["Water extinguisher on the energized panel.", "طفاية ماء على اللوحة المكهربة."],
          ["Foam extinguisher directly into the live panel.", "طفاية رغوة مباشرة داخل اللوحة الحية."],
          ["Any extinguisher is fine as long as you stand close.", "أي طفاية مناسبة ما دمت قريباً."],
        ],
        note: [
          "Energized electrical fires require isolation first. Water/foam conduct electricity; non-conductive agents (CO2/clean agent) are for trained responders after isolation.",
          "حرائق الكهرباء المكهربة تتطلب العزل أولاً. الماء/الرغوة موصلان للكهرباء؛ والعوامل غير الموصلة (CO2/عامل نظيف) للمستجيبين المدربين بعد العزل.",
        ],
      },
      action2: {
        en: "The board is isolated and the fire is small. A CO2 extinguisher is nearby. What is correct?",
        ar: "اللوحة مفصولة والحريق صغير. طفاية CO2 قريبة. ما الصحيح؟",
        correct: [
          "If trained, use CO2 on the small fire, keep clear of the panel and watch for re-ignition until the fire service arrives.",
          "إذا كنت مدرباً، استخدم CO2 على الحريق الصغير، وابقَ بعيداً عن اللوحة وراقب عودة الاشتعال حتى وصول الإطفاء.",
        ],
        acceptable: [
          "Leave the area closed and let the fire service inspect the panel.",
          "اترك المنطقة مغلقة ودع فرقة الإطفاء تفحص اللوحة.",
        ],
        critical: [
          "Open the panel cover to spray directly onto the busbars.",
          "افتح غطاء اللوحة لرشّ القضبان مباشرة.",
        ],
        safeEnd: [
          "The fire is out, the panel is locked out and tagged, and an electrician finds the cause before the board is re-energised.",
          "أُخمد الحريق، وعُزلت اللوحة ووُضعت عليها بطاقة، ووجد الكهربائي السبب قبل إعادة التكهرب.",
        ],
        riskEnd: [
          "The cover opens onto live busbars and the arc flashes in your face. Even isolated, a panel can hold stored energy.",
          "يُفتح الغطاء على قضبان مكهربة ويقوس القوس في وجهك. حتى بعد الفصل، قد تحتفظ اللوحة بطاقة مخزنة.",
        ],
      },
      finalCheck: {
        en: "Correct sequence for a live panel fire?",
        ar: "التسلسل الصحيح لحريق لوحة مكهربة؟",
        correct: [
          "Move people back → raise the alarm → isolate by an authorised person → call the fire service → use CO2 only on a small fire if trained.",
          "أبعد الأشخاص ← أطلق الإنذار ← افصل بواسطة شخص معتمد ← اتصل بالإطفاء ← استخدم CO2 فقط على حريق صغير إذا كنت مدرباً.",
        ],
        wrong: [
          ["Open the panel → spray water → then isolate.", "افتح اللوحة ← رشّ الماء ← ثم افصل."],
          ["Use CO2 while live → then raise the alarm → then evacuate.", "استخدم CO2 وهي مكهربة ← ثم أطلق الإنذار ← ثم أخلِ."],
        ],
      },
      debrief: [
        "Electrical panel fires stay dangerous until isolation. Water conducts, opening covers exposes live parts, and re-ignition is common. Alarm, isolation by an authorised person, then CO2 only for a small fire by trained staff.",
        "حرائق لوحات التوزيع تبقى خطرة حتى الفصل. الماء موصل، وفتح الأغطية يكشف أجزاء مكهربة، وعودة الاشتعال شائعة. الإنذار، ثم الفصل بواسطة شخص معتمد، ثم CO2 فقط لحريق صغير على يد موظفين مدربين.",
      ],
    },
  },
  {
    code: "INDUSTRIAL_EQUIPMENT_FIRE",
    title: ["Fire in industrial processing equipment", "حريق في معدات تصنيع صناعية"],
    description: [
      "A hydraulic unit on a production line overheats and ignites, with the line still running.",
      "وحدة هيدروليكية على خط إنتاج ترتفع حرارتها وتشتعل، والخط ما زال يعمل.",
    ],
    category: "INDUSTRIAL_EQUIPMENT_FIRE",
    fireClass: "B",
    difficulty: "HARD",
    minutes: 15,
    scene: "INDUSTRIAL",
    published: true,
    flow: {
      intro: [
        "The hydraulic power unit at the end of line 3 is spraying a fine oil mist and flames are visible around the pump housing. The line is still running, the emergency stop is 8 metres away, and two operators are trying to reach the control panel through the mist.",
        "وحدة الطاقة الهيدروليكية في نهاية الخط 3 ترشّ رذاذ زيت ناعم واللهب مرئي حول غلاف المضخة. الخط ما زال يعمل، وزر الإيقاف الطارئ على بعد 8 أمتار، ومشغّلان يحاولان الوصول إلى لوحة التحكم عبر الرذاذ.",
      ],
      hazard: {
        en: "What is the priority hazard here?",
        ar: "ما الخطر ذو الأولوية هنا؟",
        correct: [
          "Pressurised hydraulic oil can spray and flash, and the running line keeps feeding energy to the fire.",
          "الزيت الهيدروليكي المضغوط قد يرشّ ويشتعل، والخط العامل يغذي الحريق بالطاقة.",
        ],
        wrong: [
          ["The floor may be oily near the pump.", "قد تكون الأرضية زيتية قرب المضخة."],
          ["The production target may be missed.", "قد لا يتحقق هدف الإنتاج."],
        ],
      },
      action1: {
        en: "What do you do first?",
        ar: "ماذا تفعل أولاً؟",
        correct: [
          "Stop the line using the emergency stop, move the operators back and raise the alarm.",
          "أوقف الخط بزر الإيقاف الطارئ، أبعد المشغلين، وأطلق الإنذار.",
        ],
        acceptable: [
          "Shout to the operators to withdraw and call the shift supervisor before approaching.",
          "اصرخ للمشغلين بالانسحاب واتصل بمشرف الوردية قبل الاقتراب.",
        ],
        unsafe: [
          "Reach into the mist to close the hydraulic valve by hand.",
          "مدّ يدك داخل الرذاذ لإغلاق الصمام الهيدروليكي يدوياً.",
        ],
        safeNote: [
          "The line stops, the operators withdraw and the alarm is raised. Energy to the fire is cut at the source.",
          "يتوقف الخط، ينسحب المشغلون، ويُطلق الإنذار. تُقطع الطاقة عن الحريق من المصدر.",
        ],
        riskNote: [
          "The valve is hot and under pressure. Oil sprays onto your arm and ignites, and the fire follows the mist towards the operators.",
          "الصمام ساخن وتحت الضغط. يرشّ الزيت على ذراعك ويشتعل، ويتبع الحريق الرذاذ نحو المشغلين.",
        ],
      },
      extinguisher: {
        en: "A small hydraulic oil fire has started (flammable liquid, Class B). Which extinguisher is suitable if trained and it is safe?",
        ar: "بدأ حريق زيت هيدروليكي صغير (سائل مشتعل فئة B). ما الطفاية المناسبة إذا كنت مدرباً وكان الوضع آمناً؟",
        correct: [
          "ABC/BC dry chemical or foam extinguisher suitable for Class B flammable liquid fires, only if the source is being isolated and exit is clear.",
          "طفاية مسحوق جاف ABC/BC أو رغوة مناسبة لحرائق السوائل المشتعلة فئة B، فقط إذا كان يتم عزل المصدر والمخرج واضحاً.",
        ],
        wrong: [
          ["Water jet extinguisher on burning oil.", "طفاية ماء بدفق مباشر على الزيت المشتعل."],
          ["Class K wet chemical (for cooking oil only) as the best choice here.", "طفاية كيميائية رطبة فئة K (لزيت الطهي فقط) كأفضل خيار هنا."],
          ["Use any extinguisher while standing in the oil leak.", "استخدم أي طفاية وأنت تقف داخل تسرب الزيت."],
        ],
        note: [
          "Hydraulic oil is a Class B flammable liquid: use ABC/BC dry chemical or foam. Isolate the source first; do not use water jet and do not stand in the spill.",
          "زيت الهيدروليك سائل مشتعل فئة B: استخدم مسحوق ABC/BC أو رغوة. اعزل المصدر أولاً؛ لا تستخدم ماءً بدفق مباشر ولا تقف داخل التسرب.",
        ],
      },
      action2: {
        en: "The line is stopped but the hydraulic unit is still hot. A dry-powder extinguisher is available. What is correct?",
        ar: "الخط متوقف لكن الوحدة الهيدروليكية ما زالت ساخنة. طفاية بودرة جافة متوفرة. ما الصحيح؟",
        correct: [
          "Call the fire service, keep the area clear and let trained responders tackle the unit with dry powder or foam; watch for re-ignition.",
          "اتصل بالإطفاء، أبقِ المنطقة خالية، واترك المستجيبين المدربين يتعاملون مع الوحدة بالبودرة أو الرغوة؛ وراقب عودة الاشتعال.",
        ],
        acceptable: [
          "Isolate the hydraulic pump and cool the surrounding equipment from a protected position if trained.",
          "اعزل المضخة الهيدروليكية وبرّد المعدات المحيطة من موقع محمي إذا كنت مدرباً.",
        ],
        critical: [
          "Use a water jet on the burning hydraulic oil to cool it quickly.",
          "استخدم نفاثة ماء على الزيت الهيدروليكي المشتعل لتبريده بسرعة.",
        ],
        safeEnd: [
          "The fire is extinguished, the unit is locked out and the cause is found before the line restarts. No one is injured.",
          "أُخمد الحريق، وعُزلت الوحدة، ووُجد السبب قبل إعادة تشغيل الخط. لم يُصب أحد.",
        ],
        riskEnd: [
          "The water jet scatters burning oil across the floor and the fire spreads under the line. You have turned a unit fire into a line fire.",
          "نفاثة الماء تنشر الزيت المشتعل على الأرض ويمتد الحريق تحت الخط. لقد حولت حريق وحدة إلى حريق خط كامل.",
        ],
      },
      finalCheck: {
        en: "Correct sequence for industrial equipment fire?",
        ar: "التسلسل الصحيح لحريق معدات صناعية؟",
        correct: [
          "Emergency stop → withdraw operators → raise the alarm → isolate energy → call the fire service → dry powder or foam only if trained.",
          "الإيقاف الطارئ ← انسحاب المشغلين ← إطلاق الإنذار ← عزل الطاقة ← الاتصال بالإطفاء ← بودرة أو رغوة فقط إذا كنت مدرباً.",
        ],
        wrong: [
          ["Close the valve by hand → then stop the line → then call for help.", "أغلق الصمام يدوياً ← ثم أوقف الخط ← ثم اطلب المساعدة."],
          ["Water jet first → then isolate → then evacuate.", "نفاثة ماء أولاً ← ثم عزل ← ثم إخلاء."],
        ],
      },
      debrief: [
        "Industrial equipment fires are fed by energy and fuel: stop the machine, isolate the energy, then decide. Hydraulic oil behaves like a flammable liquid and water spreads it. Only trained responders use dry powder or foam, and re-ignition must be expected.",
        "حرائق المعدات الصناعية يغذيها الطاقة والوقود: أوقف الآلة، اعزل الطاقة، ثم قرر. الزيت الهيدروليكي يتصرف كسائل قابل للاشتعال والماء ينشره. المستجيبون المدربون فقط يستخدمون البودرة أو الرغوة، ويجب توقع عودة الاشتعال.",
      ],
    },
  },
];

// Rooms are the units the administrator opens and closes. All start closed;
// a room never exposes its scenarios to the public catalogue until opened.
const ROOMS: Array<{ code: string; name: string; nameAr: string; description: string; descriptionAr: string; scenario: string }> = [
  {
    code: "TRANSFORMER_YARD",
    name: "Electrical Transformer Yard",
    nameAr: "ساحة المحولات الكهربائية",
    description: "Oil-filled transformer, live compound and cable trench.",
    descriptionAr: "محول زيتي ومنطقة مكهربة وخندق كابلات.",
    scenario: "ELECTRICAL_TRANSFORMER_FIRE",
  },
  {
    code: "KITCHEN",
    name: "Kitchen Fire Room",
    nameAr: "غرفة المطبخ",
    description: "Cooking oil, gas and appliance fire risks.",
    descriptionAr: "مخاطر زيت الطهي والغاز وأجهزة المطبخ.",
    scenario: "KITCHEN_OIL_FIRE",
  },
  {
    code: "WAREHOUSE",
    name: "Warehouse Fire Room",
    nameAr: "غرفة المستودع",
    description: "Stored combustibles, smoke spread and evacuation routes.",
    descriptionAr: "المواد القابلة للاشتعال وانتشار الدخان ومخارج الإخلاء.",
    scenario: "WAREHOUSE_FIRE",
  },
  {
    code: "GAS_STATION",
    name: "Gas Station Fire Room",
    nameAr: "محطة البنزين",
    description: "Fuel dispenser, leaking hose, vapour ignition and remote emergency isolation.",
    descriptionAr: "مضخات الوقود وتسرب الخرطوم واشتغال الأبخرة والعزل الطارئ عن بُعد.",
    scenario: "GASOLINE_FIRE",
  },
  {
    code: "BUILDING",
    name: "Wooden Archive Room",
    nameAr: "غرفة الأرشيف الخشبية",
    description: "Paper and wood fire, smoke movement, and clear exit routes.",
    descriptionAr: "حريق الورق والخشب وحركة الدخان ومسارات الخروج الآمنة.",
    scenario: "WOODEN_ROOM_FIRE",
  },
  {
    code: "ELECTRICAL_PANEL",
    name: "Electrical Panel Room",
    nameAr: "غرفة لوحات الكهرباء",
    description: "Distribution panel, arc flash and isolation hazards.",
    descriptionAr: "لوحة التوزيع ومخاطر القوس الكهربائي والعزل.",
    scenario: "ELECTRICAL_PANEL_FIRE",
  },
  {
    code: "INDUSTRIAL_AREA",
    name: "Industrial Area",
    nameAr: "المنطقة الصناعية",
    description: "Machinery, industrial equipment and flammable materials.",
    descriptionAr: "الآلات والمعدات الصناعية والمواد القابلة للاشتعال.",
    scenario: "INDUSTRIAL_EQUIPMENT_FIRE",
  },
];


// ── Scenario-specific incident media ──────────────────────────────────────
// Generated phase clips and licensed alarm sources are documented in SOURCES.md.
// Each room has its own generated incident clips for observation, escalation,
// and control. Alarm audio stays separate so the trainee triggers it manually.

interface RealismMedia {
  observe: string;
  escalate: string;
  controlled: string;
  audio: string;
  credit: string;
  license: string;
  sourceUrl: string;
}

const REALISM: Record<string, RealismMedia> = {
  ELECTRICAL_TRANSFORMER_FIRE: {
    observe: '/media/incident-scenes/transformer-observe.mp4',
    escalate: '/media/incident-scenes/transformer-escalate.mp4',
    controlled: '/media/incident-scenes/transformer-controlled.mp4',
    audio: '/media/audio/alarm.mp3',
    credit: 'Wikimedia Commons (CC0) + Mixkit Free (flames/smoke/alarm)',
    license: 'CC0 / Mixkit Free Licence',
    sourceUrl: 'https://commons.wikimedia.org / https://mixkit.co/free-stock-video/',
  },
  WOODEN_ROOM_FIRE: {
    observe: '/media/incident-scenes/wooden-room-observe.mp4',
    escalate: '/media/incident-scenes/wooden-room-escalate.mp4',
    controlled: '/media/incident-scenes/wooden-room-controlled.mp4',
    audio: '/media/audio/alarm.mp3',
    credit: 'Mixkit Free (smoke, flames, alarm)',
    license: 'Mixkit Free Licence',
    sourceUrl: 'https://mixkit.co/free-stock-video/',
  },
  GASOLINE_FIRE: {
    observe: '/media/incident-scenes/gas-station-observe.mp4',
    escalate: '/media/incident-scenes/gas-station-escalate.mp4',
    controlled: '/media/incident-scenes/gas-station-controlled.mp4',
    audio: '/media/audio/alarm.mp3',
    credit: 'Mixkit Free (industrial, flames, smoke, alarm)',
    license: 'Mixkit Free Licence',
    sourceUrl: 'https://mixkit.co/free-stock-video/',
  },
  KITCHEN_OIL_FIRE: {
    observe: '/media/incident-scenes/kitchen-observe.mp4',
    escalate: '/media/incident-scenes/kitchen-escalate.mp4',
    controlled: '/media/incident-scenes/kitchen-controlled.mp4',
    audio: '/media/audio/alarm.mp3',
    credit: 'Mixkit Free (flames, white smoke, alarm)',
    license: 'Mixkit Free Licence',
    sourceUrl: 'https://mixkit.co/free-stock-video/',
  },
  WAREHOUSE_FIRE: {
    observe: '/media/incident-scenes/warehouse-observe.mp4',
    escalate: '/media/incident-scenes/warehouse-escalate.mp4',
    controlled: '/media/incident-scenes/warehouse-controlled.mp4',
    audio: '/media/audio/alarm.mp3',
    credit: 'Mixkit Free (black smoke, flames, alarm)',
    license: 'Mixkit Free Licence',
    sourceUrl: 'https://mixkit.co/free-stock-video/',
  },
  ELECTRICAL_PANEL_FIRE: {
    observe: '/media/incident-scenes/electrical-panel-observe.mp4',
    escalate: '/media/incident-scenes/electrical-panel-escalate.mp4',
    controlled: '/media/incident-scenes/electrical-panel-controlled.mp4',
    audio: '/media/audio/alarm.mp3',
    credit: 'Mixkit Free (flames close-up, white smoke, alarm)',
    license: 'Mixkit Free Licence',
    sourceUrl: 'https://mixkit.co/free-stock-video/',
  },
  INDUSTRIAL_EQUIPMENT_FIRE: {
    observe: '/media/incident-scenes/industrial-observe.mp4',
    escalate: '/media/incident-scenes/industrial-escalate.mp4',
    controlled: '/media/incident-scenes/industrial-controlled.mp4',
    audio: '/media/audio/alarm.mp3',
    credit: 'Mixkit Free (industrial, flames, smoke, alarm)',
    license: 'Mixkit Free Licence',
    sourceUrl: 'https://mixkit.co/free-stock-video/',
  },
};

async function ensureMedia(
  scenarioId: string,
  adminId: string,
  url: string,
  type: 'VIDEO' | 'AUDIO' | 'IMAGE' | 'DIAGRAM',
  alt: string,
  altAr: string,
  spec: RealismMedia,
) {
  const existing = await db.scenarioMedia.findFirst({ where: { scenarioId, url } });
  if (existing) return existing.id;
  const created = await db.scenarioMedia.create({
    data: {
      scenarioId,
      type,
      url,
      alt,
      altAr,
      credit: spec.credit,
      license: spec.license,
      sourceUrl: spec.sourceUrl,
      isPlaceholder: false,
      createdBy: adminId,
    },
  });
  return created.id;
}

// Idempotent: safe to run on every seed, even for scenarios that already have
// attempts. Frozen attempt snapshots are never rewritten — only the live
// scenario definition gets its media, so past results stay untouched.
async function seedRealismMedia(adminId: string) {
  const isSeedManagedUrl = (url: string | null | undefined) =>
    !url || url.startsWith('/media/incident-scenes/') || url.startsWith('/media/rooms/') || url === '/media/audio/alarm.mp3';

  for (const spec of SCENARIOS) {
    const media = REALISM[spec.code];
    if (!media) continue;
    const scenario = await db.fireScenario.findUnique({ where: { code: spec.code } });
    if (!scenario) continue;

    const generated: RealismMedia = {
      ...media,
      credit: 'AI-generated scene with Segmind SSD-1B; rendered camera motion',
      license: 'AI-generated; model weights Segmind SSD-1B are Apache-2.0',
      sourceUrl: 'https://huggingface.co/segmind/SSD-1B',
    };
    const observeId = await ensureMedia(scenario.id, adminId, media.observe, 'VIDEO', 'Equipment ignition scene', 'بداية الحريق من المعدة', generated);
    const escalateId = await ensureMedia(scenario.id, adminId, media.escalate, 'VIDEO', 'Incident escalation scene', 'تفاقم الحادثة داخل الموقع', generated);
    const controlledId = await ensureMedia(scenario.id, adminId, media.controlled, 'VIDEO', 'Controlled incident scene', 'الموقع بعد السيطرة على الحريق', generated);
    const audioId = await ensureMedia(scenario.id, adminId, media.audio, 'AUDIO', 'Fire alarm', 'إنذار الحريق', media);

    await db.fireScenario.update({
      where: { id: scenario.id },
      data: {
        sceneVideoUrl: isSeedManagedUrl(scenario.sceneVideoUrl) ? media.observe : scenario.sceneVideoUrl,
      },
    });

    const stages = await db.scenarioStage.findMany({
      where: { scenarioId: scenario.id },
      include: { media: true, audio: true },
    });
    for (const stage of stages) {
      const stageMediaId = ['SAFE_END', 'DEBRIEF'].includes(stage.key)
        ? controlledId
        : ['RISK_PATH', 'RISK_END'].includes(stage.key)
          ? escalateId
          : observeId;
      await db.scenarioStage.update({
        where: { id: stage.id },
        data: {
          mediaId: isSeedManagedUrl(stage.media?.url) ? stageMediaId : stage.mediaId,
          audioMediaId: isSeedManagedUrl(stage.audio?.url)
            ? ['SAFE_END', 'DEBRIEF'].includes(stage.key) ? null : audioId
            : stage.audioMediaId,
        },
      });

      const answers = await db.scenarioAnswer.findMany({
        where: { question: { stageId: stage.id } },
        include: { outcomeMedia: true },
      });
      for (const answer of answers) {
        const risk = answer.nextStageKey === 'RISK_PATH' || answer.nextStageKey === 'RISK_END';
        const safe = answer.nextStageKey === 'SAFE_PATH' || answer.nextStageKey === 'SAFE_END';
        if (risk && isSeedManagedUrl(answer.outcomeMedia?.url)) {
          await db.scenarioAnswer.update({ where: { id: answer.id }, data: { outcomeMediaId: escalateId } });
        } else if (safe && isSeedManagedUrl(answer.outcomeMedia?.url)) {
          await db.scenarioAnswer.update({
            where: { id: answer.id },
            data: { outcomeMediaId: answer.nextStageKey === 'SAFE_END' ? controlledId : observeId },
          });
        }
      }
    }
    console.log(`  media ${spec.code}: observe + escalate + controlled scenes + alarm attached`);
  }
}

// ── Seed helpers ──────────────────────────────────────────────────────────

const metaData = (spec: ScenarioSpec, roomId: string | null): Prisma.FireScenarioUncheckedCreateInput => ({
  refNumber: "",
  roomId,
  code: spec.code,
  title: spec.title[0],
  titleAr: spec.title[1],
  description: spec.description[0],
  descriptionAr: spec.description[1],
  category: spec.category,
  fireClass: spec.fireClass,
  difficulty: spec.difficulty,
  durationMinutes: spec.minutes,
  passScore: 80,
  maxAttempts: 2,
  retakeCooldownHours: 1,
  criticalFailEnabled: true,
  status: spec.published ? "PUBLISHED" : "DRAFT",
  isActive: spec.published,
  version: 1,
  coverImageUrl: null,
  scene: spec.scene,
});

/** Refresh built-in v1 scenario copy in place; active attempts use frozen snapshots. */
async function syncBuiltInScenarioStages(scenarioId: string, spec: ScenarioSpec) {
  const existingStages = await db.scenarioStage.findMany({
    where: { scenarioId },
    include: { questions: { orderBy: { order: 'asc' }, include: { answers: { orderBy: { order: 'asc' } } } } },
  });
  const byKey = new Map(existingStages.map((stage) => [stage.key, stage]));

  for (const [order, stage] of buildStages(spec.flow).entries()) {
    const current = byKey.get(stage.key);
    if (!current) {
      // Add missing built-in stage (keeps existing attempts/snapshots untouched; new attempts use updated scenario).
      const created = await db.scenarioStage.create({
        data: {
          scenarioId,
          key: stage.key,
          order,
          title: stage.en,
          titleAr: stage.ar,
          narrative: stage.narrative,
          narrativeAr: stage.narrativeAr,
          isDecision: Boolean(stage.decision),
          atmosphere: stage.atmosphere ?? 'NONE',
          nextStageKey: stage.next ?? null,
        },
      });
      if (stage.question) {
        await db.scenarioQuestion.create({
          data: {
            stageId: created.id,
            type: stage.question.type as never,
            text: stage.question.en,
            textAr: stage.question.ar,
            points: stage.question.points,
            order: 0,
            answers: {
              create: stage.question.answers.map((answer, answerOrder) => ({
                text: answer.en,
                textAr: answer.ar,
                order: answerOrder,
                isCorrect: Boolean(answer.correct),
                scoreDelta: answer.score,
                isCritical: Boolean(answer.critical),
                nextStageKey: answer.next,
                consequence: answer.consequence ?? null,
                consequenceAr: answer.consequenceAr ?? null,
                isUnsafe: Boolean(answer.unsafe),
              })),
            },
          },
        });
      }
      continue;
    }
    await db.scenarioStage.update({
      where: { id: current.id },
      data: {
        order,
        title: stage.en,
        titleAr: stage.ar,
        narrative: stage.narrative,
        narrativeAr: stage.narrativeAr,
        isDecision: Boolean(stage.decision),
        atmosphere: stage.atmosphere ?? 'NONE',
        nextStageKey: stage.next ?? null,
      },
    });

    if (!stage.question) continue;
    const question = current.questions[0];
    if (!question) {
      await db.scenarioQuestion.create({
        data: {
          stageId: current.id,
          type: stage.question.type as never,
          text: stage.question.en,
          textAr: stage.question.ar,
          points: stage.question.points,
          order: 0,
          answers: {
            create: stage.question.answers.map((answer, answerOrder) => ({
              text: answer.en,
              textAr: answer.ar,
              order: answerOrder,
              isCorrect: Boolean(answer.correct),
              scoreDelta: answer.score,
              isCritical: Boolean(answer.critical),
              nextStageKey: answer.next,
              consequence: answer.consequence ?? null,
              consequenceAr: answer.consequenceAr ?? null,
              isUnsafe: Boolean(answer.unsafe),
            })),
          },
        },
      });
      continue;
    }
    await db.scenarioQuestion.update({
      where: { id: question.id },
      data: {
        type: stage.question.type as never,
        text: stage.question.en,
        textAr: stage.question.ar,
        points: stage.question.points,
        order: 0,
      },
    });
    for (const [answerOrder, answer] of stage.question.answers.entries()) {
      const currentAnswer = question.answers[answerOrder];
      if (!currentAnswer) {
        await db.scenarioAnswer.create({
          data: {
            questionId: question.id,
            text: answer.en,
            textAr: answer.ar,
            order: answerOrder,
            isCorrect: Boolean(answer.correct),
            scoreDelta: answer.score,
            isCritical: Boolean(answer.critical),
            nextStageKey: answer.next,
            consequence: answer.consequence ?? null,
            consequenceAr: answer.consequenceAr ?? null,
            isUnsafe: Boolean(answer.unsafe),
          },
        });
        continue;
      }
      await db.scenarioAnswer.update({
        where: { id: currentAnswer.id },
        data: {
          text: answer.en,
          textAr: answer.ar,
          order: answerOrder,
          isCorrect: Boolean(answer.correct),
          scoreDelta: answer.score,
          isCritical: Boolean(answer.critical),
          nextStageKey: answer.next,
          consequence: answer.consequence ?? null,
          consequenceAr: answer.consequenceAr ?? null,
          isUnsafe: Boolean(answer.unsafe),
        },
      });
    }
  }
}

async function seedScenario(
  spec: ScenarioSpec,
  refNumber: string,
  adminId: string,
  reviewerId: string,
  roomId: string | null,
) {
  const existing = await db.fireScenario.findUnique({
    where: { code: spec.code },
    include: { _count: { select: { attempts: true } } },
  });

  if (existing && existing._count.attempts > 0) {
    await db.fireScenario.update({
      where: { id: existing.id },
      data: {
        ...metaData(spec, roomId),
        // never overwrite media an admin uploaded later
        coverImageUrl: existing.coverImageUrl,
        refNumber: existing.refNumber,
        status: existing.status,
        isActive: existing.isActive,
        version: existing.version,
      },
    });
    if (existing.version === 1 && spec.published) {
      await syncBuiltInScenarioStages(existing.id, spec);
    }
    console.log(`  ~ ${spec.code} kept (has attempts)`);
    return existing.id;
  }
  if (existing) {
    await db.simulationAssignment.deleteMany({ where: { scenarioId: existing.id } });
    await db.scenarioStage.deleteMany({ where: { scenarioId: existing.id } });
    await db.scenarioMedia.deleteMany({ where: { scenarioId: existing.id } });
    await db.fireScenario.delete({ where: { id: existing.id } });
  }

  const now = new Date();
  const created = await db.fireScenario.create({
    data: {
      ...metaData(spec, roomId),
      refNumber,
      createdBy: adminId,
      updatedBy: adminId,
      ...(spec.published
        ? { reviewedBy: reviewerId, reviewedAt: now, publishedBy: adminId, publishedAt: now }
        : {}),
    },
  });

  const stages = buildStages(spec.flow);
  for (const [index, stage] of stages.entries()) {
    const createdStage = await db.scenarioStage.create({
      data: {
        scenarioId: created.id,
        order: index,
        key: stage.key,
        title: stage.en,
        titleAr: stage.ar,
        narrative: stage.narrative,
        narrativeAr: stage.narrativeAr,
        mediaId: null,
        isDecision: Boolean(stage.decision),
        atmosphere: stage.atmosphere ?? "NONE",
        nextStageKey: stage.next ?? null,
      },
    });

    if (stage.question) {
      const question = await db.scenarioQuestion.create({
        data: {
          stageId: createdStage.id,
          type: stage.question.type as never,
          text: stage.question.en,
          textAr: stage.question.ar,
          points: stage.question.points,
          order: 0,
          explanation: null,
          explanationAr: null,
        },
      });
      for (const [answerIndex, answer] of stage.question.answers.entries()) {
        await db.scenarioAnswer.create({
          data: {
            questionId: question.id,
            text: answer.en,
            textAr: answer.ar,
            order: answerIndex,
            isCorrect: Boolean(answer.correct),
            scoreDelta: answer.score,
            isCritical: Boolean(answer.critical),
            nextStageKey: answer.next,
            consequence: answer.consequence ?? null,
            consequenceAr: answer.consequenceAr ?? null,
            isUnsafe: Boolean(answer.unsafe),
          },
        });
      }
    }
  }

  console.log(`  + ${spec.code} ${refNumber} ${spec.published ? "PUBLISHED" : "DRAFT"} (${stages.length} stages)`);
  return created.id;
}

async function reconcile(entityType: string, base: number) {
  const row = await db.refNumberCounter.findUnique({ where: { entityType_year: { entityType, year: 0 } } });
  if (!row) await db.refNumberCounter.create({ data: { entityType, year: 0, sequence: base } });
  else if (row.sequence < base) await db.refNumberCounter.update({ where: { id: row.id }, data: { sequence: base } });
}

// ── Main ──────────────────────────────────────────────────────────────────

/**
 * Deployment-safe repair mode. Re-syncs built-in scenario stages and their
 * questions (including the extinguisher question) without touching staff
 * accounts, passwords, rooms, media, attempts or frozen snapshots.
 */
async function ensureBuiltInStagesOnly() {
  console.log("Ensuring built-in scenario stages (extinguisher question included) …");
  let synced = 0;
  let absent = 0;
  for (const spec of SCENARIOS) {
    if (!spec.published) continue;
    const scenario = await db.fireScenario.findUnique({
      where: { code: spec.code },
      select: { id: true },
    });
    if (!scenario) {
      absent += 1;
      continue;
    }
    await syncBuiltInScenarioStages(scenario.id, spec);
    synced += 1;
  }
  console.log(`Synced ${synced} published scenarios; ${absent} not found in this database.`);
  console.log("Existing attempts and their frozen snapshots were left untouched.");
}

async function main() {
  if (process.env.SEED_MODE === "ensure-stages") {
    await ensureBuiltInStagesOnly();
    return;
  }

  console.log("Seeding GCC LAB Fire Simulator …");

  const demoPassword = process.env.DEMO_ACCOUNT_PASSWORD ?? (process.env.NODE_ENV === "production" ? "" : "GCCLab@2026");
  if (demoPassword.length < 16) {
    throw new Error("Set DEMO_ACCOUNT_PASSWORD to at least 16 characters before seeding demo accounts in production");
  }
  const defaultPasswordHash = await hashPassword(demoPassword);
  const defaultAdminEmail = "admin@gcclab.com";
  const configuredAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  let adminEmail = configuredAdminEmail || defaultAdminEmail;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
    throw new Error("ADMIN_EMAIL must be a valid email address");
  }

  let existingAdmin = await db.user.findUnique({ where: { email: adminEmail } });
  if (!existingAdmin && !configuredAdminEmail) {
    // Keep an admin email changed from the UI when the seed is run again.
    existingAdmin = await db.user.findFirst({
      where: { role: "ADMIN", fullName: "ياسر الزهراني" },
      orderBy: { createdAt: "asc" },
    });
    if (existingAdmin) adminEmail = existingAdmin.email;
  } else if (!existingAdmin && configuredAdminEmail && adminEmail !== defaultAdminEmail) {
    // Migrate the original seeded administrator to the configured email in place.
    const legacyAdmin = await db.user.findUnique({ where: { email: defaultAdminEmail } });
    if (legacyAdmin?.role === "ADMIN" && legacyAdmin.fullName === "ياسر الزهراني") {
      existingAdmin = await db.user.update({ where: { id: legacyAdmin.id }, data: { email: adminEmail } });
    }
  }
  if (existingAdmin && existingAdmin.role !== "ADMIN") {
    throw new Error("ADMIN_EMAIL is already assigned to a non-administrator account");
  }

  const adminPasswordOverride = process.env.ADMIN_ACCOUNT_PASSWORD;
  if (adminPasswordOverride && adminPasswordOverride.length < 8) {
    throw new Error("ADMIN_ACCOUNT_PASSWORD must be at least 8 characters");
  }
  const adminPasswordHash = adminPasswordOverride
    ? await hashPassword(adminPasswordOverride)
    : existingAdmin?.passwordHash ?? defaultPasswordHash;

  const users: Array<{
    email: string;
    fullName: string;
    role: "ADMIN" | "TRAINER" | "REVIEWER";
    passwordHash: string;
  }> = [
    { email: adminEmail, fullName: "ياسر الزهراني", role: "ADMIN", passwordHash: adminPasswordHash },
    { email: "trainer@gcclab.com", fullName: "Mahmoud Darwish", role: "TRAINER", passwordHash: defaultPasswordHash },
    { email: "reviewer@gcclab.com", fullName: "Sara Al-Mutairi", role: "REVIEWER", passwordHash: defaultPasswordHash },
  ];

  const userRows = new Map<string, string>();
  for (const user of users) {
    const row = await db.user.upsert({
      where: { email: user.email },
      create: { ...user, locale: "ar" },
      update: { fullName: user.fullName, role: user.role, passwordHash: user.passwordHash, isActive: true },
    });
    userRows.set(user.email, row.id);
    console.log(`  user ${user.email} (${user.role})`);
  }

  const company = await db.company.upsert({
    where: { refNumber: "CMP-000001" },
    create: {
      refNumber: "CMP-000001",
      name: "GCC Electrical Testing Laboratory",
      nameAr: "مختبر الخليج للاختبارات الكهربائية",
      email: "training@gcclab.com",
      phone: "+966 13 000 0000",
    },
    update: { name: "GCC Electrical Testing Laboratory", nameAr: "مختبر الخليج للاختبارات الكهربائية" },
  });

  const adminId = userRows.get(adminEmail)!;
  const reviewerId = userRows.get("reviewer@gcclab.com")!;

  const roomIds = new Map<string, string>();
  for (const [index, room] of ROOMS.entries()) {
    const row = await db.simulationRoom.upsert({
      where: { code: room.code },
      create: {
        refNumber: `RM-${String(index + 1).padStart(6, "0")}`,
        code: room.code,
        name: room.name,
        nameAr: room.nameAr,
        description: room.description,
        descriptionAr: room.descriptionAr,
        isOpen: false,
        createdBy: adminId,
      },
      update: {
        name: room.name,
        nameAr: room.nameAr,
        description: room.description,
        descriptionAr: room.descriptionAr,
      },
    });
    roomIds.set(room.scenario, row.id);
    console.log(`  room ${room.code} (closed)`);
  }

  const scenarioIds: Record<string, string> = {};
  for (const [index, spec] of SCENARIOS.entries()) {
    const ref = `SIM-${String(index + 1).padStart(6, "0")}`;
    scenarioIds[spec.code] = await seedScenario(spec, ref, adminId, reviewerId, roomIds.get(spec.code) ?? null);
  }

  await seedRealismMedia(adminId);

  await reconcile("ROOM", ROOMS.length);
  await reconcile("SCENARIO", SCENARIOS.length);
  await reconcile("SIMULATION_ATTEMPT", 0);
  await reconcile("ASSIGNMENT", 0);

  console.log("Seed complete.");
  console.log(`Staff accounts: ${adminEmail} / trainer@gcclab.com / reviewer@gcclab.com — administrator password is preserved unless ADMIN_ACCOUNT_PASSWORD is set`);
  console.log("Trainees never sign in: they register at /simulate and choose an open room.");
  console.log("Legacy per-trainee links remain available to administrators only.");
}

main()
  .then(async () => {
    await db.$disconnect();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error(error);
    await db.$disconnect();
    process.exit(1);
  });
