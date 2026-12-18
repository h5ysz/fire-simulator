// GCC LAB Fire Simulator — 3D room/scenario design configuration
// =====================================================================
// One declarative design spec per room, written from a fire-safety
// trainer's perspective. The 3D engine (simulator-3d.tsx) is generic:
// it renders an environment, a fire source, a wall-mounted extinguisher
// and the PASS test loop from this config. Each room adds its own
// environment builder keyed by `environment`, plus the scenario rules
// below (pre-steps, correct/wrong extinguisher, critical errors,
// safe-withdrawal decision). Kitchen + electrical panel + transformer yard are implemented; the rest are
// approved design specs ready to build against.
//
// Trainer notes that apply to every room:
// - The extinguisher is WALL-MOUNTED on a bracket at proper height
//   (≈1.2–1.5 m to the handle) near the exit, with a visible sign —
//   never standing on the floor. Pickup = lift/unhook it off the bracket.
// - Every action stays available without hinting the correct order;
//   this is a test, not a guided tutorial (training mode may hint).
// - The correct decision is sometimes to STOP and evacuate. Scenarios
//   score safe withdrawal as a pass when conditions exceed what a
//   portable extinguisher can handle, and score "heroics" as critical.

export interface BilingualText {
  ar: string;
  en: string;
}

export interface ExtinguisherOption {
  type: string;
  label: BilingualText;
  correct: boolean;
  /** Why it is right/wrong — shown in the debrief, not during the test. */
  note: BilingualText;
  /** Using it is an immediate-fail critical error. */
  criticalIfUsed?: boolean;
}

export interface Sim3dRoomConfig {
  /** Matches FireScenario.code / SimulationRoom.code in the database. */
  scenarioCode: string;
  roomCode: string;
  title: BilingualText;
  implemented: boolean;
  /** Environment builder key in the 3D engine. */
  environment: string;
  learningObjective: BilingualText;
  fireSource: BilingualText;
  /** Fire class, e.g. "F/K (cooking oils)", "A", "B", "C/electrical". */
  fireClass: string;
  extinguishers: ExtinguisherOption[];
  /** Steps expected before discharge (alarm, isolation, evacuation...). */
  preSteps: BilingualText[];
  /** PASS sequence as assessed. */
  passSequence: BilingualText[];
  /** Immediate-fail errors for this scenario. */
  criticalErrors: BilingualText[];
  /** Conditions where stopping and evacuating is the correct, passing decision. */
  safeWithdrawal: BilingualText[];
  /** Minimum safe approach distance in metres (too-close deduction). */
  safeDistanceM: number;
  scenarioSeconds: number;
}

const PASS: BilingualText[] = [
  { ar: "رفع الطفاية عن الحامل الجداري", en: "Lift the extinguisher off its wall bracket" },
  { ar: "سحب مسمار الأمان (Pull)", en: "Pull the safety pin" },
  { ar: "مسك الخرطوم وتوجيه الفوهة لقاعدة النار (Aim)", en: "Grab the hose and aim at the base of the fire" },
  { ar: "الضغط على المقبض (Squeeze)", en: "Squeeze the handle" },
  { ar: "تحريك الرش يمينًا ويسارًا على القاعدة (Sweep)", en: "Sweep side to side across the base" },
];

export const SIM3D_ROOMS: Sim3dRoomConfig[] = [
  {
    scenarioCode: "KITCHEN_OIL_FIRE",
    roomCode: "KITCHEN",
    title: { ar: "غرفة المطبخ — حريق زيت الطهي", en: "Kitchen — cooking-oil fire" },
    implemented: true,
    environment: "kitchen",
    learningObjective: {
      ar: "إطفاء حريق زيت طهي على الموقد بالطفاية الصحيحة وبترتيب PASS، دون استخدام الماء، مع إغلاق مصدر الحرارة والغاز إن أمكن بأمان.",
      en: "Extinguish a cooking-oil stove fire with the correct extinguisher using PASS, never water, isolating heat/gas only if safe.",
    },
    fireSource: { ar: "مقلاة زيت مشتعلة على الموقد، لهب يمتد للشفاط والخزائن", en: "Burning oil pan on the stove, flames reaching the hood and cabinets" },
    fireClass: "F/K (cooking oils & fats)",
    extinguishers: [
      {
        type: "WET_CHEMICAL",
        label: { ar: "كيميائية رطبة (Class F/K)", en: "Wet chemical (Class F/K)" },
        correct: true,
        note: { ar: "تكوّن طبقة صابونية تبرد الزيت وتمنع إعادة الاشتعال", en: "Forms a soapy blanket that cools the oil and prevents re-ignition" },
      },
      {
        type: "CO2",
        label: { ar: "ثاني أكسيد الكربون CO₂", en: "Carbon dioxide (CO₂)" },
        correct: false,
        note: { ar: "قد يطفئ اللهب لحظيًا لكنه لا يبرّد الزيت، فيعيد الاشتعال", en: "Knocks flame down but does not cool the oil; re-ignition is likely" },
      },
      {
        type: "WATER",
        label: { ar: "ماء", en: "Water" },
        correct: false,
        criticalIfUsed: true,
        note: { ar: "الماء على الزيت المشتعل يسبب انفجار بخار وتناثر زيت مشتعل", en: "Water on burning oil causes a steam explosion and fireball" },
      },
    ],
    preSteps: [
      { ar: "إطلاق إنذار الحريق وتنبيه الموجودين", en: "Raise the alarm and alert occupants" },
      { ar: "إغلاق الموقد/الغاز إن كان الوصول آمنًا دون المرور فوق اللهب", en: "Turn off the stove/gas only if reachable without reaching over flames" },
      { ar: "إبقاء مخرج الهروب خلف المتدرب", en: "Keep the escape exit behind the trainee" },
    ],
    passSequence: PASS,
    criticalErrors: [
      { ar: "استخدام الماء على حريق الزيت", en: "Using water on the oil fire" },
      { ar: "حمل المقلاة المشتعلة أو تحريكها", en: "Picking up or moving the burning pan" },
      { ar: "الوقوف بين النار والمخرج بحيث ينقطع طريق الهروب", en: "Standing so the fire blocks the escape route" },
    ],
    safeWithdrawal: [
      { ar: "امتداد الحريق للشفاط/مجاري التهوية أو خزائن علوية واسعة", en: "Fire spreading into the hood/ducting or across upper cabinets" },
      { ar: "نفاد الطفاية أو عدم تراجع اللهب بعد تفريغها", en: "Extinguisher empty or flames not receding after discharge" },
      { ar: "دخان كثيف يمنع الرؤية أو التنفس", en: "Smoke too dense to see or breathe" },
    ],
    safeDistanceM: 1.6,
    scenarioSeconds: 180,
  },
  {
    scenarioCode: "ELECTRICAL_TRANSFORMER_FIRE",
    roomCode: "TRANSFORMER_YARD",
    title: { ar: "ساحة المحولات الكهربائية", en: "Electrical transformer yard" },
    implemented: true,
    environment: "transformer-yard",
    learningObjective: {
      ar: "التعرف على أن حريق المحول لا يُقترب منه قبل العزل الكهربائي — من غرفة التحكم أو من الفني محليًا في الطوارئ، مع إبلاغ التحكم إلزاميًا في جميع الحالات — والتعامل فقط مع حريق صغير بعد التأكد من فصل التيار ومن مسافة آمنة.",
      en: "Recognise that a transformer fire must not be approached before electrical isolation — via the control room or the technician locally in an emergency, with control-room notification mandatory in all cases; only tackle a small fire after confirmed de-energisation, from a safe distance.",
    },
    fireSource: { ar: "محول زيتي: تسرب زيت مشتعل وقوس كهربائي عند العوازل", en: "Oil-filled transformer: burning oil leak and arcing at bushings" },
    fireClass: "B + electrical (live equipment)",
    extinguishers: [
      {
        type: "CO2",
        label: { ar: "ثاني أكسيد الكربون CO₂", en: "Carbon dioxide (CO₂)" },
        correct: true,
        note: { ar: "غير موصل للكهرباء، مناسب بعد العزل ومن مسافة آمنة", en: "Non-conductive; suitable after isolation, from a safe distance" },
      },
      {
        type: "DRY_POWDER_ABC",
        label: { ar: "بودرة جافة ABC", en: "ABC dry powder" },
        correct: true,
        note: { ar: "غير موصلة وتخنق حريق الزيت السطحي", en: "Non-conductive and smothers surface oil fire" },
      },
      {
        type: "WATER",
        label: { ar: "ماء / رغوة مائية", en: "Water / water-based foam" },
        correct: false,
        criticalIfUsed: true,
        note: { ar: "موصل للكهرباء: خطر صعق قاتل على معدات حية", en: "Conductive: lethal shock risk on live equipment" },
      },
    ],
    preSteps: [
      { ar: "إطلاق الإنذار وإخلاء الساحة", en: "Raise the alarm and evacuate the yard" },
      { ar: "إبلاغ غرفة التحكم إلزاميًا، وعزل المحول من التحكم أو من الفني محليًا (طوارئ)، وعدم الاقتراب قبل تأكيد فصل التيار", en: "Notify the control room (mandatory), isolate via control or the technician locally (emergency), and do not approach until de-energisation is confirmed" },
      { ar: "الوقوف باتجاه الريح المعاكس للدخان وخارج منطقة الحصى الملوث بالزيت", en: "Stay upwind of smoke and off oil-contaminated gravel" },
    ],
    passSequence: PASS,
    criticalErrors: [
      { ar: "الاقتراب من محول حي أو تجاوز حاجز الأمان قبل العزل", en: "Approaching a live transformer or crossing the safety barrier before isolation" },
      { ar: "رش الماء أو الرغوة على معدات كهربائية حية", en: "Spraying water/foam on live electrical equipment" },
      { ar: "لمس جسم المحول أو الكابلات المتضررة", en: "Touching the transformer tank or damaged cables" },
    ],
    safeWithdrawal: [
      { ar: "استمرار القوس الكهربائي أو أصوات فرقعة/انفجار", en: "Continued arcing, banging or explosion sounds" },
      { ar: "انتشار بركة الزيت المشتعلة أو تهديد محول مجاور", en: "Burning oil pool spreading or threatening an adjacent transformer" },
      { ar: "عدم تأكيد العزل الكهربائي", en: "Electrical isolation not confirmed" },
    ],
    safeDistanceM: 3,
    scenarioSeconds: 180,
  },
  {
    scenarioCode: "WAREHOUSE_FIRE",
    roomCode: "WAREHOUSE",
    title: { ar: "غرفة المستودع", en: "Warehouse" },
    implemented: false,
    environment: "warehouse",
    learningObjective: {
      ar: "تقييم حجم حريق مواد مخزنة، إطلاق الإنذار والإخلاء أولًا، ومحاولة الإطفاء فقط إن كان الحريق في بدايته والمخرج آمنًا خلف المتدرب.",
      en: "Size up a stored-goods fire, alarm and evacuate first, and only fight a small incipient fire with a safe exit behind you.",
    },
    fireSource: { ar: "صناديق كرتون ومواد تغليف على رفوف، دخان يتصاعد وينتشر", en: "Cardboard and packaging on racking, smoke layer building and spreading" },
    fireClass: "A (ordinary combustibles)",
    extinguishers: [
      {
        type: "DRY_POWDER_ABC",
        label: { ar: "بودرة جافة ABC", en: "ABC dry powder" },
        correct: true,
        note: { ar: "فعالة على المواد الصلبة في بداية الحريق", en: "Effective on solid materials in the incipient stage" },
      },
      {
        type: "WATER",
        label: { ar: "ماء", en: "Water" },
        correct: true,
        note: { ar: "يبرّد المواد الصلبة ويمنع إعادة الاشتعال، بعد التأكد من عدم وجود كهرباء/مواد خطرة", en: "Cools solids and prevents re-ignition, once electrical/hazmat risks are excluded" },
      },
      {
        type: "CO2",
        label: { ar: "ثاني أكسيد الكربون CO₂", en: "Carbon dioxide (CO₂)" },
        correct: false,
        note: { ar: "مداه قصير ولا يبرّد الجمر داخل الصناديق، فيعيد الاشتعال", en: "Short range and does not cool deep-seated embers; re-ignition likely" },
      },
    ],
    preSteps: [
      { ar: "إطلاق الإنذار وبدء إخلاء المستودع", en: "Raise the alarm and start evacuation" },
      { ar: "التأكد من عدم وجود مواد خطرة أو أسطوانات غاز قرب الحريق", en: "Check for hazardous materials or gas cylinders near the fire" },
      { ar: "إغلاق أبواب الحريق إن أمكن لاحتواء الدخان", en: "Close fire doors if possible to contain smoke" },
    ],
    passSequence: PASS,
    criticalErrors: [
      { ar: "التوغل بين الرفوف بعيدًا عن المخرج", en: "Advancing deep between racking away from the exit" },
      { ar: "استخدام مصعد أو رافعة أثناء الحريق", en: "Using a lift/forklift during the fire" },
      { ar: "محاولة إنقاذ بضاعة بدل الإخلاء", en: "Trying to save stock instead of evacuating" },
    ],
    safeWithdrawal: [
      { ar: "وصول اللهب لارتفاع الرفوف أو انتشار الدخان لمستوى الرأس", en: "Flames reaching racking height or smoke down to head level" },
      { ar: "سماع انهيار رفوف أو رؤية مواد تتساقط مشتعلة", en: "Racking collapsing or burning material falling" },
      { ar: "نفاد طفاية واحدة دون تراجع واضح للحريق", en: "One extinguisher emptied without clear fire reduction" },
    ],
    safeDistanceM: 2,
    scenarioSeconds: 180,
  },
  {
    scenarioCode: "GASOLINE_FIRE",
    roomCode: "GAS_STATION",
    title: { ar: "محطة البنزين", en: "Gas station" },
    implemented: false,
    environment: "gas-station",
    learningObjective: {
      ar: "إيقاف مضخات الوقود بزر الطوارئ أولًا، منع تشغيل المركبات، ثم إطفاء حريق وقود سطحي صغير بالبودرة/الرغوة من اتجاه الريح الآمن.",
      en: "Hit the emergency fuel shut-off first, stop vehicles starting, then tackle a small surface fuel fire with powder/foam from upwind.",
    },
    fireSource: { ar: "تسرب بنزين من خرطوم مضخة اشتعل على الأرضية حول مركبة", en: "Petrol leaking from a dispenser hose, burning on the forecourt around a vehicle" },
    fireClass: "B (flammable liquids)",
    extinguishers: [
      {
        type: "DRY_POWDER_ABC",
        label: { ar: "بودرة جافة ABC", en: "ABC dry powder" },
        correct: true,
        note: { ar: "تخنق لهب الوقود بسرعة وتمنع إعادة الاشتعال مؤقتًا", en: "Rapidly knocks down fuel flames" },
      },
      {
        type: "FOAM_AFFF",
        label: { ar: "رغوة AFFF", en: "AFFF foam" },
        correct: true,
        note: { ar: "تكوّن طبقة على سطح الوقود تمنع تصاعد الأبخرة", en: "Blankets the fuel surface and suppresses vapour" },
      },
      {
        type: "WATER_JET",
        label: { ar: "ماء بتيار مباشر", en: "Water jet" },
        correct: false,
        criticalIfUsed: true,
        note: { ar: "ينشر الوقود المشتعل ويوسّع بقعة الحريق", en: "Spreads burning fuel and enlarges the fire" },
      },
    ],
    preSteps: [
      { ar: "الضغط على زر إيقاف الطوارئ لعزل المضخات", en: "Press the emergency stop to isolate dispensers" },
      { ar: "إطلاق الإنذار وإخلاء الزبائن ومنع تشغيل أي مركبة", en: "Raise the alarm, evacuate customers, stop any vehicle starting" },
      { ar: "الوقوف عكس اتجاه الريح وعلى مسافة آمنة من المركبة", en: "Stand upwind at a safe distance from the vehicle" },
    ],
    passSequence: PASS,
    criticalErrors: [
      { ar: "بدء الإطفاء قبل عزل مضخات الوقود", en: "Fighting the fire before isolating the fuel dispensers" },
      { ar: "رش تيار ماء مباشر على البنزين المشتعل", en: "Directing a water jet onto burning petrol" },
      { ar: "الوقوف في مجرى الوقود المتسرب أو أسفل اتجاه الريح", en: "Standing in the fuel flow path or downwind" },
    ],
    safeWithdrawal: [
      { ar: "استمرار تسرب الوقود واتساع بقعة الحريق", en: "Fuel still leaking and the pool fire growing" },
      { ar: "امتداد اللهب لخزان المركبة أو المضخة نفسها", en: "Flames reaching the vehicle tank or the dispenser itself" },
      { ar: "سماع صفير/انتفاخ خزان أو أسطوانة", en: "Hissing or swelling tank/cylinder" },
    ],
    safeDistanceM: 2.5,
    scenarioSeconds: 180,
  },
  {
    scenarioCode: "WOODEN_ROOM_FIRE",
    roomCode: "BUILDING",
    title: { ar: "غرفة الأرشيف الخشبية", en: "Wooden archive room" },
    implemented: false,
    environment: "archive-room",
    learningObjective: {
      ar: "إطفاء حريق ورق وخشب في بدايته مع حماية ممر الهروب، والانتباه للدخان السام وانتشاره في المبنى.",
      en: "Tackle an incipient paper/wood fire while protecting the escape corridor, watching toxic smoke spread.",
    },
    fireSource: { ar: "رفوف أرشيف خشبية وصناديق ملفات مشتعلة قرب مكتب", en: "Wooden archive shelving and file boxes burning near a desk" },
    fireClass: "A (ordinary combustibles)",
    extinguishers: [
      {
        type: "WATER",
        label: { ar: "ماء", en: "Water" },
        correct: true,
        note: { ar: "الأفضل لتبريد الورق والخشب ومنع إعادة الاشتعال", en: "Best for cooling paper/wood and preventing re-ignition" },
      },
      {
        type: "DRY_POWDER_ABC",
        label: { ar: "بودرة جافة ABC", en: "ABC dry powder" },
        correct: true,
        note: { ar: "تطفئ اللهب لكنها تتلف الوثائق وتقلل الرؤية", en: "Knocks down flame but damages documents and reduces visibility" },
      },
      {
        type: "CO2",
        label: { ar: "ثاني أكسيد الكربون CO₂", en: "Carbon dioxide (CO₂)" },
        correct: false,
        note: { ar: "لا يبرّد الجمر العميق في الأرشيف، فيعيد الاشتعال", en: "Does not cool deep-seated archive embers; re-ignition likely" },
      },
    ],
    preSteps: [
      { ar: "إطلاق الإنذار وإخلاء الطابق", en: "Raise the alarm and evacuate the floor" },
      { ar: "إغلاق باب الغرفة بعد الخروج لاحتواء الدخان إن تعذر الإطفاء", en: "Close the room door on exit to contain smoke if fighting is not possible" },
      { ar: "فحص حرارة الباب بظهر اليد قبل فتحه", en: "Check door heat with the back of the hand before opening" },
    ],
    passSequence: PASS,
    criticalErrors: [
      { ar: "فتح باب ساخن أو يتصاعد منه دخان كثيف", en: "Opening a hot door or one with heavy smoke pushing out" },
      { ar: "ترك باب الغرفة مفتوحًا لينتشر الدخان للممر", en: "Leaving the door open so smoke spreads to the corridor" },
      { ar: "العودة لإنقاذ ملفات بعد الإخلاء", en: "Re-entering to save files after evacuating" },
    ],
    safeWithdrawal: [
      { ar: "امتداد الحريق لأكثر من رف واحد أو وصوله للسقف", en: "Fire across more than one shelving unit or reaching the ceiling" },
      { ar: "دخان أسود كثيف يملأ الغرفة", en: "Thick black smoke filling the room" },
      { ar: "حرارة شديدة تمنع الاقتراب لمسافة فعالة", en: "Heat too intense to reach effective range" },
    ],
    safeDistanceM: 1.8,
    scenarioSeconds: 180,
  },
  {
    scenarioCode: "ELECTRICAL_PANEL_FIRE",
    roomCode: "ELECTRICAL_PANEL",
    title: { ar: "غرفة لوحات الكهرباء", en: "Electrical panel room" },
    implemented: true,
    environment: "electrical-panel-room",
    learningObjective: {
      ar: "عزل التيار عن اللوحة أولًا إن كان آمنًا، ثم الإطفاء بـCO₂ أو البودرة، وعدم استخدام الماء قبل العزل أبدًا.",
      en: "Isolate power to the panel first if safe, then use CO₂ or dry powder — never water before isolation.",
    },
    fireSource: { ar: "لوحة توزيع: شرارة وقوس كهربائي وكابلات مشتعلة داخل اللوحة", en: "Distribution panel: arcing and burning cables inside the enclosure" },
    fireClass: "C/electrical (live equipment)",
    extinguishers: [
      {
        type: "CO2",
        label: { ar: "ثاني أكسيد الكربون CO₂", en: "Carbon dioxide (CO₂)" },
        correct: true,
        note: { ar: "غير موصل ولا يترك رواسب تتلف اللوحة", en: "Non-conductive and leaves no residue in the panel" },
      },
      {
        type: "DRY_POWDER_ABC",
        label: { ar: "بودرة جافة ABC", en: "ABC dry powder" },
        correct: true,
        note: { ar: "غير موصلة لكن رواسبها تتلف المكونات الإلكترونية", en: "Non-conductive, but residue damages electronics" },
      },
      {
        type: "WATER",
        label: { ar: "ماء / رغوة", en: "Water / foam" },
        correct: false,
        criticalIfUsed: true,
        note: { ar: "موصل للكهرباء قبل العزل: خطر صعق", en: "Conductive before isolation: shock hazard" },
      },
    ],
    preSteps: [
      { ar: "إطلاق الإنذار وإخلاء الغرفة", en: "Raise the alarm and evacuate the room" },
      { ar: "فصل التيار من القاطع الرئيسي إن كان الوصول إليه آمنًا", en: "Isolate at the main breaker if safely reachable" },
      { ar: "عدم فتح باب اللوحة المشتعلة بيد عارية أو أداة معدنية", en: "Do not open the burning panel with bare hands or metal tools" },
    ],
    passSequence: PASS,
    criticalErrors: [
      { ar: "رش الماء أو الرغوة قبل عزل التيار", en: "Spraying water/foam before isolating power" },
      { ar: "لمس اللوحة أو الكابلات أثناء القوس الكهربائي", en: "Touching the panel/cables during arcing" },
      { ar: "الوقوف مباشرة أمام اللوحة في مسار انفجار القوس", en: "Standing directly in front of the panel in the arc-flash path" },
    ],
    safeWithdrawal: [
      { ar: "استمرار القوس الكهربائي وعدم إمكانية العزل", en: "Arcing continues and isolation is not possible" },
      { ar: "انفجارات صغيرة متكررة أو ذوبان معدن اللوحة", en: "Repeated small explosions or melting enclosure metal" },
      { ar: "امتداد الحريق لكابلات أو لوحات مجاورة", en: "Fire spreading to adjacent cables or panels" },
    ],
    safeDistanceM: 2,
    scenarioSeconds: 180,
  },
  {
    scenarioCode: "INDUSTRIAL_EQUIPMENT_FIRE",
    roomCode: "INDUSTRIAL_AREA",
    title: { ar: "المنطقة الصناعية", en: "Industrial area" },
    implemented: false,
    environment: "industrial-area",
    learningObjective: {
      ar: "إيقاف المعدة وعزل الطاقة (كهرباء/هيدروليك/وقود) بزر الطوارئ، ثم إطفاء حريق صغير مع الانتباه للأسطوانات والمواد القابلة للاشتعال المجاورة.",
      en: "Emergency-stop and isolate energy (electrical/hydraulic/fuel), then tackle a small fire watching nearby cylinders and flammables.",
    },
    fireSource: { ar: "معدة صناعية: تسرب زيت هيدروليكي مشتعل حول محرك وخراطيم", en: "Industrial machine: burning hydraulic-oil leak around motor and hoses" },
    fireClass: "B + electrical (machinery)",
    extinguishers: [
      {
        type: "DRY_POWDER_ABC",
        label: { ar: "بودرة جافة ABC", en: "ABC dry powder" },
        correct: true,
        note: { ar: "فعالة على حرائق الزيوت والمعدات", en: "Effective on oil and machinery fires" },
      },
      {
        type: "FOAM_AFFF",
        label: { ar: "رغوة AFFF", en: "AFFF foam" },
        correct: true,
        note: { ar: "تغطي سطح الزيت المتسرب وتمنع إعادة الاشتعال", en: "Blankets leaked oil and prevents re-ignition" },
      },
      {
        type: "WATER_JET",
        label: { ar: "ماء بتيار مباشر", en: "Water jet" },
        correct: false,
        criticalIfUsed: true,
        note: { ar: "ينشر الزيت المشتعل وقد يوصل الكهرباء من المحرك", en: "Spreads burning oil and may conduct from the motor" },
      },
    ],
    preSteps: [
      { ar: "الضغط على زر إيقاف الطوارئ E-Stop وعزل الطاقة", en: "Press E-Stop and isolate energy sources" },
      { ar: "إطلاق الإنذار وإخلاء منطقة العمل", en: "Raise the alarm and evacuate the work area" },
      { ar: "التأكد من عدم وجود أسطوانات غاز أو مواد قابلة للاشتعال في مسار الحريق", en: "Check for gas cylinders/flammables in the fire path" },
    ],
    passSequence: PASS,
    criticalErrors: [
      { ar: "محاولة الإطفاء والمعدة ما زالت تعمل أو تحت ضغط هيدروليكي", en: "Fighting the fire while the machine is running or pressurised" },
      { ar: "رش تيار ماء على زيت مشتعل أو محرك حي", en: "Water jet on burning oil or a live motor" },
      { ar: "الوقوف بين المعدة المشتعلة وأسطوانات الغاز", en: "Standing between the burning machine and gas cylinders" },
    ],
    safeWithdrawal: [
      { ar: "تسرب هيدروليكي مستمر يغذي الحريق رغم العزل", en: "Hydraulic leak still feeding the fire despite isolation" },
      { ar: "تعرض أسطوانات غاز أو خزان وقود للحرارة المباشرة", en: "Gas cylinders or fuel tank exposed to direct heat" },
      { ar: "انتشار الحريق لمعدات أو مواد مجاورة", en: "Fire spreading to adjacent equipment or materials" },
    ],
    safeDistanceM: 2.5,
    scenarioSeconds: 180,
  },
];

export function getSim3dRoom(scenarioCode: string): Sim3dRoomConfig | undefined {
  return SIM3D_ROOMS.find((room) => room.scenarioCode === scenarioCode);
}
