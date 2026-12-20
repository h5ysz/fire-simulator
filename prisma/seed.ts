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
      "An 11 kV oil-filled transformer arcs and its oil pool burns in the yard. Stay behind the safety barrier while it is live, raise the alarm, notify the control room (mandatory in all cases) and isolate via the control room or the technician locally in an emergency — only then may a small fire be tackled with CO2 (best) or ABC.",
      "محول زيتي 11 ك.ف يُحدث قوسًا وبركة زيته مشتعلة في الساحة. ابقَ خلف حاجز الأمان وهو حي، أطلق الإنذار، أبلغ غرفة التحكم (إلزامي في جميع الحالات) واعزل من التحكم أو من الفني محليًا في الطوارئ — بعدها فقط يمكن مكافحة حريق صغير بـCO2 (الأفضل) أو ABC.",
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
          "Stay behind the safety barrier, raise the alarm, move the two colleagues away, notify the control room and isolate the transformer via the control room before approaching.",
          "ابقَ خلف حاجز الأمان، أطلق الإنذار، أبعد الزميلين، أبلغ غرفة التحكم واعزل المحول من غرفة التحكم قبل الاقتراب.",
        ],
        acceptable: [
          "In an emergency the technician isolates locally at the switch — correct too, with no deduction — but notifying the control room is still mandatory.",
          "في الطوارئ يعزل الفني محليًا من المفتاح — صحيح أيضًا دون خصم — لكن إبلاغ غرفة التحكم يبقى إلزاميًا.",
        ],
        unsafe: [
          "Grab the water hose and spray the transformer to cool it down.",
          "التقط خرطوم الماء ورشّ المحول لتبريده.",
        ],
        safeNote: [
          "You stay behind the safety barrier while the transformer is live. The alarm is raised, the colleagues withdraw, the control room is notified and isolation is confirmed — only then is a small fire approached, from a safe distance upwind.",
          "بقيت خلف حاجز الأمان والمحول حي. أُطلق الإنذار وانسحب الزميلان وأُبلغت غرفة التحكم وتأكد العزل — بعدها فقط يُقترب من حريق صغير، من مسافة آمنة عكس الدخان.",
        ],
        riskNote: [
          "Water reaches the live transformer. It flashes to steam, the jet conducts current back along the hose and an arc jumps from the cover. You are now part of the emergency instead of managing it.",
          "وصل الماء إلى المحول المكهرب. تبخر فوراً، ووصل التيار عبر الخرطوم، وقفز قوس كهربائي من الغطاء. أصبحت جزءاً من الحادث بدلاً من إدارته.",
        ],
      },
      extinguisher: {
        en: "Isolation is confirmed and a small oil-pool fire remains. Which extinguisher is correct?",
        ar: "تأكد العزل وبقي حريق صغير في بركة الزيت. ما الطفاية الصحيحة؟",
        correct: [
          "CO2 is best; ABC dry powder is acceptable — non-conductive agents, from a safe distance upwind with the gate behind you, only after confirmed isolation.",
          "CO2 هي الأفضل؛ وبودرة ABC مقبولة — عوامل غير موصلة، من مسافة آمنة عكس الدخان والبوابة خلفك، وبعد تأكيد العزل فقط.",
        ],
        wrong: [
          ["Water extinguisher to cool the transformer.", "طفاية ماء لتبريد المحول."],
          ["Cross the safety barrier and spray CO2 while the transformer is still live.", "تجاوز حاجز الأمان ورش CO2 والمحول ما زال حيًا."],
          ["Water on the oil pool after isolation, to cool it.", "الماء على بركة الزيت بعد العزل لتبريدها."],
        ],
        note: [
          "Never approach or spray while live — water on a live transformer is critical, and water after isolation still spreads burning oil (-20). CO2 best, ABC acceptable, after isolation only.",
          "لا تقترب ولا ترش وهو حي أبدًا — الماء على محول حي خطأ حرج، والماء بعد العزل ينشر الزيت المشتعل (-20). CO2 الأفضل وABC مقبولة، بعد العزل فقط.",
        ],
      },
      action2: {
        en: "The transformer is isolated and notified, but arcing/banging continue and the oil pool is spreading. What is correct?",
        ar: "المحول معزول ومُبلَّغ عنه، لكن القوس والفرقعة مستمران وبركة الزيت تنتشر. ما الصحيح؟",
        correct: [
          "Withdraw through the gate, keep everyone behind the barrier and leave the spreading fire to the fire service — a correct withdrawal passes.",
          "انسحب من البوابة، وأبقِ الجميع خلف الحاجز واترك الحريق المنتشر لفرقة الإطفاء — الانسحاب الصحيح نجاح.",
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
          "Isolation and control-room notification are confirmed, the yard stays cordoned behind the barrier, and the fire service takes over the spreading pool fire. Withdrawing correctly is a pass, not a failure.",
          "تأكد العزل وإبلاغ غرفة التحكم، وبقيت الساحة معزولة خلف الحاجز، وتسلمت فرقة الإطفاء حريق البركة المنتشر. الانسحاب الصحيح نجاح لا رسوب.",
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
          "Alarm + stay behind the barrier while live → notify the control room (mandatory) → isolate via control room OR technician locally in an emergency → CO2 (best) / ABC on a small fire from a safe distance, or correct withdrawal if it spreads.",
          "الإنذار + البقاء خلف الحاجز وهو حي ← إبلاغ غرفة التحكم (إلزامي) ← العزل من التحكم أو من الفني محليًا في الطوارئ ← CO2 (الأفضل) / ABC لحريق صغير من مسافة آمنة، أو انسحاب صحيح إن انتشر.",
        ],
        wrong: [
          ["Technician isolates locally → no need to notify control → fight the fire.", "يعزل الفني محليًا ← لا حاجة لإبلاغ التحكم ← مكافحة الحريق."],
          ["Fight the fire → call the fire service → evacuate the area.", "أخمد الحريق ← اتصل بالإطفاء ← أخلِ المنطقة."],
        ],
      },
      debrief: [
        "Stay behind the safety barrier while the transformer is live. Alarm, evacuate, notify the control room — mandatory in all cases (-10 if missed) — and isolate via the control room or the technician locally in an emergency; both are correct. Only after confirmed isolation: CO2 best, ABC acceptable, on a small fire from a safe distance. Water while live is critical; water after isolation spreads burning oil (-20). If arcing continues or the pool spreads, withdraw — that passes.",
        "ابقَ خلف حاجز الأمان والمحول حي. الإنذار والإخلاء وإبلاغ غرفة التحكم — إلزامي في جميع الحالات (-10 إن فات) — والعزل من التحكم أو من الفني محليًا في الطوارئ؛ وكلاهما صحيح. بعد تأكيد العزل فقط: CO2 الأفضل وABC مقبولة لحريق صغير من مسافة آمنة. الماء وهو حي خطأ حرج؛ والماء بعد العزل ينشر الزيت المشتعل (-20). إن استمر القوس أو انتشرت البركة فانسحب — وهذا نجاح.",
      ],
    },
  },
  {
    code: "WOODEN_ROOM_FIRE",
    title: ["Public archive hall evacuation — the corridor fills with smoke", "إخلاء قاعة الأرشيف العامة — الممر يمتلئ دخانًا"],
    description: [
      "A waste-bin fire spreads to a wooden shelf in a public archive hall. You are the evacuation leader: alarm, direct the public, assist the wheelchair visitor, reunite the hidden child with his mother, stop the clerk going back for documents, reroute everyone if smoke cuts the main exit, contain the door and call the fire service — the extinguisher comes last.",
      "حريق سلة مهملات يمتد لرف خشبي في قاعة أرشيف عامة. أنت قائد الإخلاء: الإنذار، توجيه الجمهور، مساعدة الزائرة على الكرسي المتحرك، لمّ الطفل المختبئ مع أمه، منع الموظف من الرجوع للوثائق، تحويل الجميع إذا قطع الدخان المخرج الرئيسي، حصر الباب والاتصال بالإطفاء — والطفاية آخر شي.",
    ],
    category: "WOODEN_ROOM_FIRE",
    fireClass: "A",
    difficulty: "MEDIUM",
    minutes: 15,
    scene: "WOODEN_ROOM",
    published: true,
    flow: {
      intro: [
        "A waste-bin fire has spread to a wooden shelf in the public archive hall, and grey smoke is spreading across the ceiling and descending. About eight visitors who do not know the building are inside: a woman in a wheelchair by the reading tables, a child hiding under a table separated from his mother, the archive clerk, a visitor filming in the corridor and another heading for the lift. The main exit is still usable — for now.",
        "امتد حريق سلة مهملات إلى رف خشبي في قاعة الأرشيف العامة، والدخان الرمادي ينتشر في السقف ويهبط. نحو ثمانية زوار لا يعرفون المبنى بالداخل: زائرة على كرسي متحرك قرب طاولات القراءة، وطفل مختبئ تحت طاولة انفصل عن أمه، وموظف الأرشيف، وزائر يصور في الممر وآخر يتجه للمصعد. المخرج الرئيسي ما زال صالحًا — حتى الآن.",
      ],
      hazard: {
        en: "What is the main hazard right now?",
        ar: "ما الخطر الرئيسي الآن؟",
        correct: [
          "Descending smoke over a public hall: people who do not know the building can be trapped, and the smoke may cut off the main exit.",
          "دخان هابط فوق قاعة عامة: أشخاص لا يعرفون المبنى قد يُحاصرون، والدخان قد يقطع المخرج الرئيسي.",
        ],
        wrong: [
          ["The files may be damaged by water.", "قد تتلف الملفات بفعل الماء."],
          ["The shelf is wooden, so the fire will stay small.", "الرف خشبي، لذا سيبقى الحريق صغيرًا."],
        ],
      },
      action1: {
        en: "The fire is still small but the hall is full of visitors. What is your first action?",
        ar: "الحريق ما زال صغيرًا لكن القاعة مليئة بالزوار. ما إجراؤك الأول؟",
        correct: [
          "Raise the alarm and shout clear directions: evacuate the public to the usable exit, assist the wheelchair visitor to the step-free exit, reunite the child with his mother and stop the clerk going back for documents.",
          "أطلق الإنذار واصرخ بتوجيه واضح: أخلِ الجمهور للمخرج الصالح، وساعد الزائرة على الكرسي المتحرك لمخرج بلا درج، ولمّ الطفل مع أمه، وامنع الموظف من الرجوع للوثائق.",
        ],
        acceptable: [
          "Raise the alarm, direct everyone out and send someone to call the fire service while you help the wheelchair visitor and the child.",
          "أطلق الإنذار، ووجّه الجميع للخارج، وأرسل شخصًا للاتصال بالإطفاء بينما تساعد الزائرة على الكرسي المتحرك والطفل.",
        ],
        unsafe: [
          "Grab the extinguisher and fight the shelf fire first while the visitors wait inside.",
          "خذ الطفاية وكافح حريق الرف أولًا بينما الزوار ينتظرون بالداخل.",
        ],
        safeNote: [
          "The alarm sounds and the public move with a leader: the wheelchair visitor heads for the step-free side exit, the child is found under the table and reunited with his mother, and the clerk is stopped before the documents. If smoke cuts the main exit, you reroute everyone to the side exit.",
          "عمل الإنذار وتحرك الجمهور بقيادة واضحة: الزائرة على الكرسي المتحرك نحو المخرج الجانبي بلا درج، والطفل وُجد تحت الطاولة ولمّ مع أمه، والموظف أُوقف قبل الوثائق. وإذا قطع الدخان المخرج الرئيسي حوّلت الجميع للمخرج الجانبي.",
        ],
        riskNote: [
          "While you fight the shelf, the smoke layer drops over the hall. Visitors panic toward the lift and the smoke-cut main exit, the mother runs back alone, and the clerk reaches the documents. People first — the extinguisher is last.",
          "بينما تكافح الرف، تهبط طبقة الدخان فوق القاعة. يندفع الزوار نحو المصعد والمخرج الرئيسي المقطوع بالدخان، وترجع الأم وحدها، ويصل الموظف للوثائق. الأشخاص أولًا — الطفاية آخر شي.",
        ],
      },
      extinguisher: {
        en: "Everyone is out, the door can be contained, and only a small paper/wood fire (Class A) remains. If you fight it last, with the exit behind you and light smoke, which extinguisher is correct?",
        ar: "الجميع برا، والباب يمكن حصره، ولم يبقَ إلا حريق ورق وخشب صغير (فئة A). إن كافحته أخيرًا والمخرج خلفك والدخان خفيف، فما الطفاية الصحيحة؟",
        correct: [
          "Water (Class A) or approved ABC dry powder — water cools deep-seated paper/wood and prevents re-ignition.",
          "ماء (فئة A) أو بودرة جافة ABC معتمدة — الماء يبرد الورق والخشب المتعمق ويمنع إعادة الاشتعال.",
        ],
        wrong: [
          ["CO2, because it works best on deep paper/wood fires.", "CO2 لأنها الأفضل لحرائق الورق/الخشب المتعمقة."],
          ["Class K wet chemical extinguisher.", "طفاية كيميائية رطبة فئة K."],
          ["Any extinguisher, before evacuating the public.", "أي طفاية، قبل إخلاء الجمهور."],
        ],
        note: [
          "Paper/wood is Class A: water or ABC is correct; CO2 cannot cool deep embers and wet chemical is for cooking oils. Fighting is optional and last — a full pass is possible without extinguishing at all.",
          "الورق والخشب فئة A: الماء أو ABC صحيح؛ CO2 لا يبرد الجمر العميق والكيميائية الرطبة لزيوت الطهي. المكافحة اختيارية وأخيرة — النجاح الكامل ممكن دون إطفاء أصلًا.",
        ],
      },
      action2: {
        en: "Everyone is out. Which action is correct now?",
        ar: "الجميع برا. أي إجراء صحيح الآن؟",
        correct: [
          "Close the archive door from outside to contain the fire and smoke, call the fire service with the location and who is out, and keep everyone out — even if the fire is still burning.",
          "أغلق باب الأرشيف من الخارج لحصر الحريق والدخان، واتصل بالإطفاء وأبلغ بالمكان ومن خرج، وامنع عودة أي شخص — حتى لو الحريق ما زال مشتعلًا.",
        ],
        acceptable: [
          "If the fire is still small, the smoke light and the exit behind you, a short water/ABC attempt after evacuation and the call is acceptable.",
          "إن بقي الحريق صغيرًا والدخان خفيفًا والمخرج خلفك، فمحاولة قصيرة بالماء/ABC بعد الإخلاء والبلاغ مقبولة.",
        ],
        critical: [
          "Break the windows to let the smoke out, or send people back in by lift for their belongings and documents.",
          "اكسر النوافذ لتصريف الدخان، أو أعد الناس للداخل بالمصعد لأغراضهم ووثائقهم.",
        ],
        safeEnd: [
          "All the public are out — wheelchair visitor and child included — the door is contained and the fire service is on its way. That is a full pass even with the archive still burning.",
          "كل الجمهور برا — بمن فيهم الزائرة على الكرسي المتحرك والطفل — والباب محصور والإطفاء في الطريق. هذا نجاح كامل حتى لو الأرشيف ما زال مشتعلًا.",
        ],
        riskEnd: [
          "Broken windows feed the fire with air, and the lift can stop and trap people in smoke. Sending anyone back for documents or belongings turns an evacuation into a rescue.",
          "النوافذ المكسورة تغذي الحريق بالهواء، والمصعد قد يتوقف ويحبس الناس في الدخان. إعادة أي شخص للوثائق أو الأغراض تحوّل الإخلاء إلى عملية إنقاذ.",
        ],
      },
      finalCheck: {
        en: "Put the public archive hall evacuation in the right order.",
        ar: "رتّب إخلاء قاعة الأرشيف العامة بالترتيب الصحيح.",
        correct: [
          "Alarm + shout directions → evacuate to the usable exit (reroute to the side step-free exit if smoke cuts the main one; wheelchair assisted, child reunited, clerk stopped) → close the door from outside → call the fire service → water/ABC only last on a small fire.",
          "الإنذار + صراخ التوجيه ← إخلاء للمخرج الصالح (التحويل للمخرج الجانبي بلا درج إذا قطع الدخان الرئيسي؛ مساعدة الكرسي المتحرك، لمّ الطفل، منع الموظف) ← إغلاق الباب من الخارج ← الاتصال بالإطفاء ← ماء/ABC أخيرًا فقط لحريق صغير.",
        ],
        wrong: [
          ["Extinguisher first → then alarm → evacuate whoever is left.", "الطفاية أولًا ← ثم الإنذار ← إخلاء من تبقى."],
          ["Save the documents → break windows → use the lift.", "إنقاذ الوثائق ← كسر النوافذ ← استخدام المصعد."],
        ],
      },
      debrief: [
        "In a public archive hall you are an evacuation leader, not a firefighter: alarm and clear direction, everyone out through a usable exit — wheelchair visitor assisted, hidden child reunited with his mother, clerk stopped from the documents, nobody sent to a smoke-cut exit or the lift — then the door closed from outside, the fire service called, and water/ABC only last on a small fire. Lift use, broken windows, closing yourself in, returning for files and staying in dense smoke are critical. Everyone out with the door contained is a full pass even if the fire still burns.",
        "في قاعة أرشيف عامة أنت قائد إخلاء لا مطفئ: الإنذار والتوجيه الواضح، وخروج الجميع من مخرج صالح — مساعدة الزائرة على الكرسي المتحرك، ولمّ الطفل المختبئ مع أمه، ومنع الموظف من الوثائق، وعدم إرسال أحد لمخرج قطعه الدخان أو للمصعد — ثم إغلاق الباب من الخارج، والاتصال بالإطفاء، والماء/ABC أخيرًا فقط لحريق صغير. المصعد وكسر النوافذ وإغلاق الباب على النفس والرجوع للملفات والبقاء في الدخان الكثيف أخطاء حرجة. خروج الجميع مع حصر الباب نجاح كامل حتى لو الحريق ما زال مشتعلًا.",
      ],
    },
  },
  {
    code: "GASOLINE_FIRE",
    title: ["Petrol pump fire at a filling station", "حريق عند مضخة وقود في محطة تعبئة"],
    description: [
      "A leaking hose at pump 3 spills petrol beside a vehicle; two customers are at the next pump. Evacuate upwind first, then alarm and the remote emergency fuel stop — foam/ABC only on a small fire from a safe distance, and a two-metre pool is left to the fire brigade.",
      "خرطوم متسرب عند المضخة 3 يسكب البنزين بجانب مركبة؛ وعميلان عند المضخة المجاورة. أخلِ عكس الريح أولًا، ثم الإنذار وإيقاف الوقود الطارئ عن بُعد — الرغوة/ABC لحريق صغير فقط من مسافة آمنة، وبركة بعرض مترين تُترك للإطفاء.",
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
          "Evacuate the two customers upwind first (nobody starts or moves a vehicle), then raise the alarm, press the remote emergency fuel stop at the safe exit and call the fire service.",
          "أخلِ العميلين عكس اتجاه الريح أولًا (لا أحد يشغّل أو يحرّك مركبة)، ثم أطلق الإنذار واضغط إيقاف الوقود الطارئ عن بُعد عند المخرج الآمن واتصل بالإطفاء.",
        ],
        acceptable: [
          "Shout the customers upwind and block entry, then alarm and remote fuel stop from the safe exit.",
          "اصرخ بالعملاء عكس اتجاه الريح وامنع الدخول، ثم الإنذار وإيقاف الوقود عن بُعد من المخرج الآمن.",
        ],
        unsafe: [
          "Throw water on the spill to dilute the petrol and wash it into the drain.",
          "ألقِ الماء على الانسكاب لتخفيف البنزين ودفعه إلى المصرف.",
        ],
        safeNote: [
          "The customers are out upwind, the alarm sounds and the remote stop shuts the fuel. Nobody approaches the pump, starts a vehicle or creates an ignition source.",
          "العملاء برا عكس اتجاه الريح، وعمل الإنذار، وأوقف الإيقاف عن بُعد الوقود. لم يقترب أحد من المضخة أو يشغّل مركبة أو يُحدث مصدر اشتعال.",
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
          "Foam (AFFF) or ABC dry powder, only for a small incipient fire, from upwind at a safe distance with the exit behind you — after evacuation, alarm and remote fuel stop.",
          "رغوة AFFF أو بودرة ABC، لحريق صغير في بدايته فقط، من عكس الريح ومسافة آمنة والمخرج خلفك — بعد الإخلاء والإنذار وإيقاف الوقود عن بُعد.",
        ],
        wrong: [
          ["Water jet extinguisher.", "طفاية ماء بدفق مباشر."],
          ["Class K wet chemical extinguisher.", "طفاية كيميائية رطبة فئة K."],
          ["No extinguisher type matters; use anything available at close range.", "النوع لا يهم؛ استخدم أي شيء متاح من مسافة قريبة."],
        ],
        note: [
          "Class B fuel fires: foam/ABC on a small fire only, upwind, safe distance, exit behind. Water on fuel and starting the vehicle are critical. A spreading two-metre pool is not fightable — withdraw for the brigade.",
          "حرائق وقود فئة B: رغوة/ABC لحريق صغير فقط، عكس الريح ومسافة آمنة والمخرج خلفك. الماء على الوقود وتشغيل المركبة خطآن حرجان. بركة منتشرة بعرض مترين لا تُكافح — انسحب للإطفاء.",
        ],
      },
      action2: {
        en: "The petrol pool is now two metres wide below the dispenser. What is your role?",
        ar: "أصبحت بركة البنزين بعرض مترين أسفل المضخة. ما دورك؟",
        correct: [
          "Withdraw upwind via the safe exit, keep everyone out, confirm remote fuel isolation and leave this two-metre pool to the fire brigade — that correct withdrawal passes.",
          "انسحب عكس الريح من المخرج الآمن، وأبعد الجميع وتأكد من عزل الوقود عن بُعد واترك بركة المترين لفرقة الإطفاء — هذا الانسحاب الصحيح نجاح.",
        ],
        acceptable: [
          "Warn arriving vehicles away, extend the cordon and wait for fire crews without entering the forecourt.",
          "امنع المركبات القادمة من الاقتراب، ووسّع نطاق العزل، وانتظر فرق الإطفاء دون دخول الساحة.",
        ],
        critical: [
          "Start the customer vehicle and drive it through the flames to clear the pump.",
          "شغّل مركبة العميل وقدها عبر اللهب لإبعادها عن المضخة.",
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
          "Evacuate customers upwind → raise the alarm → remote emergency fuel stop → call the fire service → foam/ABC only on a small fire from a safe distance, exit behind; two-metre pool: withdraw for the brigade.",
          "إخلاء العملاء عكس الريح ← إطلاق الإنذار ← إيقاف الوقود الطارئ عن بُعد ← الاتصال بالإطفاء ← رغوة/ABC لحريق صغير فقط من مسافة آمنة والمخرج خلفك؛ بركة مترين: الانسحاب للإطفاء.",
        ],
        wrong: [
          ["Drive through the spill to move the vehicle → then isolate the pumps.", "اعبر الانسكاب بالمركبة لإبعادها ← ثم اعزل المضخات."],
          ["Use a water jet at the dispenser → then send customers to the exit.", "استخدم نفاثة ماء على المضخة ← ثم وجّه العملاء إلى المخرج."],
        ],
      },
      debrief: [
        "People first: evacuate customers upwind, alarm, remote emergency fuel stop, call the fire service. Foam/ABC only on a small incipient fire, upwind at a safe distance with the exit behind you. Water on fuel and starting a vehicle are critical. A two-metre pool is left to the fire brigade — correct withdrawal passes.",
        "الأشخاص أولًا: إخلاء العملاء عكس الريح، الإنذار، إيقاف الوقود الطارئ عن بُعد، الاتصال بالإطفاء. الرغوة/ABC لحريق صغير في بدايته فقط، عكس الريح ومسافة آمنة والمخرج خلفك. الماء على الوقود وتشغيل مركبة خطآن حرجان. بركة بعرض مترين تُترك لفرقة الإطفاء — والانسحاب الصحيح نجاح.",
      ],
    },
  },
  {
    code: "KITCHEN_OIL_FIRE",
    title: ["Cooking oil fire in the staff kitchen", "حريق زيت طهي في مطبخ الموظفين"],
    description: [
      "A pan of cooking oil is on fire above the burner in the staff kitchen. Raise the alarm, isolate the gas valve from the side if safe, and use the wall-mounted wet-chemical extinguisher — never water, never move the pan.",
      "مقلاة زيت طهي مشتعلة فوق الموقد في مطبخ الموظفين. أطلق الإنذار، واعزل محبس الغاز من الجانب إن كان آمنًا، واستخدم الطفاية الكيميائية الرطبة المعلقة على الحائط — لا ماء أبدًا ولا تحريك للمقلاة.",
    ],
    category: "KITCHEN_OIL_FIRE",
    fireClass: "K",
    difficulty: "MEDIUM",
    minutes: 12,
    scene: "KITCHEN",
    published: true,
    flow: {
      intro: [
        "In the staff kitchen a pan of cooking oil is burning above the burner — the fire is in the pan only. The gas valve is beside the stove, the alarm point is by the door, and a wet-chemical extinguisher hangs on its wall bracket near the exit.",
        "في مطبخ الموظفين مقلاة زيت طهي مشتعلة فوق الموقد — الحريق داخل المقلاة فقط. محبس الغاز بجانب الموقد، ونقطة الإنذار قرب الباب، وطفاية كيميائية رطبة معلقة على حاملها الجداري قرب المخرج.",
      ],
      hazard: {
        en: "What is the critical hazard in a cooking-oil pan fire?",
        ar: "ما الخطر الحرج في حريق مقلاة زيت الطهي؟",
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
        en: "The oil pan is burning above the burner. What do you do first?",
        ar: "مقلاة الزيت مشتعلة فوق الموقد. ماذا تفعل أولاً؟",
        correct: [
          "Raise the alarm, clear everyone from the kitchen, and isolate the gas valve from the side if safely reachable — never reaching over the flames.",
          "أطلق الإنذار، وأخرج الجميع من المطبخ، واعزل محبس الغاز من الجانب إن كان الوصول آمنًا — دون مدّ اليد فوق اللهب أبدًا.",
        ],
        acceptable: [
          "Shout a warning, clear the kitchen and turn off the gas valve from the side if it is safe to reach.",
          "اصرخ بالتحذير، وأخلِ المطبخ وأغلق محبس الغاز من الجانب إذا كان الوصول آمنًا.",
        ],
        unsafe: [
          "Throw water from the tap onto the burning oil while you fetch the extinguisher.",
          "ألقِ ماء الصنبور على الزيت المشتعل بينما تجلب الطفاية.",
        ],
        safeNote: [
          "The alarm sounds, the kitchen is cleared and the gas is isolated from the side. The fire is still only in the pan above the burner, so the wet-chemical extinguisher can be used with the exit behind you.",
          "عمل الإنذار، وأُخلي المطبخ، وعُزل الغاز من الجانب. الحريق ما زال داخل المقلاة فوق الموقد فقط، لذا يمكن استخدام الطفاية الكيميائية الرطبة والمخرج خلفك.",
        ],
        riskNote: [
          "The water hits the hot oil. Steam explodes through the oil, a fireball reaches the ceiling and burning oil sprays across the kitchen.",
          "يصل الماء إلى الزيت الساخن. ينفجر البخار عبر الزيت، وتصل كرة اللهب إلى السقف، ويتطاير الزيت المشتعل في المطبخ.",
        ],
      },
      extinguisher: {
        en: "Which extinguisher is correct for the burning cooking-oil pan (Class F/K)?",
        ar: "ما الطفاية الصحيحة لمقلاة زيت الطهي المشتعلة (فئة F/K)؟",
        correct: [
          "Wet chemical (Class F/K) from its wall bracket — lift it off, pull the pin, aim the hose at the pan, squeeze and sweep (PASS), exit behind you.",
          "الكيميائية الرطبة (فئة F/K) من حاملها الجداري — ارفعها، اسحب المسمار، وجّه الخرطوم للمقلاة، اضغط وحرّك (PASS)، والمخرج خلفك.",
        ],
        wrong: [
          ["Water extinguisher to cool the burning oil.", "طفاية ماء لتبريد الزيت المشتعل."],
          ["CO2 only, aimed into the oil from close range.", "CO2 فقط، مع توجيهها داخل الزيت من مسافة قريبة."],
          ["Foam jet aimed into the pan.", "رغوة تُوجَّه بقوة داخل المقلاة."],
        ],
        note: [
          "Class K wet chemical cools and saponifies hot cooking oil. Water on hot oil causes violent fire spread.",
          "طفاية K الكيميائية الرطبة تبرد الزيت وتحوّله إلى طبقة صابونية. الماء على زيت حار يسبب انتشاراً عنيفاً للحريق.",
        ],
      },
      action2: {
        en: "The alarm is raised, the gas valve is isolated and the fire is still only in the pan. The wet-chemical extinguisher hangs by the exit. What is correct?",
        ar: "أُطلق الإنذار وعُزل محبس الغاز والحريق ما زال داخل المقلاة فقط. الطفاية الكيميائية الرطبة معلقة قرب المخرج. ما الصحيح؟",
        correct: [
          "Lift the wet-chemical extinguisher off its bracket and use PASS on the pan with the exit behind you; if it empties and the fire still burns, withdraw, close the door if safe and evacuate.",
          "ارفع الطفاية الكيميائية الرطبة عن حاملها واستخدم PASS على المقلاة والمخرج خلفك؛ إن فرغت وبقي الحريق فانسحب وأغلق الباب إن كان آمنًا وأخلِ المكان.",
        ],
        acceptable: [
          "Leave the kitchen, close the door and wait for the fire service.",
          "اخرج من المطبخ، أغلق الباب وانتظر فرقة الإطفاء.",
        ],
        critical: [
          "Carry the burning pan to the sink or outside.",
          "احمل المقلاة المشتعلة إلى المغسلة أو إلى الخارج.",
        ],
        safeEnd: [
          "The wet chemical blankets the pan, the gas stays isolated and the fire service checks the kitchen before anything is used again.",
          "غطّت الكيميائية الرطبة المقلاة، وبقي الغاز معزولًا، وتفحص فرقة الإطفاء المطبخ قبل استخدام أي شيء مجددًا.",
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
          "Raise the alarm and clear the kitchen → isolate the gas valve from the side if safe → wet chemical (PASS) on the pan, exit behind you → withdraw and close the door if it does not go out.",
          "أطلق الإنذار وأخلِ المطبخ ← اعزل محبس الغاز من الجانب إن كان آمنًا ← كيميائية رطبة (PASS) على المقلاة والمخرج خلفك ← انسحب وأغلق الباب إن لم ينطفئ.",
        ],
        wrong: [
          ["Throw water on the oil → then raise the alarm.", "ألقِ الماء على الزيت ← ثم أطلق الإنذار."],
          ["Carry the pan outside → then raise the alarm → then return to the kitchen.", "احمل المقلاة للخارج ← ثم أطلق الإنذار ← ثم عد إلى المطبخ."],
        ],
      },
      debrief: [
        "Cooking-oil fires are Class F/K and water on them is critical. Alarm and clear the kitchen, isolate the gas valve from the side if safe, then wet chemical by PASS on the pan with the exit behind you — never move the pan. If the extinguisher empties and the fire still burns, withdraw, close the door if safe and evacuate.",
        "حرائق زيت الطهي فئة F/K والماء عليها خطأ حرج. الإنذار وإخلاء المطبخ، وعزل محبس الغاز من الجانب إن كان آمنًا، ثم الكيميائية الرطبة بـPASS على المقلاة والمخرج خلفك — ولا تحرّك المقلاة أبدًا. إن فرغت الطفاية وبقي الحريق فانسحب وأغلق الباب إن كان آمنًا وأخلِ المكان.",
      ],
    },
  },
  {
    code: "WAREHOUSE_FIRE",
    title: ["Cardboard fire in a storage warehouse", "حريق كرتون في مستودع تخزين"],
    description: [
      "A stack of cardboard is burning beside racking loaded with packaging, with labeled flammable paint/solvent cans and drums in the adjacent bay. Alarm, confirm the exit, water/ABC only on a small fire — if flames reach the flammables, withdraw and close the fire door.",
      "كومة كرتون تحترق بجانب أرفف محملة بمواد التغليف، وعبوات وبراميل دهانات ومذيبات قابلة للاشتعال موسومة في الخليج المجاور. الإنذار وتأكيد المخرج، والماء/ABC لحريق صغير فقط — إن وصل اللهب للمواد القابلة للاشتعال فانسحب وأغلق باب الحريق.",
    ],
    category: "WAREHOUSE_FIRE",
    fireClass: "A",
    difficulty: "MEDIUM",
    minutes: 15,
    scene: "WAREHOUSE",
    published: true,
    flow: {
      intro: [
        "The warehouse is 40 metres wide and the racking runs the full length. A stack of flattened cardboard has caught fire beside an aisle, and flames are reaching the lower shelf of packaging. The smoke is banking across the roof. In the adjacent bay are labeled flammable paint/solvent cans and drums. Your forklift is parked with the keys in it, and the main exit is 30 metres behind you.",
        "المستودع بعرض 40 متراً والأرفف تمتد بطوله. كومة من الكرتون المسطح اشتعلت بجانب ممر، واللهب يلامس الرف السفلي لمواد التغليف. الدخان يتجمع تحت السقف. وفي الخليج المجاور عبوات وبراميل دهانات ومذيبات قابلة للاشتعال موسومة. رافعتك الشوكية متوقفة والمفتاح فيها، والمخرج الرئيسي على بعد 30 متراً خلفك.",
      ],
      hazard: {
        en: "What makes this fire escalate quickly?",
        ar: "ما الذي يجعل هذا الحريق يتزايد بسرعة؟",
        correct: [
          "The fuel load is continuous along the racking, smoke will obscure the exit, and flames growing toward the labeled flammable paint/solvents next door can turn this into a liquid fire.",
          "الحمل الوقودي متصل على طول الأرفف، والدخان سيحجب المخرج، واللهب المتجه نحو الدهانات والمذيبات القابلة للاشتعال المجاورة قد يحوّل الحريق لحريق سوائل.",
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
          "Class A (paper/wood): water or ABC is correct. CO2 and wet chemical are wrong here (-10 each) — CO2 does not cool deep embers and wet chemical is for cooking oils. Trained staff only, exit behind you.",
          "الفئة A (ورق/خشب): الماء أو ABC صحيح. CO2 والكيميائية الرطبة خاطئتان هنا (-10 لكل) — CO2 لا يبرد الجمر العميق والكيميائية الرطبة لزيوت الطهي. مدربون فقط والمخرج خلفك.",
        ],
      },
      action2: {
        en: "Flames are now reaching the labeled flammable paint/solvent cans and drums in the adjacent bay. What is correct?",
        ar: "اللهب يصل الآن لعبوات وبراميل الدهانات والمذيبات القابلة للاشتعال الموسومة في الخليج المجاور. ما الصحيح؟",
        correct: [
          "Withdraw at once and close the fire door behind you, leaving it to the fire team — once flames reach flammable liquids, do not fight it and never move the containers.",
          "انسحب فورًا وأغلق باب الحريق خلفك واتركها لفرقة الحريق — إذا وصل اللهب للسوائل القابلة للاشتعال لا تكافح ولا تحرّك العبوات أبدًا.",
        ],
        acceptable: [
          "Before flames reach them, a small cardboard fire may be tackled with water/ABC by trained staff with the exit clear — handling the flammable containers themselves still deducts -15.",
          "قبل وصول اللهب إليها، يمكن للمدربين مكافحة حريق كرتون صغير بالماء/ABC والمخرج واضح — ولمس عبوات المواد القابلة للاشتعال نفسه خصم -15.",
        ],
        critical: [
          "Raise the roller shutter door to let the smoke out.",
          "ارفع باب المستودع لتصريف الدخان.",
        ],
        safeEnd: [
          "You withdrew through the fire door and closed it, containing the fire for the fire team. That justified withdrawal passes even with the warehouse still burning.",
          "انسحبت من باب الحريق وأغلقته، فاحتوى الحريق لفرقة الحريق. هذا الانسحاب المبرر نجاح حتى لو المستودع ما زال مشتعلًا.",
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
          "Raise the alarm → evacuate along the wall → confirm exits → call the fire team → water/ABC only on a small fire → if flames reach the flammables, withdraw and close the fire door.",
          "أطلق الإنذار ← أخلِ بمحاذاة الحائط ← تأكد من المخارج ← اتصل بفرقة الحريق ← ماء/ABC لحريق صغير فقط ← إن وصل اللهب للمواد القابلة للاشتعال فانسحب وأغلق باب الحريق.",
        ],
        wrong: [
          ["Open the shutter → move pallets with the forklift → then call the fire team.", "افتح الباب ← حرّك المنصات بالرافعة ← ثم اتصل بفرقة الحريق."],
          ["Fight the fire from the racking → then raise the alarm → then evacuate.", "حارب الحريق من الأرفف ← ثم أطلق الإنذار ← ثم أخلِ."],
        ],
      },
      debrief: [
        "People first, alarm second, fire team third. Water/ABC only on a small cardboard fire (CO2/wet chemical -10). Driving the forklift into smoke, raising the roller shutter, moving burning cardboard and staying in dense smoke are critical. The labeled flammables next door are an exposure, not the source: moving them before flames reach deducts -15; moving them or staying after flames reach is critical, and spraying then deducts -15 before withdrawal. Withdraw and close the fire door.",
        "الأشخاص أولًا، الإنذار ثانيًا، فرقة الحريق ثالثًا. الماء/ABC لحريق كرتون صغير فقط (CO2/الكيميائية الرطبة -10). قيادة الرافعة داخل الدخان ورفع باب الرولر وتحريك الكرتون المشتعل والبقاء في الدخان الكثيف أخطاء حرجة. المواد القابلة للاشتعال الموسومة المجاورة تعرّض لا مصدر: تحريكها قبل وصول اللهب -15؛ وتحريكها أو البقاء بعد وصوله خطأ حرج، والرش عندها -15 ثم الانسحاب. انسحب وأغلق باب الحريق.",
      ],
    },
  },
  {
    code: "ELECTRICAL_PANEL_FIRE",
    title: ["Distribution board fire in the workshop", "حريق لوحة توزيع في الورشة"],
    description: [
      "A distribution panel is arcing and smoking in the electrical panel room. Raise the alarm, isolate at the main breaker if safe, then CO2 (preferred) or ABC on a small fire — never water on a live panel, never open it.",
      "لوحة توزيع تُحدث قوسًا ودخانًا في غرفة لوحات الكهرباء. أطلق الإنذار، واعزل من القاطع الرئيسي إن كان آمنًا، ثم CO2 (المفضلة) أو ABC لحريق صغير — لا ماء على لوحة حية أبدًا ولا فتح لها.",
    ],
    category: "ELECTRICAL_PANEL_FIRE",
    fireClass: "ELECTRICAL",
    difficulty: "MEDIUM",
    minutes: 12,
    scene: "ELECTRICAL_PANEL",
    published: true,
    flow: {
      intro: [
        "Sparks, arcing and white smoke come from a distribution panel in the electrical panel room. The panel is still live. The alarm point and main breaker are by the exit door, with CO2, ABC and water extinguishers at the choice point — only one choice is safe.",
        "شرارات وقوس كهربائي ودخان أبيض من لوحة توزيع في غرفة لوحات الكهرباء. اللوحة ما زالت حية. نقطة الإنذار والقاطع الرئيسي قرب باب المخرج، وطفايات CO2 وABC وماء عند نقطة الاختيار — خيار واحد فقط آمن.",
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
          "Keep out of the arc-flash zone, raise the alarm and isolate power at the main breaker if safely reachable.",
          "ابقَ خارج منطقة القوس الكهربائي، أطلق الإنذار واعزل التيار من القاطع الرئيسي إن كان الوصول آمنًا.",
        ],
        acceptable: [
          "Evacuate the room, raise the alarm and call the site electrician/fire service if the breaker cannot be reached safely.",
          "أخلِ الغرفة وأطلق الإنذار واتصل بكهربائي الموقع/الإطفاء إن تعذر الوصول الآمن للقاطع.",
        ],
        unsafe: [
          "Spray the panel with the nearest water extinguisher.",
          "رشّ اللوحة بأقرب طفاية ماء.",
        ],
        safeNote: [
          "The alarm is raised and power is isolated at the main breaker from beside the exit. Only then is a small fire tackled, from the side at a safe distance.",
          "أُطلق الإنذار وعُزل التيار من القاطع الرئيسي بجانب المخرج. بعدها فقط يُكافح حريق صغير، من الجانب ومسافة آمنة.",
        ],
        riskNote: [
          "Water hits the live panel. Current travels through the jet, the panel arcs and whoever holds the extinguisher receives a shock — a critical error.",
          "يصل الماء إلى اللوحة الحية. ينتقل التيار عبر النفاثة، وتقوس اللوحة، ويتعرض حامل الطفاية لصعقة — خطأ حرج.",
        ],
      },
      extinguisher: {
        en: "Which extinguisher is preferred for this electrical panel fire?",
        ar: "ما الطفاية المفضلة لحريق لوحة الكهرباء هذا؟",
        correct: [
          "CO2 — non-conductive and leaves no residue. ABC powder also works but damages electronics. Water is critical on a live panel and wrong even after isolation.",
          "CO2 — غير موصلة ولا تترك رواسب. بودرة ABC تعمل أيضًا لكنها تتلف الإلكترونيات. الماء خطأ حرج على لوحة حية وخاطئ حتى بعد العزل.",
        ],
        wrong: [
          ["Water extinguisher on the energized panel.", "طفاية ماء على اللوحة المكهربة."],
          ["Wet chemical extinguisher into the panel.", "طفاية كيميائية رطبة داخل اللوحة."],
          ["Any extinguisher is fine as long as you stand close.", "أي طفاية مناسبة ما دمت قريباً."],
        ],
        note: [
          "Alarm and breaker isolation first if safe; CO2 preferred, ABC acceptable. Never water, never open the panel, never stand in the arc-flash zone in front of it.",
          "الإنذار وعزل القاطع أولًا إن كان آمنًا؛ CO2 مفضلة وABC مقبولة. لا ماء أبدًا، ولا فتح للوحة، ولا وقوف في منطقة القوس أمامها.",
        ],
      },
      action2: {
        en: "Arcing continues, you cannot isolate safely and your extinguisher is empty. What is correct?",
        ar: "القوس مستمر، ولا تستطيع العزل بأمان وطفايتك فرغت. ما الصحيح؟",
        correct: [
          "Withdraw via the exit door, close it if safe, ensure the alarm is raised and evacuate — a correct withdrawal passes; do not try water.",
          "انسحب من باب المخرج وأغلقه إن كان آمنًا، وتأكد من إطلاق الإنذار وأخلِ المكان — الانسحاب الصحيح نجاح؛ ولا تجرب الماء.",
        ],
        acceptable: [
          "If isolation succeeds and the fire is small, CO2 from the side at a safe distance, watching for re-ignition.",
          "إن نجح العزل وبقي الحريق صغيرًا، فـCO2 من الجانب ومسافة آمنة مع مراقبة عودة الاشتعال.",
        ],
        critical: [
          "Open the panel cover to spray directly onto the busbars.",
          "افتح غطاء اللوحة لرشّ القضبان مباشرة.",
        ],
        safeEnd: [
          "You are out safely, the alarm is raised and the fire service/electrician take over the live panel. Nobody was shocked and nobody opened it.",
          "خرجت بأمان، والإنذار مُطلق، وتسلمت فرقة الإطفاء/الكهربائي اللوحة الحية. لم يُصعق أحد ولم يفتحها أحد.",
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
          "Raise the alarm → isolate at the main breaker if safe → CO2 (preferred) / ABC on a small fire from the side → withdraw via the exit if arcing continues or you cannot isolate.",
          "أطلق الإنذار ← اعزل من القاطع الرئيسي إن كان آمنًا ← CO2 (المفضلة) / ABC لحريق صغير من الجانب ← انسحب من المخرج إن استمر القوس أو تعذر العزل.",
        ],
        wrong: [
          ["Open the panel → spray water → then isolate.", "افتح اللوحة ← رشّ الماء ← ثم افصل."],
          ["Open the panel → spray CO2 inside → then raise the alarm.", "افتح اللوحة ← رش CO2 بالداخل ← ثم أطلق الإنذار."],
        ],
      },
      debrief: [
        "Alarm first, isolate at the main breaker if safe, stay out of the arc-flash zone. CO2 is preferred, ABC acceptable; water on a live panel is critical and wrong even after isolation. Never open the panel. If arcing continues, you cannot isolate or the extinguisher empties, withdraw via the exit — that passes.",
        "الإنذار أولًا، والعزل من القاطع الرئيسي إن كان آمنًا، والبقاء خارج منطقة القوس. CO2 مفضلة وABC مقبولة؛ والماء على لوحة حية خطأ حرج وخاطئ حتى بعد العزل. لا تفتح اللوحة أبدًا. إن استمر القوس أو تعذر العزل أو فرغت الطفاية فانسحب من المخرج — وهذا نجاح.",
      ],
    },
  },
  {
    code: "INDUSTRIAL_EQUIPMENT_FIRE",
    title: ["Industrial area — hydraulic unit fire, workers to muster", "المنطقة الصناعية — حريق وحدة هيدروليكية وعمال إلى نقطة التجمع"],
    description: [
      "The hydraulic unit on line 3 sprays burning oil mist with workers in the area. Direct everyone to the muster point, e-stop, alarm, isolate, call the fire service, headcount 5 of 6 and report the missing worker — extinguishing is secondary.",
      "الوحدة الهيدروليكية على الخط 3 ترش رذاذ زيت مشتعل وعمال في المنطقة. وجّه الجميع لنقطة التجمع، الإيقاف الطارئ، الإنذار، العزل، الاتصال بالإطفاء، عدّ الحضور 5 من 6 والإبلاغ عن العامل المفقود — والإطفاء ثانوي.",
    ],
    category: "INDUSTRIAL_EQUIPMENT_FIRE",
    fireClass: "B",
    difficulty: "HARD",
    minutes: 15,
    scene: "INDUSTRIAL",
    published: true,
    flow: {
      intro: [
        "The hydraulic power unit at the end of line 3 is spraying a fine oil mist and flames are visible around the pump housing. The line is still running and the emergency stop is 8 metres away. Workers are moving in the area: an operator pushing through the mist toward the panel, one frozen, one turning back for belongings, others needing direction to the muster point.",
        "وحدة الطاقة الهيدروليكية في نهاية الخط 3 ترشّ رذاذ زيت ناعم واللهب مرئي حول غلاف المضخة. الخط ما زال يعمل وزر الإيقاف الطارئ على بعد 8 أمتار. عمال يتحركون في المنطقة: مشغّل يتقدم عبر الرذاذ نحو اللوحة، وآخر متجمد، وآخر يعود لأغراضه، وآخرون يحتاجون توجيهًا لنقطة التجمع.",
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
          "Press the emergency stop, shout/direct every worker out to the muster point (stop the one returning for belongings, move the frozen one) and raise the alarm.",
          "اضغط الإيقاف الطارئ، واصرخ/وجّه كل عامل للخارج لنقطة التجمع (أوقف العائد لأغراضه وحرّك المتجمد) وأطلق الإنذار.",
        ],
        acceptable: [
          "Shout the operators out of the mist to the muster point and raise the alarm before approaching the unit.",
          "اصرخ بالمشغّلين خارج الرذاذ لنقطة التجمع وأطلق الإنذار قبل الاقتراب من الوحدة.",
        ],
        unsafe: [
          "Reach into the mist to close the hydraulic valve by hand.",
          "مدّ يدك داخل الرذاذ لإغلاق الصمام الهيدروليكي يدوياً.",
        ],
        safeNote: [
          "The line stops, the workers move to the muster point under direction and the alarm is raised. Then isolate energy, call the fire service and count heads.",
          "يتوقف الخط، ويتحرك العمال لنقطة التجمع بالتوجيه، ويُطلق الإنذار. ثم اعزل الطاقة واتصل بالإطفاء وعدّ الحضور.",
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
        en: "At the muster point the headcount is 5 of 6 — one worker is missing, last seen near the hydraulic unit. What is correct?",
        ar: "في نقطة التجمع العدّ 5 من 6 — عامل واحد مفقود، آخر مرة شوهد قرب الوحدة الهيدروليكية. ما الصحيح؟",
        correct: [
          "Report the missing worker and last known location by radio to the fire service; nobody re-enters or is sent back to search. ABC/foam is secondary, only if trained with a clear exit.",
          "أبلغ بالإطفاء عبر اللاسلكي عن العامل المفقود وآخر موقع معروف؛ ولا يعود أحد ولا يُرسل أحد للبحث. ABC/الرغوة ثانوية، للمدرب فقط والمخرج واضح.",
        ],
        acceptable: [
          "Withdraw to the muster point for the fire crews even if the unit still burns — with everyone accounted for and the missing reported, that passes.",
          "انسحب لنقطة التجمع لفرق الإطفاء حتى لو الوحدة ما زالت مشتعلة — مع حصر الجميع والإبلاغ عن المفقود، هذا نجاح.",
        ],
        critical: [
          "Go back in yourself, or send the fittest worker back, to search the smoke for the missing worker.",
          "عد للداخل بنفسك، أو أرسل أقدر عامل للعودة، للبحث في الدخان عن العامل المفقود.",
        ],
        safeEnd: [
          "Workers are accounted for at muster, the missing worker and last location are reported, the line is stopped and isolated, and fire crews take over — a pass even if the unit still burns.",
          "حُصر العمال في نقطة التجمع، وأُبلغ عن المفقود وآخر موقع، والخط متوقف ومعزول، وتسلمت فرق الإطفاء — نجاح حتى لو الوحدة ما زالت مشتعلة.",
        ],
        riskEnd: [
          "Re-entry into oil mist and smoke turns one missing worker into two casualties. Search is for fire crews with breathing apparatus, guided by your report.",
          "العودة داخل رذاذ الزيت والدخان تحوّل مفقودًا واحدًا إلى مصابين. البحث لفرق الإطفاء بأجهزة التنفس، بدلالة بلاغك.",
        ],
      },
      finalCheck: {
        en: "Correct sequence for industrial equipment fire?",
        ar: "التسلسل الصحيح لحريق معدات صناعية؟",
        correct: [
          "Emergency stop → direct workers to muster → raise the alarm → isolate energy → call the fire service → headcount and report the missing worker → ABC/foam secondary, only if trained; correct withdrawal passes.",
          "الإيقاف الطارئ ← توجيه العمال للتجمع ← إطلاق الإنذار ← عزل الطاقة ← الاتصال بالإطفاء ← عدّ الحضور والإبلاغ عن المفقود ← ABC/رغوة ثانوية للمدرب فقط؛ والانسحاب الصحيح نجاح.",
        ],
        wrong: [
          ["Close the valve by hand → then stop the line → then call for help.", "أغلق الصمام يدوياً ← ثم أوقف الخط ← ثم اطلب المساعدة."],
          ["Water jet first → then isolate → then evacuate.", "نفاثة ماء أولاً ← ثم عزل ← ثم إخلاء."],
        ],
      },
      debrief: [
        "People and movement first: e-stop, direct every worker to muster (frozen, returning-for-belongings and mist-crossing included), alarm, isolate, call the fire service, headcount 5 of 6 and report the missing worker by radio — re-entry or sending anyone back is critical. Water jet on hydraulic oil and reaching into the mist are critical. ABC/foam is secondary; correct withdrawal to muster passes even if the fire still burns.",
        "الأشخاص والحركة أولًا: الإيقاف الطارئ، توجيه كل عامل للتجمع (المتجمد والعائد لأغراضه وعابر الرذاذ)، الإنذار، العزل، الاتصال بالإطفاء، عدّ الحضور 5 من 6 والإبلاغ عن المفقود باللاسلكي — العودة أو إرسال أحد خطأ حرج. نفاثة الماء على الزيت الهيدروليكي ومدّ اليد داخل الرذاذ خطآن حرجان. ABC/الرغوة ثانوية؛ والانسحاب الصحيح لنقطة التجمع نجاح حتى لو الحريق ما زال مشتعلًا.",
      ],
    },
  },
  {
    code: "DEFENSIVE_DRIVING",
    title: ["Defensive Driving — one journey, get in to arrive", "القيادة الوقائية — رحلة واحدة من الركوب إلى الوصول"],
    description: [
      "One long defensive-driving journey (SAF18): prepare the car, seatbelt and mirrors, then anticipate road hazards — following distance, stop sign, indicators and mirror checks, traffic light, school zone and pedestrian, speed bump, ringing phone, giving way, rain and overtaking blind spot — until you arrive safely. Leaving before arrival is Withdrawn, never a pass.",
      "رحلة قيادة وقائية واحدة طويلة (SAF18): تجهيز السيارة وحزام الأمان والمرايا، ثم توقّع مخاطر الطريق — مسافة الأمان، علامة قف، الإشارات وفحص المرايا، إشارة المرور، منطقة المدرسة والمشاة، المطب، الجوال الرنان، إفساح الطريق، المطر ونقطة التجاوز العمياء — حتى الوصول بسلام. الخروج قبل الوصول «منسحب» وليس نجاحًا.",
    ],
    category: "DEFENSIVE_DRIVING",
    fireClass: "Defensive driving (SAF18)",
    difficulty: "MEDIUM",
    minutes: 7,
    scene: "DEFENSIVE_DRIVING",
    published: true,
    flow: {
      intro: [
        "You are about to drive one journey from getting in the car to arriving safely. Defensive driving is skill, caution and vigilance in full compliance with traffic rules: anticipate the risk, know what to do, take the correct action. Safe Driving Equation = Attention + Caution + Rules.",
        "ستقود رحلة واحدة من ركوب السيارة إلى الوصول بسلام. القيادة الوقائية مهارة وحذر ويقظة مع الالتزام الكامل بقواعد المرور: توقّع الخطر، واعرف ما تفعل، واتخذ الإجراء الصحيح. معادلة القيادة الآمنة = الانتباه + الحذر + الالتزام بالقواعد.",
      ],
      hazard: {
        en: "Before moving off, what is the correct preparation?",
        ar: "قبل التحرك، ما التجهيز الصحيح؟",
        correct: [
          "Adjust the seat and mirrors, fasten the seat belt (all passengers), check gauges and warnings, start the engine, release the handbrake and check the blind spot.",
          "ضبط المقعد والمرايا، ربط حزام الأمان (لجميع الركاب)، فحص العدادات والتحذيرات، تشغيل المحرك، تحرير فرامل اليد وفحص النقطة العمياء.",
        ],
        wrong: [
          ["Move off first and fasten the belt while driving.", "التحرك أولًا وربط الحزام أثناء القيادة."],
          ["The airbag replaces the seat belt, so skip it.", "الوسادة الهوائية تغني عن الحزام، فتخطَّه."],
        ],
      },
      action1: {
        en: "The car ahead brakes suddenly. What keeps you safe?",
        ar: "فرملت السيارة أمامك فجأة. ما الذي يحميك؟",
        correct: [
          "A safe following distance kept in advance (2 seconds normally, 4+ in rain) and early anticipation — ease off before braking is forced.",
          "مسافة أمان محفوظة مسبقًا (ثانيتان عادة، و4 فأكثر في المطر) وتوقّع مبكر — التخفيف قبل أن تُفرض الفرملة.",
        ],
        acceptable: [
          "Brake firmly in your lane without swerving into the blind spot.",
          "الفرملة بقوة في مسارك دون انحراف للنقطة العمياء.",
        ],
        unsafe: [
          "Tailgate closely so nobody cuts in, then swerve around.",
          "الالتصاق بالسيارة أمامك حتى لا يدخل أحد، ثم الانحراف حولها.",
        ],
        safeNote: [
          "Distance bought you time: you stop smoothly with space to spare.",
          "المسافة منحتك وقتًا: توقفت بسلاسة مع مساحة فائضة.",
        ],
        riskNote: [
          "Reaction time is about 3/4 second — at 120 km/h that is 25 metres before braking even starts.",
          "زمن رد الفعل نحو 3/4 ثانية — عند 120 كم/ساعة هذا 25 مترًا قبل بدء الفرملة أصلًا.",
        ],
      },
      extinguisher: {
        en: "Your phone rings while driving. What is correct?",
        ar: "رنّ جوالك أثناء القيادة. ما الصحيح؟",
        correct: [
          "Never answer or text while driving — phone use combines visual, manual and cognitive distraction. Pull over safely if you must take the call.",
          "لا ترد ولا تراسل أثناء القيادة أبدًا — الجوال يجمع التشتت البصري واليدوي والذهني. توقف بأمان إن لزم الرد.",
        ],
        wrong: [
          ["Answer quickly with one hand.", "الرد بسرعة بيد واحدة."],
          ["Read the message while moving slowly.", "قراءة الرسالة أثناء التحرك ببطء."],
        ],
        note: [
          "Phone use multiplies accident risk about four times; texting can mean 5 seconds blind.",
          "استخدام الجوال يضاعف خطر الحادث نحو أربع مرات؛ والمراسلة قد تعني 5 ثوانٍ من العمى.",
        ],
      },
      action2: {
        en: "You must turn / change lanes with traffic beside you. What is correct?",
        ar: "يجب أن تنعطف / تغيّر المسار وحركة المرور بجانبك. ما الصحيح؟",
        correct: [
          "MSPSL / MSSSM: mirrors, signal about 5 seconds before, position, slow down, look — including a shoulder blind-spot check — then move only on a safe gap.",
          "MSPSL / MSSSM: المرايا، الإشارة قبلها بنحو 5 ثوانٍ، الموضع، التخفيف، النظر — مع فحص الكتف للنقطة العمياء — ثم التحرك بفجوة آمنة فقط.",
        ],
        acceptable: [
          "Wait for a clearly safe gap rather than forcing the manoeuvre.",
          "انتظار فجوة آمنة واضحة بدل فرض المناورة.",
        ],
        critical: [
          "Turn or change lanes without mirrors, signal or blind-spot check.",
          "الانعطاف أو تغيير المسار دون مرايا أو إشارة أو فحص النقطة العمياء.",
        ],
        safeEnd: [
          "You arrive and park safely: anticipation, distance, mirrors and signals carried the whole journey.",
          "وصلت ووقفت بأمان: التوقّع والمسافة والمرايا والإشارات حملت الرحلة كلها.",
        ],
        riskEnd: [
          "A vehicle in the blind spot is invisible in the mirrors — turning into it is a real accident, and the journey ends there.",
          "المركبة في النقطة العمياء غير مرئية في المرايا — الانعطاف نحوها حادث حقيقي، وتنتهي الرحلة هناك.",
        ],
      },
      finalCheck: {
        en: "Which sequence is correct for the whole journey?",
        ar: "أي تسلسل صحيح للرحلة كلها؟",
        correct: [
          "Prepare (seat, mirrors, belt, gauges, blind spot) → anticipate and keep distance → mirrors + signal before every turn → obey signs and lights → arrive safely. Leaving early is Withdrawn.",
          "التجهيز (المقعد، المرايا، الحزام، العدادات، النقطة العمياء) ← التوقّع وحفظ المسافة ← المرايا والإشارة قبل كل انعطاف ← الالتزام بالعلامات والإشارات ← الوصول بسلام. الخروج المبكر «منسحب».",
        ],
        wrong: [
          ["Drive first, prepare while moving, answer the phone on the way.", "القيادة أولًا، والتجهيز أثناء التحرك، والرد على الجوال في الطريق."],
          ["Speed up in rain to get home sooner.", "الإسراع في المطر للوصول أبكر."],
        ],
      },
      debrief: [
        "Defensive driver: Attention + Caution + Rules. Seat belt always, mirrors every 5–8 seconds, 2-second following distance (4+ in rain), signal 5 seconds before turning, MSPSL at intersections and roundabouts, MSSSM for lane changes and overtaking, never the phone while driving, slow for school zones, bumps and rain. Minor accident: Najm; major: 911; never flee the scene.",
        "السائق الوقائي: الانتباه + الحذر + الالتزام بالقواعد. الحزام دائمًا، المرايا كل 5–8 ثوانٍ، مسافة ثانيتين (4 فأكثر في المطر)، الإشارة قبل الانعطاف بـ5 ثوانٍ، MSPSL عند التقاطعات والدوارات، MSSSM لتغيير المسار والتجاوز، لا جوال أثناء القيادة أبدًا، والتخفيف عند المدارس والمطبات والمطر. حادث بسيط: نجم؛ كبير: 911؛ ولا هروب من موقع الحادث أبدًا.",
      ],
    },
  },
];

// Rooms are the units the administrator opens and closes. All start closed;
// a room never exposes its scenarios to the public catalogue until opened.
const ROOMS: Array<{ code: string; name: string; nameAr: string; description: string; descriptionAr: string; scenario: string }> = [
  {
    code: "TRANSFORMER_YARD",
    name: "Electrical transformer yard",
    nameAr: "ساحة المحولات الكهربائية",
    description: "Live oil-filled transformer: stay behind the barrier, notify control (mandatory), isolate via control or technician, then CO2/ABC on a small fire.",
    descriptionAr: "محول زيتي حي: ابقَ خلف الحاجز، أبلغ التحكم (إلزامي)، اعزل من التحكم أو الفني، ثم CO2/ABC لحريق صغير.",
    scenario: "ELECTRICAL_TRANSFORMER_FIRE",
  },
  {
    code: "KITCHEN",
    name: "Kitchen — cooking-oil fire",
    nameAr: "غرفة المطبخ — حريق زيت الطهي",
    description: "Oil pan burning above the burner: alarm, gas valve from the side, wall-mounted wet chemical (PASS) — never water.",
    descriptionAr: "مقلاة زيت مشتعلة فوق الموقد: الإنذار، محبس الغاز من الجانب، كيميائية رطبة جدارية (PASS) — لا ماء أبدًا.",
    scenario: "KITCHEN_OIL_FIRE",
  },
  {
    code: "WAREHOUSE",
    name: "Cardboard fire in a storage warehouse",
    nameAr: "حريق كرتون في مستودع تخزين",
    description: "Cardboard fire beside racking with labeled flammable paint/solvents next door: alarm, confirm exit, water/ABC small only, withdraw and close the fire door if flames reach the flammables.",
    descriptionAr: "حريق كرتون بجانب أرفف ودهانات ومذيبات قابلة للاشتعال موسومة مجاورة: الإنذار وتأكيد المخرج، ماء/ABC لحريق صغير فقط، والانسحاب وإغلاق باب الحريق إن وصل اللهب للمواد القابلة للاشتعال.",
    scenario: "WAREHOUSE_FIRE",
  },
  {
    code: "GAS_STATION",
    name: "Gas station — petrol pump fire",
    nameAr: "محطة البنزين — حريق عند مضخة وقود",
    description: "Leaking hose at pump 3, two customers at the next pump: evacuate upwind, alarm, remote fuel stop, foam/ABC small only; two-metre pool to the brigade.",
    descriptionAr: "خرطوم متسرب عند المضخة 3 وعميلان عند المضخة المجاورة: إخلاء عكس الريح، الإنذار، إيقاف الوقود عن بُعد، رغوة/ABC لحريق صغير فقط؛ وبركة مترين للإطفاء.",
    scenario: "GASOLINE_FIRE",
  },
  {
    code: "BUILDING",
    name: "Public archive hall evacuation — the corridor fills with smoke",
    nameAr: "إخلاء قاعة الأرشيف العامة — الممر يمتلئ دخانًا",
    description: "Public evacuation from an archive hall: wheelchair visitor, hidden child, clerk and documents, smoke-cut main exit, door containment.",
    descriptionAr: "إخلاء جمهور من قاعة أرشيف: زائرة على كرسي متحرك، طفل مختبئ، موظف ووثائق، مخرج رئيسي يقطعه الدخان، وحصر الباب.",
    scenario: "WOODEN_ROOM_FIRE",
  },
  {
    code: "ELECTRICAL_PANEL",
    name: "Electrical panel room",
    nameAr: "غرفة لوحات الكهرباء",
    description: "Arcing distribution panel: alarm, main-breaker isolation, CO2 preferred/ABC acceptable — never water, never open the panel.",
    descriptionAr: "لوحة توزيع تُحدث قوسًا: الإنذار، عزل القاطع الرئيسي، CO2 مفضلة وABC مقبولة — لا ماء أبدًا ولا فتح للوحة.",
    scenario: "ELECTRICAL_PANEL_FIRE",
  },
  {
    code: "INDUSTRIAL_AREA",
    name: "Industrial area — hydraulic unit fire, workers to muster",
    nameAr: "المنطقة الصناعية — حريق وحدة هيدروليكية وعمال إلى نقطة التجمع",
    description: "Hydraulic unit line 3 oil-mist fire with workers moving: direct to muster, e-stop, alarm, isolate, call fire service, headcount 5/6 and report the missing worker.",
    descriptionAr: "حريق رذاذ زيت وحدة هيدروليكية خط 3 وعمال يتحركون: توجيه للتجمع، إيقاف طارئ، إنذار، عزل، اتصال بالإطفاء، عدّ حضور 5/6 والإبلاغ عن المفقود.",
    scenario: "INDUSTRIAL_EQUIPMENT_FIRE",
  },
  {
    code: "DEFENSIVE_DRIVING",
    name: "Defensive Driving — one journey, get in to arrive",
    nameAr: "القيادة الوقائية — رحلة واحدة من الركوب إلى الوصول",
    description: "SAF18 defensive-driving journey: seatbelt and mirrors, following distance, indicators, signs and traffic light, pedestrian, speed bump, phone, rain and overtaking — arrive safely; leaving early is Withdrawn.",
    descriptionAr: "رحلة قيادة وقائية SAF18: الحزام والمرايا، مسافة الأمان، الإشارات، العلامات وإشارة المرور، المشاة، المطب، الجوال، المطر والتجاوز — الوصول بسلام؛ والخروج المبكر «منسحب».",
    scenario: "DEFENSIVE_DRIVING",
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
 * accounts, passwords, media, attempts or frozen snapshots. It also
 * applies every built-in scenario's title/description and every room's
 * name/description (all seven rooms, archive rename included) to the
 * existing rows — display texts only, idempotent, codes/identity/
 * attempts/results unchanged — because site texts are DB-driven and a
 * code-only seed change never reaches existing production rows.
 * Running this against production is a separate step needing Yaser's
 * explicit approval:
 *   npm run db:prod:ensure-stages
 * (Never run the full seed on production: it resets staff accounts.)
 */
export async function ensureBuiltInStagesOnly() {
  console.log("Ensuring built-in scenario stages (extinguisher question included) …");
  let synced = 0;
  let absent = 0;
  const orderedSpecs = [...SCENARIOS].sort((a, b) =>
    a.code === "DEFENSIVE_DRIVING" ? -1 : b.code === "DEFENSIVE_DRIVING" ? 1 : 0,
  );
  for (const spec of orderedSpecs) {
    if (!spec.published) continue;
    const scenario = await db.fireScenario.findUnique({
      where: { code: spec.code },
      select: { id: true, roomId: true },
    });
    if (!scenario) {
      // Additive creation for newly added built-in courses (Defensive
      // Driving): create the room + scenario only; no existing rows,
      // accounts, attempts or results are touched.
      const admin = await db.user.findFirst({ where: { role: "ADMIN" }, select: { id: true } });
      const roomSpec = ROOMS.find((room) => room.scenario === spec.code);
      let roomId: string | null = null;
      if (roomSpec && admin) {
        const roomCount = await db.simulationRoom.count();
        const room = await db.simulationRoom.upsert({
          where: { code: roomSpec.code },
          create: {
            refNumber: `RM-${String(roomCount + 1).padStart(6, "0")}`,
            code: roomSpec.code,
            name: roomSpec.name,
            nameAr: roomSpec.nameAr,
            description: roomSpec.description,
            descriptionAr: roomSpec.descriptionAr,
            isOpen: false,
            createdBy: admin.id,
          },
          update: {},
        });
        roomId = room.id;
      }
      if (admin) {
        const scenarioCount = await db.fireScenario.count();
        const created = await db.fireScenario.create({
          data: {
            ...metaData(spec, roomId),
            refNumber: `SIM-${String(scenarioCount + 1).padStart(6, "0")}`,
            createdBy: admin.id,
            updatedBy: admin.id,
            status: "PUBLISHED",
            publishedAt: new Date(),
          },
        });
        await syncBuiltInScenarioStages(created.id, spec);
        synced += 1;
        console.log(`  + created ${spec.code} (new built-in course)`);
        continue;
      }
      absent += 1;
      continue;
    }
    if (spec.code === "DEFENSIVE_DRIVING") {
      // The approved driving course must stay visible in the catalog AND
      // in Admin > Simulation Rooms: repair a present-but-unpublished/
      // inactive/deleted scenario, and create/link its SimulationRoom
      // when that row is missing or the scenario points elsewhere.
      // Attempts/results are untouched; a newly created room starts
      // closed like every built-in room until the admin opens it.
      const roomSpec = ROOMS.find((room) => room.scenario === spec.code);
      let roomId = scenario.roomId;
      if (roomSpec) {
        const admin = await db.user.findFirst({ where: { role: "ADMIN" }, select: { id: true } });
        const existingRooms = await db.simulationRoom.findMany({ select: { refNumber: true } });
        const nextRoomNumber =
          existingRooms.reduce((max, room) => {
            const match = /^RM-(\d+)$/.exec(room.refNumber);
            return match ? Math.max(max, Number(match[1])) : max;
          }, 0) + 1;
        const room = await db.simulationRoom.upsert({
          where: { code: roomSpec.code },
          create: {
            refNumber: `RM-${String(nextRoomNumber).padStart(6, "0")}`,
            code: roomSpec.code,
            name: roomSpec.name,
            nameAr: roomSpec.nameAr,
            description: roomSpec.description,
            descriptionAr: roomSpec.descriptionAr,
            isOpen: false,
            createdBy: admin?.id ?? null,
          },
          // Preserve the admin's open/closed choice and sound setting.
          update: {},
        });
        roomId = room.id;
      }
      await db.fireScenario.update({
        where: { id: scenario.id },
        data: {
          status: "PUBLISHED",
          isActive: true,
          deletedAt: null,
          publishedAt: new Date(),
          ...(roomId ? { roomId } : {}),
        },
      });
    }
    await syncBuiltInScenarioStages(scenario.id, spec);
    synced += 1;
  }
  // Display-text sync for ALL built-in rooms: existing rows keep
  // their id/code/attempts/results; only scenario title/description
  // and room name/description move to the seed wording above.
  for (const spec of SCENARIOS) {
    const updated = await db.fireScenario.updateMany({
      where: { code: spec.code },
      data: {
        title: spec.title[0],
        titleAr: spec.title[1],
        description: spec.description[0],
        descriptionAr: spec.description[1],
      },
    });
    console.log(`  scenario texts ${spec.code}: ${updated.count} row(s)`);
  }
  for (const room of ROOMS) {
    const updated = await db.simulationRoom.updateMany({
      where: { code: room.code },
      data: {
        name: room.name,
        nameAr: room.nameAr,
        description: room.description,
        descriptionAr: room.descriptionAr,
      },
    });
    console.log(`  room texts ${room.code}: ${updated.count} row(s)`);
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

// Only run as a script (db:seed / db:prod:ensure-stages). Importing this
// module from the server startup hook must never run the full seed, which
// resets staff accounts.
const isSeedScriptRun =
  process.env.SEED_MODE === "ensure-stages" ||
  /(^|[\\/])seed\.(ts|js|mjs)$/.test(process.argv[1] ?? "");
if (isSeedScriptRun) {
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
}
