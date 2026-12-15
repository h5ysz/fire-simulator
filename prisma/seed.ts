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
  ACTION_1: ["Your first action", "إجراؤك الأول"],
  SAFE_PATH: ["You kept control", "أبقيت الموقف تحت السيطرة"],
  RISK_PATH: ["The situation escalates", "الموقف يتفاقم"],
  ACTION_2: ["Choosing the response", "اختيار الاستجابة"],
  SAFE_END: ["The area is secured", "تم تأمين الموقع"],
  RISK_END: ["The fire grows", "الحريق يتوسع"],
  FINAL_CHECK: ["Check the sequence", "راجع التسلسل"],
  DEBRIEF: ["Debrief", "المراجعة"],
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

  return [
    stage("INTRO", flow.intro[0], flow.intro[1], { atmosphere: "SMOKE_AND_FLAME", next: "DISCOVERY" }),
    stage("DISCOVERY", "Look at the scene before you move. A wrong priority here costs points — and time.", "انظر إلى المشهد قبل أن تتحرك. ترتيب خاطئ للأولويات هنا يكلفك نقاطاً — ووقتاً.", {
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
    stage("ACTION_1", "People are watching you. The next few seconds matter.", "الجميع ينظر إليك. الثواني القادمة مهمة.", {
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
    stage("SAFE_PATH", flow.action1.safeNote[0], flow.action1.safeNote[1], { atmosphere: "SMOKE", next: "ACTION_2" }),
    stage("RISK_PATH", flow.action1.riskNote[0], flow.action1.riskNote[1], { atmosphere: "SMOKE_AND_FLAME", next: "ACTION_2" }),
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
      action2: {
        en: "A CO2 extinguisher is mounted 10 metres away. The fire service is on the way. What is the correct response?",
        ar: "طفاية CO2 مثبتة على بعد 10 أمتار، والإطفاء في الطريق. ما الاستجابة الصحيحة؟",
        correct: [
          "Keep everyone out, have an authorised electrician isolate the supply, and only tackle a small contained fire with CO2 if you are trained and have a clear escape route.",
          "أبقِ الجميع خارج الساحة، واطلب من كهربائي معتمد فصل التيار، ولا تحاول إخماد حريق صغير محصور بطفاية CO2 إلا إذا كنت مدرباً ولديك طريق هروب واضح.",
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
          "The supply is isolated, the compound is cordoned and the fire service takes over. Your record shows the right priorities: people, alarm, isolation, then a controlled extinguisher attempt only if conditions allow.",
          "تم فصل التيار، وأُغلقت الساحة، وتسلمت فرقة الإطفاء الموقع. سجلك يظهر الأولويات الصحيحة: الأشخاص، الإنذار، فصل التيار، ثم محاولة إخماد محدودة إذا سمحت الظروف.",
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
          "Raise the alarm → evacuate and cordon the area → isolate the supply by an authorised person → call the fire service → consider CO2 only for a small fire if trained.",
          "أطلق الإنذار ← أخلِ المنطقة وأغلقها ← افصل التيار بواسطة شخص معتمد ← اتصل بالإطفاء ← فكّر في CO2 فقط لحريق صغير إذا كنت مدرباً.",
        ],
        wrong: [
          ["Isolate the supply → fight the fire → raise the alarm → evacuate.", "افصل التيار ← أخمد الحريق ← أطلق الإنذار ← أخلِ المبنى."],
          ["Fight the fire → call the fire service → evacuate the area.", "أخمد الحريق ← اتصل بالإطفاء ← أخلِ المنطقة."],
        ],
      },
      debrief: [
        "Electrical transformer fires combine three hazards: live voltage, burning insulating oil and toxic smoke. Water is never an option. The safe pattern is always people first, alarm second, isolation by an authorised person third, and extinguishing only when the fire is small, contained and you are trained with an escape route behind you. Ordinary staff should never fight this fire.",
        "تجمع حرائق المحولات الكهربائية ثلاثة مخاطر: جهد كهربائي حي، زيت عازل مشتعل، ودخان سام. الماء ليس خياراً أبداً. النمط الآمن دائماً: الأشخاص أولاً، ثم الإنذار، ثم فصل التيار بواسطة شخص معتمد، ولا إخماد إلا إذا كان الحريق صغيراً ومحصوراً وكنت مدرباً مع وجود طريق هروب خلفك. الموظف العادي لا يحاول إخماد هذا الحريق إطلاقاً.",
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
    title: ["Petrol spill and fire at the fuel store", "انسكاب واشتعال بنزين في مخزن الوقود"],
    description: [
      "A jerrycan leaks beside a running generator. Vapour ignites and the pool fire spreads across the floor.",
      "عبوة وقود تتسرب بجانب مولد يعمل. يشتعل البخار ويمتد حريق البركة على الأرض.",
    ],
    category: "GASOLINE_FIRE",
    fireClass: "B",
    difficulty: "HARD",
    minutes: 15,
    scene: "GASOLINE",
    published: true,
    flow: {
      intro: [
        "The fuel store smells strongly of petrol. A plastic jerrycan has tipped over beside a running generator and a thin pool is spreading towards a floor drain. The generator is still running. When you reach for the door handle, the vapour flashes and a low blue flame runs across the spill.",
        "مخزن الوقود تفوح منه رائحة بنزين قوية. عبوة بلاستيكية انقلبت بجانب مولد يعمل وبركة رقيقة تنتشر نحو مصرف أرضي. المولد ما زال يعمل. عندما تمد يدك إلى مقبض الباب يشتعل البخار ويمتد لهب أزرق منخفض على الانسكاب.",
      ],
      hazard: {
        en: "Which hazard makes this fire different from a paper fire?",
        ar: "أي خطر يجعل هذا الحريق مختلفاً عن حريق الورق؟",
        correct: [
          "Petrol vapour is heavier than air and can flash back or explode far from the visible flame.",
          "بخار البنزين أثقل من الهواء ويمكن أن يعود باللهب أو ينفجر بعيداً عن اللهب المرئي.",
        ],
        wrong: [
          ["The generator is noisy, so communication will be difficult.", "المولد صاخب، لذا سيكون التواصل صعباً."],
          ["The floor drain may be blocked by debris.", "قد يكون المصرف الأرضي مسدوداً بالمخلفات."],
        ],
      },
      action1: {
        en: "What is your first action?",
        ar: "ما إجراؤك الأول؟",
        correct: [
          "Evacuate upwind, raise the alarm and call the fire service; keep ignition sources and people away.",
          "أخلِ باتجاه الريح، أطلق الإنذار واتصل بالإطفاء؛ أبعد مصادر الاشتعال والأشخاص.",
        ],
        acceptable: [
          "Shout to clear the store, then operate the emergency stop on the generator from outside the vapour area.",
          "اصرخ لإخلاء المخزن، ثم اضغط زر الإيقاف الطارئ للمولد من خارج منطقة البخار.",
        ],
        unsafe: [
          "Throw water on the spill to dilute the petrol and wash it into the drain.",
          "ألقِ الماء على الانسكاب لتخفيف البنزين ودفعه إلى المصرف.",
        ],
        safeNote: [
          "You move upwind, the alarm is raised and the store is cleared. The vapour cloud is given time to disperse and nobody creates a spark.",
          "تحركت عكس اتجاه الريح، وأُطلق الإنذار، وأُخلي المخزن. أُتيح الوقت لسحابة البخار لتتشتت ولم يُحدث أحد شرراً.",
        ],
        riskNote: [
          "Water spreads the burning petrol instead of cooling it. The flaming layer reaches the drain, vapour explodes through the pipework and the fire enters the next room.",
          "الماء ينشر البنزين المشتعل بدلاً من تبريده. تصل الطبقة المشتعلة إلى المصرف، وينفجر البخار عبر الأنابيب، ويدخل الحريق الغرفة المجاورة.",
        ],
      },
      action2: {
        en: "The fire is a pool about two metres across. A foam extinguisher is available. What do you do?",
        ar: "الحريق بركة بعرض مترين تقريباً، وتتوفر طفاية رغوة. ماذا تفعل؟",
        correct: [
          "Leave it to the fire service. Only a trained responder with a foam extinguisher and a clear escape route may attempt a very small, freshly started fire.",
          "اتركه لفرقة الإطفاء. فقط المستجيب المدرب مع طفاية رغوة وطريق هروب واضح قد يحاول إخماد حريق صغير جداً في بدايته.",
        ],
        acceptable: [
          "Cool the nearby cylinders with water spray from a protected position, without entering the vapour area.",
          "برّد الأسطوانات المجاورة برشّ ماء من موقع محمي، دون دخول منطقة البخار.",
        ],
        critical: [
          "Kick the jerrycan away from the fire and carry it outside.",
          "اركل العبوة بعيداً عن الحريق واحملها إلى الخارج.",
        ],
        safeEnd: [
          "The area is cordoned, ignition sources are controlled and the fire service extinguishes the pool with foam. No one is hurt.",
          "أُغلقت المنطقة، وسيطرنا على مصادر الاشتعال، وأطفأت الفرقة البركة بالرغوة. لم يُصب أحد.",
        ],
        riskEnd: [
          "The jerrycan is hot, pressurised and still full. Moving it spills more fuel, the vapour ignites and burning petrol splashes onto you. Never move a container near a fire.",
          "العبوة ساخنة ومضغوطة وما زالت ممتلئة. تحريكها يسكب مزيداً من الوقود، فيشتعل البخار ويتطاير البنزين المشتعل عليك. لا تحرّك عبوة قرب حريق أبداً.",
        ],
      },
      finalCheck: {
        en: "Which sequence is correct for a petrol fire?",
        ar: "أي تسلسل صحيح لحريق بنزين؟",
        correct: [
          "Evacuate upwind → raise the alarm → remove ignition sources → call the fire service → use foam only if trained and the fire is small.",
          "أخلِ عكس اتجاه الريح ← أطلق الإنذار ← أزل مصادر الاشتعال ← اتصل بالإطفاء ← استخدم الرغوة فقط إذا كنت مدرباً والحريق صغير.",
        ],
        wrong: [
          ["Water the spill → then evacuate → then call for help.", "ألقِ الماء على الانسكاب ← ثم أخلِ ← ثم اطلب المساعدة."],
          ["Move the container → then raise the alarm → then evacuate.", "حرّك العبوة ← ثم أطلق الإنذار ← ثم أخلِ."],
        ],
      },
      debrief: [
        "Petrol fires are vapour fires. The visible flame is only part of the hazard: vapour travels, finds an ignition source and flashes back. Water spreads flammable liquids. Foam is the correct medium for trained responders, and only on a small fire with an escape route. Everyone else evacuates upwind and calls for help.",
        "حرائق البنزين هي حرائق بخار. اللهب المرئي جزء فقط من الخطر: البخار ينتقل ويجد مصدر اشتعال ويعود باللهب. الماء ينشر السوائل القابلة للاشتعال. الرغوة هي الوسيط الصحيح للمستجيبين المدربين، وفقط على حريق صغير مع طريق هروب. أما الآخرون فيخلون عكس اتجاه الريح ويطلبون المساعدة.",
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
      action2: {
        en: "A wet-chemical extinguisher and a fire blanket are beside the door. What is correct?",
        ar: "طفاية كيميائية رطبة وبطانية حريق بجانب الباب. ما الصحيح؟",
        correct: [
          "If trained, turn off the heat and apply the wet-chemical extinguisher or fire blanket from the side; never use water.",
          "إذا كنت مدرباً، أطفئ الحرارة واستخدم الطفاية الكيميائية أو بطانية الحريق من الجانب؛ لا تستخدم الماء أبداً.",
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
          "The heat is off, the blanket smothers the oil and the kitchen is ventilated. The fryer is tagged out until it is serviced.",
          "أُطفئت الحرارة، وخنقت البطانية الزيت، وجُهّز المطبخ للتهوية. عُزلت القلاية حتى صيانتها.",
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
          "Stop the water → raise the alarm → clear the kitchen → turn off the heat if safe → smother with a blanket or wet-chemical extinguisher if trained.",
          "أوقف الماء ← أطلق الإنذار ← أخلِ المطبخ ← أطفئ الحرارة إذا كان آمناً ← أخنق بالبطانية أو الطفاية الكيميائية إذا كنت مدرباً.",
        ],
        wrong: [
          ["Throw water → then cover the pan → then call the fire service.", "ألقِ الماء ← ثم غطِّ المقلاة ← ثم اتصل بالإطفاء."],
          ["Carry the pan outside → then raise the alarm → then return to the kitchen.", "احمل المقلاة للخارج ← ثم أطلق الإنذار ← ثم عد إلى المطبخ."],
        ],
      },
      debrief: [
        "Cooking-oil fires are Class K. Water is the single most dangerous response. The correct medium is a wet-chemical extinguisher or a fire blanket, applied from the side with the heat off. If you are not trained, clear the room and call the fire service.",
        "حرائق زيت الطهي من الفئة K. الماء هو أخطر استجابة على الإطلاق. الوسيط الصحيح هو طفاية كيميائية رطبة أو بطانية حريق، تُستخدم من الجانب مع إطفاء الحرارة. إذا لم تكن مدرباً، أخلِ الغرفة واتصل بالإطفاء.",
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
    nameAr: "غرفة المحولات الكهربائية",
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
    description: "Fuel leak, ignition and escalation risks.",
    descriptionAr: "تسرب الوقود والاشتعال ومخاطر الانتشار.",
    scenario: "GASOLINE_FIRE",
  },
  {
    code: "BUILDING",
    name: "Building Fire Room",
    nameAr: "غرفة المبنى",
    description: "Office and corridor smoke, room fire and exits.",
    descriptionAr: "دخان الممرات وحريق الغرفة ومخارج الطوارئ.",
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


// ── Realism media (licensed stock, composed with ffmpeg) ───────────────────
// Every clip is built from CC0 / free-licence sources; see public/media/SOURCES.md
// The alarm loop is the same for all rooms. Fire and "safe" clips give each
// stage a changing, believable scene that reacts to the trainee's decision.

interface RealismMedia {
  fire: string;
  safe: string;
  audio: string;
  credit: string;
  license: string;
  sourceUrl: string;
}

const REALISM: Record<string, RealismMedia> = {
  ELECTRICAL_TRANSFORMER_FIRE: {
    fire: '/media/rooms/transformer/transformer-fire.mp4',
    safe: '/media/rooms/transformer/transformer-safe.mp4',
    audio: '/media/audio/alarm.mp3',
    credit: 'Wikimedia Commons (CC0) + Mixkit Free (flames/smoke/alarm)',
    license: 'CC0 / Mixkit Free Licence',
    sourceUrl: 'https://commons.wikimedia.org / https://mixkit.co/free-stock-video/',
  },
  WOODEN_ROOM_FIRE: {
    fire: '/media/rooms/building/building-fire.mp4',
    safe: '/media/rooms/building/building-safe.mp4',
    audio: '/media/audio/alarm.mp3',
    credit: 'Mixkit Free (smoke, flames, alarm)',
    license: 'Mixkit Free Licence',
    sourceUrl: 'https://mixkit.co/free-stock-video/',
  },
  GASOLINE_FIRE: {
    fire: '/media/rooms/gas-station/gas-station-fire.mp4',
    safe: '/media/rooms/building/building-safe.mp4',
    audio: '/media/audio/alarm.mp3',
    credit: 'Mixkit Free (industrial, flames, smoke, alarm)',
    license: 'Mixkit Free Licence',
    sourceUrl: 'https://mixkit.co/free-stock-video/',
  },
  KITCHEN_OIL_FIRE: {
    fire: '/media/rooms/kitchen/kitchen-fire.mp4',
    safe: '/media/rooms/building/building-safe.mp4',
    audio: '/media/audio/alarm.mp3',
    credit: 'Mixkit Free (flames, white smoke, alarm)',
    license: 'Mixkit Free Licence',
    sourceUrl: 'https://mixkit.co/free-stock-video/',
  },
  WAREHOUSE_FIRE: {
    fire: '/media/rooms/warehouse/warehouse-fire.mp4',
    safe: '/media/rooms/building/building-safe.mp4',
    audio: '/media/audio/alarm.mp3',
    credit: 'Mixkit Free (black smoke, flames, alarm)',
    license: 'Mixkit Free Licence',
    sourceUrl: 'https://mixkit.co/free-stock-video/',
  },
  ELECTRICAL_PANEL_FIRE: {
    fire: '/media/rooms/electrical-panel/electrical-panel-fire.mp4',
    safe: '/media/rooms/building/building-safe.mp4',
    audio: '/media/audio/alarm.mp3',
    credit: 'Mixkit Free (flames close-up, white smoke, alarm)',
    license: 'Mixkit Free Licence',
    sourceUrl: 'https://mixkit.co/free-stock-video/',
  },
  INDUSTRIAL_EQUIPMENT_FIRE: {
    fire: '/media/rooms/industrial/industrial-fire.mp4',
    safe: '/media/rooms/building/building-safe.mp4',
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
  for (const spec of SCENARIOS) {
    const media = REALISM[spec.code];
    if (!media) continue;
    const scenario = await db.fireScenario.findUnique({ where: { code: spec.code } });
    if (!scenario) continue;

    const fireId = await ensureMedia(scenario.id, adminId, media.fire, 'VIDEO', 'Real fire footage', 'لقطة حريق واقعية', media);
    const safeId = await ensureMedia(scenario.id, adminId, media.safe, 'VIDEO', 'Secured scene', 'مشهد بعد التأمين', media);
    const audioId = await ensureMedia(scenario.id, adminId, media.audio, 'AUDIO', 'Fire alarm', 'إنذار الحريق', media);

    await db.fireScenario.update({
      where: { id: scenario.id },
      data: { sceneVideoUrl: media.fire },
    });

    const stages = await db.scenarioStage.findMany({ where: { scenarioId: scenario.id } });
    for (const stage of stages) {
      const safeStage = ['SAFE_PATH', 'SAFE_END', 'DEBRIEF'].includes(stage.key);
      await db.scenarioStage.update({
        where: { id: stage.id },
        data: {
          mediaId: safeStage ? safeId : fireId,
          audioMediaId: safeStage ? null : audioId,
        },
      });

      const answers = await db.scenarioAnswer.findMany({
        where: { question: { stageId: stage.id } },
      });
      for (const answer of answers) {
        const risk = answer.nextStageKey === 'RISK_PATH' || answer.nextStageKey === 'RISK_END';
        const safe = answer.nextStageKey === 'SAFE_PATH' || answer.nextStageKey === 'SAFE_END';
        if (risk) {
          await db.scenarioAnswer.update({ where: { id: answer.id }, data: { outcomeMediaId: fireId } });
        } else if (safe) {
          await db.scenarioAnswer.update({ where: { id: answer.id }, data: { outcomeMediaId: safeId } });
        }
      }
    }
    console.log(`  media ${spec.code}: fire + safe + alarm attached`);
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
      },
    });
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

async function main() {
  console.log("Seeding GCC LAB Fire Simulator …");

  const passwordHash = await hashPassword("GCCLab@2026");

  const users: Array<{ email: string; fullName: string; role: "ADMIN" | "TRAINER" | "REVIEWER" }> = [
    { email: "admin@gcclab.com", fullName: "ياسر الزهراني", role: "ADMIN" },
    { email: "trainer@gcclab.com", fullName: "Mahmoud Darwish", role: "TRAINER" },
    { email: "reviewer@gcclab.com", fullName: "Sara Al-Mutairi", role: "REVIEWER" },
  ];

  const userRows = new Map<string, string>();
  for (const user of users) {
    const row = await db.user.upsert({
      where: { email: user.email },
      create: { ...user, passwordHash, locale: "ar" },
      update: { fullName: user.fullName, role: user.role, passwordHash, isActive: true },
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

  const adminId = userRows.get("admin@gcclab.com")!;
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
  console.log("Staff accounts: admin@ / trainer@ / reviewer@gcclab.com — password GCCLab@2026");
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
