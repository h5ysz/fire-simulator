// GCC LAB Fire Simulator — 3D room/scenario design configuration
// =====================================================================
// One declarative design spec per room, written from a fire-safety
// trainer's perspective. The 3D engine (simulator-3d.tsx) is generic:
// it renders an environment, a fire source, a wall-mounted extinguisher
// and the PASS test loop from this config. Each room adds its own
// environment builder keyed by `environment`, plus the scenario rules
// below (pre-steps, correct/wrong extinguisher, critical errors,
// safe-withdrawal decision). All seven rooms are implemented: kitchen,
// electrical panel, transformer yard, warehouse, gas station, industrial
// area and the public archive hall evacuation.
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
  /** Entry briefing per Yaser: scenario, goal and the ordered required
      procedures, shown always — including in graded tests. */
  entryGuide: { about: BilingualText; goal: BilingualText; procedures: BilingualText[] };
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
    entryGuide: {
      about: { ar: "مطبخ فيه مقلاة زيت مشتعلة فوق الموقد، وطفاية معلقة قرب المخرج.", en: "A kitchen with a burning oil pan on the stove and an extinguisher mounted by the exit." },
      goal: { ar: "إطفاء حريق المقلاة وإكمال المهمة بأمان داخل الوقت.", en: "Put out the pan fire and complete the mission safely in time." },
      procedures: [
        { ar: "أطلق الإنذار من نقطة الإنذار قرب المخرج ونبّه الموجودين وأخلِ المطبخ", en: "Raise the alarm at the call point by the exit, alert occupants and clear the kitchen" },
        { ar: "أغلق الغاز/الحرارة إن كان الوصول آمنًا", en: "Turn off gas/heat if safely reachable" },
        { ar: "ارفع الطفاية الكيميائية الرطبة عن الحامل", en: "Lift the wet-chemical extinguisher off its bracket" },
        { ar: "اسحب مسمار الأمان، ثم امسك الخرطوم ووجّه لقاعدة النار", en: "Pull the pin, then grab the hose and aim at the fire base" },
        { ar: "اضغط وحرّك الرش يمينًا ويسارًا حتى تنطفئ، ثم أنهِ المهمة", en: "Squeeze and sweep until out, then finish" },
      ],
    },
    fireSource: { ar: "مقلاة زيت مشتعلة فوق الموقد — الحريق داخل المقلاة فقط", en: "Burning oil pan above the burner — fire in the pan only" },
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
      { ar: "تنبيه الموجودين بصوت واضح وإخلاء المطبخ", en: "Alert occupants loudly and clear the kitchen" },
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
    entryGuide: {
      about: { ar: "ساحة محولات فيها محول زيتي مشتعل وحاجز أمان ونقطة اتصال بالتحكم وطفايات قرب البوابة.", en: "A transformer yard with a burning oil transformer, a safety barrier, a control contact point and extinguishers by the gate." },
      goal: { ar: "إكمال مهمة إطفاء حريق المحول بأمان داخل الوقت.", en: "Complete the transformer-fire mission safely in time." },
      procedures: [
        { ar: "أطلق الإنذار وابق خلف حاجز الأمان", en: "Raise the alarm and stay behind the safety barrier" },
        { ar: "أبلغ غرفة التحكم إلزاميًا واعزل من التحكم أو الفني محليًا", en: "Notify control (mandatory) and isolate via control or the technician locally" },
        { ar: "انتظر تأكيد العزل قبل الاقتراب", en: "Wait for isolation confirmation before approaching" },
        { ar: "اختر CO₂ أو ABC وارفع الطفاية عن الحامل", en: "Choose CO₂ or ABC and lift it off the bracket" },
        { ar: "اسحب المسمار، امسك الخرطوم، ورش قاعدة بركة الزيت مع المسح حتى تنطفئ", en: "Pull pin, grab hose, spray the oil-pool base with sweeping until out" },
      ],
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
        note: { ar: "مقبولة (CO₂ هي الأفضل): غير موصلة وتخنق حريق الزيت السطحي، بعد العزل فقط", en: "Acceptable (CO₂ is best): non-conductive, smothers surface oil fire, after isolation only" },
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
    scenarioSeconds: 240,
  },
  {
    scenarioCode: "WAREHOUSE_FIRE",
    roomCode: "WAREHOUSE",
    title: { ar: "حريق كرتون في مستودع تخزين", en: "Cardboard fire in a storage warehouse" },
    implemented: true,
    environment: "warehouse",
    learningObjective: {
      ar: "المستودع بعرض 40 مترًا والأرفف تمتد بطوله: كومة كرتون مسطح مشتعلة بجانب ممر واللهب يلامس الرف السفلي لمواد التغليف والدخان يتجمع تحت السقف، وعبوات وبراميل دهانات ومذيبات قابلة للاشتعال موسومة في الخليج المجاور. الأشخاص أولًا، الإنذار ثانيًا، فرقة الحريق ثالثًا — والموظفون المدربون فقط يتعاملون مع حريق صغير ومخرج واضح خلفهم.",
      en: "The warehouse is 40 metres wide and the racking runs the full length: a stack of flattened cardboard is burning beside an aisle, flames reaching the lower shelf of packaging, smoke banking across the roof, with labeled flammable paint/solvent cans and drums in the adjacent bay. People first, alarm second, fire team third — only trained staff tackle a small fire with a clear exit behind them.",
    },
    entryGuide: {
      about: { ar: "مستودع كراتين وأرفف، حريق كرتون بجانب ممر ودخان يتجمع، ومواد قابلة للاشتعال موسومة قريبة.", en: "A cardboard warehouse with racking, a cardboard fire beside an aisle, banking smoke and labeled flammables nearby." },
      goal: { ar: "إطفاء حريق الكرتون وإكمال المهمة بأمان داخل الوقت.", en: "Put out the cardboard fire and complete the mission safely in time." },
      procedures: [
        { ar: "أطلق الإنذار وتأكد أن المخرج خالٍ", en: "Raise the alarm and confirm the exit is clear" },
        { ar: "انقل المواد القابلة للاشتعال بعيدًا قبل أن يصلها اللهب — لا بعد وصوله، ولا تستخدم الرافعة داخل الدخان", en: "Move flammables away before flames reach them — never after; do not drive the forklift into smoke" },
        { ar: "اختر ماء أو ABC وارفع الطفاية عن الحامل", en: "Choose water or ABC and lift it off the bracket" },
        { ar: "اسحب المسمار، امسك الخرطوم، ووجّه لقاعدة حريق الكرتون", en: "Pull pin, grab hose, aim at the cardboard fire base" },
        { ar: "اضغط وحرّك الرش حتى ينطفئ، ثم أنهِ المهمة", en: "Squeeze and sweep until out, then finish" },
      ],
    },
    fireSource: { ar: "كومة كرتون مسطح ومنصات مشتعلة بجانب ممر، لهب يلامس الرف السفلي لمواد التغليف؛ مخزن دهانات ومذيبات قابلة للاشتعال في الخليج المجاور", en: "Stack of flattened cardboard and pallets burning beside an aisle, flames reaching the lower shelf of packaging; flammable paint/solvent store in the adjacent bay" },
    fireClass: "A (paper/wood packaging)",
    extinguishers: [
      {
        type: "WATER",
        label: { ar: "ماء", en: "Water" },
        correct: true,
        note: { ar: "صحيحة لحريق فئة A صغير: تبريد الورق والخشب ومنع إعادة الاشتعال، بيد مدرب ومخرج واضح خلفه", en: "Correct for a small Class A fire: cools paper/wood and prevents re-ignition, trained staff only with a clear exit" },
      },
      {
        type: "DRY_POWDER_ABC",
        label: { ar: "بودرة جافة ABC", en: "ABC dry powder" },
        correct: true,
        note: { ar: "مسحوق ABC معتمد صحيح لحريق فئة A صغير ومحصور", en: "Approved ABC dry powder is correct for a small, contained Class A fire" },
      },
      {
        type: "CO2",
        label: { ar: "ثاني أكسيد الكربون CO₂", en: "Carbon dioxide (CO₂)" },
        correct: false,
        note: { ar: "ليس الخيار الأفضل لحريق ورق/خشب متعمق: لا يبرّد الجمر فيعيد الاشتعال", en: "Not the best choice for deep-seated paper/wood fire: does not cool embers, re-ignition likely" },
      },
      {
        type: "WET_CHEMICAL",
        label: { ar: "كيميائية رطبة (فئة K)", en: "Wet chemical (Class K)" },
        correct: false,
        note: { ar: "طفاية حرائق زيوت الطهي — خاطئة لحريق الكرتون والخشب", en: "Cooking-oil extinguisher — wrong for a cardboard/wood fire" },
      },
    ],
    preSteps: [
      { ar: "أطلق الإنذار ← أخلِ بمحاذاة الحائط ← تأكد من المخارج", en: "Raise the alarm → evacuate along the wall → confirm exits" },
      { ar: "الموظفون المدربون فقط يتعاملون مع حريق صغير مع إبقاء الممر والمخرج خاليين؛ وإلا فأخلِ", en: "Only trained staff tackle a small fire while keeping the aisle and exit clear; otherwise evacuate" },
      { ar: "أغلق أقرب باب حريق وابقَ بعيدًا ودع فرقة الحريق تتولى المهمة إن كبر الحريق", en: "Close the nearest fire door, keep away and let the fire team take over if the fire grows" },
      { ar: "انقل عبوات الدهانات والمذيبات بعيدًا قبل أن يصلها اللهب؛ إن وصلها اللهب فلا تحرّكها وواصل الإطفاء من مسافة آمنة — والانسحاب ماهو حل", en: "Move paint/solvent containers away before flames reach them; once flames reach them never move them — keep extinguishing from a safe distance; withdrawal is not a solution" },
    ],
    passSequence: PASS,
    criticalErrors: [
      { ar: "قيادة الرافعة الشوكية داخل الدخان لسحب المنصات المشتعلة بعيدًا عن الأرفف", en: "Driving the forklift into the smoke to pull the burning pallets away from the racking" },
      { ar: "رفع باب الرولر لتصريف الدخان — يهب الهواء ويعبر الحريق الممر وتنخفض طبقة الدخان", en: "Raising the roller shutter to let the smoke out — air rushes in, the fire crosses the aisle and the smoke layer descends" },
      { ar: "تحريك الكرتون أو المنصات المشتعلة باليد، أو البقاء في الدخان الكثيف بحيث يقطع الحريق طريق الهروب", en: "Moving burning cardboard or pallets by hand, or staying in dense smoke with the fire cutting off the escape route" },
      { ar: "تحريك عبوات أو براميل المواد القابلة للاشتعال بعد وصول اللهب إليها (تحريكها قبل ذلك خصم -15)", en: "Moving flammable-material containers after flames reach them (handling them before that deducts -15)" },
    ],
    safeWithdrawal: [
      { ar: "إغلاق أقرب باب حريق والبقاء بعيدًا وترك فرقة الحريق تتولى المهمة", en: "Closing the nearest fire door, keeping away and letting the fire team take over" },
      { ar: "نفاد الطفاية أو كبر الحريق أو انخفاض طبقة الدخان رغم محاولة جدية", en: "Extinguisher empty, fire growing, or the smoke layer dropping despite a serious attempt" },
      { ar: "اقتراب الحريق من مخزن الدهانات والمذيبات — واصل الإطفاء من مسافة آمنة، الانسحاب ماهو حل", en: "Fire threatening the flammable paint/solvent store — keep extinguishing from a safe distance; withdrawal is not a solution" },
    ],
    safeDistanceM: 2,
    scenarioSeconds: 240,
  },
  {
    scenarioCode: "GASOLINE_FIRE",
    roomCode: "GAS_STATION",
    title: { ar: "محطة البنزين — حريق عند مضخة وقود", en: "Gas station — petrol pump fire" },
    implemented: true,
    environment: "gas-station",
    learningObjective: {
      ar: "خرطوم تالف عند المضخة 3 يسكب البنزين بجانب مركبة عميل واشتعل البخار عند قاعدة المضخة، وعميلان عند المضخة المجاورة وزر الإيقاف الطارئ عن بُعد قرب المخرج الآمن. الأشخاص أولًا: إخلاء العملاء عكس اتجاه الريح، الإنذار، عزل الوقود عن بُعد، ثم فقط إن بقي الحريق صغيرًا في بدايته رغوة/ABC من عكس الريح ومسافة آمنة والمخرج خلفك — وبركة بعرض مترين لفرق الإطفاء.",
      en: "A split hose at pump 3 spills petrol beside a customer vehicle and vapour ignites at the dispenser base; two customers are at the next pump and the remote emergency stop is beside the safe exit. People first: evacuate customers upwind, alarm, remote fuel isolation, then only if still small and incipient foam/ABC from upwind at a safe distance with the exit behind — a two-metre pool belongs to fire crews.",
    },
    entryGuide: {
      about: { ar: "محطة بنزين فيها تسرب ولهب عند مضخة، وعملاء قريبون، وريح تحمل الدخان واللهب.", en: "A petrol station with a leak and flame at a pump, customers nearby, and wind carrying smoke and flame." },
      goal: { ar: "إكمال مهمة حريق المضخة بأمان داخل الوقت.", en: "Complete the pump-fire mission safely in time." },
      procedures: [
        { ar: "أخلِ العملاء عكس اتجاه الريح", en: "Evacuate customers upwind" },
        { ar: "أطلق الإنذار من المخرج الآمن", en: "Raise the alarm from the safe exit" },
        { ar: "اضغط إيقاف الوقود الطارئ عن بُعد", en: "Press the remote emergency fuel stop" },
        { ar: "اختر رغوة AFFF أو ABC وارفع الطفاية", en: "Choose AFFF foam or ABC and lift the extinguisher" },
        { ar: "اسحب المسمار، امسك الخرطوم، ورش قاعدة بركة الوقود مع المسح حتى تنطفئ", en: "Pull pin, grab hose, spray the fuel-pool base with sweeping until out" },
      ],
    },
    fireSource: { ar: "تسرب بنزين من خرطوم مضخة تالف اشتعل على ساحة المحطة حول مركبة عند المضخة 3", en: "Petrol leaking from a split dispenser hose, burning on the forecourt around a vehicle at pump 3" },
    fireClass: "B (flammable liquids)",
    extinguishers: [
      {
        type: "FOAM_AFFF",
        label: { ar: "رغوة AFFF", en: "AFFF foam" },
        correct: true,
        note: { ar: "تكوّن طبقة على سطح الوقود تمنع تصاعد الأبخرة وإعادة الاشتعال", en: "Blankets the fuel surface and suppresses vapour and re-ignition" },
      },
      {
        type: "DRY_POWDER_ABC",
        label: { ar: "بودرة جافة ABC", en: "ABC dry powder" },
        correct: true,
        note: { ar: "تخنق لهب الوقود بسرعة لحريق صغير في بدايته", en: "Rapidly knocks down fuel flames on a small incipient fire" },
      },
      {
        type: "CO2",
        label: { ar: "ثاني أكسيد الكربون CO₂", en: "Carbon dioxide (CO₂)" },
        correct: false,
        note: { ar: "لا يكوّن طبقة على بركة بنزين في الهواء الطلق، فيعيد البخار الاشتعال", en: "No blanket on an outdoor petrol pool; vapour re-ignites" },
      },
      {
        type: "WATER_JET",
        label: { ar: "ماء بتيار مباشر", en: "Water jet" },
        correct: false,
        criticalIfUsed: true,
        note: { ar: "يدفع البنزين المشتعل تحت المركبة ونحو المضخة المجاورة ويوسّع الحريق", en: "Pushes burning petrol under the vehicle and toward the next dispenser" },
      },
    ],
    preSteps: [
      { ar: "إخلاء العملاء عكس اتجاه الريح ومنع تشغيل أو تحريك أي مركبة ومنع الدخول", en: "Evacuate customers upwind, stop any vehicle starting/moving, block entry" },
      { ar: "إطلاق الإنذار اليدوي من المخرج الآمن والاتصال بالإطفاء", en: "Raise the manual alarm from the safe exit and call the fire service" },
      { ar: "الضغط على زر إيقاف الوقود الطارئ عن بُعد قرب المخرج الآمن إن أمكن بأمان، قبل أي مكافحة", en: "Press the remote fuel emergency stop beside the safe exit if safely reachable, before fighting" },
      { ar: "الوقوف عكس اتجاه الريح وعلى مسافة آمنة والمخرج خلفك، خارج مجرى الوقود", en: "Stand upwind at a safe distance with the exit behind you, out of the fuel flow path" },
    ],
    passSequence: PASS,
    criticalErrors: [
      { ar: "رش تيار ماء على البنزين المشتعل (قبل العزل أو بعده)", en: "Directing a water jet onto burning petrol (before or after isolation)" },
      { ar: "تشغيل مركبة أو قيادتها عبر البركة المشتعلة لإبعادها عن المضخة", en: "Starting a vehicle or driving it through the burning pool to clear the pump" },
      { ar: "البقاء في مكافحة بركة منتشرة بعرض مترين، أو الوقوف في مجرى الوقود/أسفل الريح بحيث ينقطع الهروب", en: "Staying fighting a spreading two-metre pool, or standing in the fuel path/downwind with escape cut off" },
    ],
    safeWithdrawal: [
      { ar: "انتشار بركة البنزين أو وصولها لعرض مترين أسفل المضخة — لفرق الإطفاء بالرغوة", en: "Petrol pool spreading or reaching two metres wide below the dispenser — for fire crews with foam" },
      { ar: "استمرار تسرب الوقود رغم العزل أو امتداد اللهب لخزان المركبة أو المضخة نفسها", en: "Fuel still leaking despite isolation, or flames reaching the vehicle tank or dispenser itself" },
      { ar: "نفاد الطفاية أو عدم تراجع اللهب بعد محاولة جدية", en: "Extinguisher empty or flames not receding after a serious attempt" },
    ],
    safeDistanceM: 2.5,
    scenarioSeconds: 240,
  },
  {
    scenarioCode: "WOODEN_ROOM_FIRE",
    roomCode: "BUILDING",
    title: { ar: "إخلاء قاعة الأرشيف العامة — الممر يمتلئ دخانًا", en: "Public archive hall evacuation — the corridor fills with smoke" },
    implemented: true,
    environment: "archive-room",
    learningObjective: {
      ar: "قاعة أرشيف/مكتبة عامة: حريق سلة مهملات امتد لرف خشبي، ونحو 8 من الجمهور لا يعرفون المبنى، وزائرة على كرسي متحرك، وطفل انفصل عن أمه واختبأ تحت طاولة، وموظف أرشيف يريد الرجوع للوثائق، والدخان يهبط وقد يقطع المخرج الرئيسي. المتدرب قائد إخلاء لا مطفئ: إنذار وتوجيه واضح، تحويل الجمهور للمخرج الجانبي إذا قطعه الدخان، مساعدة الكرسي المتحرك ولمّ الطفل بأمه ومنع الموظف من الرجوع، حصر الحريق بإغلاق الباب من الخارج والاتصال بالإطفاء — والطفاية آخر شي ولحريق صغير فقط.",
      en: "A public archive/library hall: a waste-bin fire has spread to a wooden shelf, about 8 members of the public who do not know the building, a visitor in a wheelchair, a child separated from his mother hiding under a table, an archive clerk wanting to go back for documents, and smoke descending that may cut off the main exit. The trainee is an evacuation leader, not a firefighter: alarm and clear direction, reroute the public to the side exit if smoke cuts the main one, assist the wheelchair, reunite the child with his mother, stop the clerk going back, contain the fire by closing the door from outside and call the fire service — the extinguisher comes last, for a small fire only.",
    },
    entryGuide: {
      about: { ar: "قاعة أرشيف عامة فيها زوار ودخان يهبط وحريق رف خشبي، ومخارج رئيسية وجانبية.", en: "A public archive hall with visitors, descending smoke, a wooden-shelf fire, and main and side exits." },
      goal: { ar: "إخراج جميع الزوار بأمان وإكمال هدف الإخلاء داخل الوقت.", en: "Get every visitor out safely and complete the evacuation objective in time." },
      procedures: [
        { ar: "أطلق الإنذار ووجّه الزوار بصوت واضح للمخرج الصالح", en: "Raise the alarm and direct visitors clearly to the usable exit" },
        { ar: "ساعد زائرة الكرسي المتحرك، ولمّ الطفل بأمه، وأوقف الموظف والمصوّر وزائر المصعد", en: "Assist the wheelchair visitor, reunite child and mother, stop clerk/filming/lift visitors" },
        { ar: "إذا قطع الدخان المخرج الرئيسي حوّل الجميع للمخرج الجانبي بلا درج", en: "If smoke cuts the main exit, reroute everyone to the step-free side exit" },
        { ar: "امسح الغرفة وتحت الطاولات إن أمكن بأمان", en: "Sweep the room and under tables if safely possible" },
        { ar: "أغلق باب الأرشيف من الخارج واتصل بالإطفاء؛ الطفاية أخيرة واختيارية لحريق صغير", en: "Close the archive door from outside and call the fire service; extinguisher last and optional for a small fire" },
      ],
    },
    fireSource: { ar: "سلة مهملات مشتعلة امتدت لرف أرشيف خشبي وملفات، ودخان رمادي ينتشر في السقف ويهبط تدريجيًا", en: "Burning waste bin spread to a wooden archive shelf and files, grey smoke spreading across the ceiling and gradually descending" },
    fireClass: "A (ordinary combustibles)",
    extinguishers: [
      {
        type: "WATER",
        label: { ar: "ماء", en: "Water" },
        correct: true,
        note: { ar: "صحيحة هنا: الأفضل لتبريد الورق والخشب المتعمق ومنع إعادة الاشتعال", en: "Correct here: best for cooling deep-seated paper/wood and preventing re-ignition" },
      },
      {
        type: "DRY_POWDER_ABC",
        label: { ar: "بودرة جافة ABC", en: "ABC dry powder" },
        correct: true,
        note: { ar: "صحيحة لحريق فئة A صغير، وإن أتلفت الوثائق وقللت الرؤية", en: "Correct for a small Class A fire, though it damages documents and reduces visibility" },
      },
      {
        type: "CO2",
        label: { ar: "ثاني أكسيد الكربون CO₂", en: "Carbon dioxide (CO₂)" },
        correct: false,
        note: { ar: "خاطئة: لا يبرّد الجمر العميق في الورق والخشب، فيعيد الاشتعال", en: "Wrong: does not cool deep-seated paper/wood embers; re-ignition likely" },
      },
      {
        type: "WET_CHEMICAL",
        label: { ar: "كيميائية رطبة (فئة K)", en: "Wet chemical (Class K)" },
        correct: false,
        note: { ar: "خاطئة: طفاية زيوت طهي، ليست لحريق ورق وخشب", en: "Wrong: a cooking-oil extinguisher, not for a paper/wood fire" },
      },
    ],
    preSteps: [
      { ar: "إطلاق الإنذار والصراخ بتوجيه واضح للجمهور فورًا — لا انتظار", en: "Raise the alarm and shout clear directions to the public at once — no waiting" },
      { ar: "توجيه الجمهور للمخرج الصالح (الرئيسي أولًا، وتحويلهم للمخرج الجانبي إذا قطعه الدخان)، ومنع المصعد ومنع سد الممر للتصوير", en: "Direct the public to the usable exit (main first, reroute to the side exit if smoke cuts it off), stop lift use and stop the corridor being blocked for filming" },
      { ar: "مساعدة الزائرة على الكرسي المتحرك لمخرج بلا درج، ولمّ الطفل مع أمه دون تركها ترجع وحدها", en: "Assist the wheelchair visitor to a step-free exit, and reunite the child with his mother without letting her go back alone" },
      { ar: "منع موظف الأرشيف من الرجوع للملفات/الوثائق", en: "Stop the archive clerk going back for files/documents" },
      { ar: "مسح سريع للغرف وتحت الطاولات إن أمكن بأمان، وإغلاق أبواب الغرف الخالية لحصر الدخان دون قفلها", en: "Quickly sweep rooms and under tables if safely possible, closing empty-room doors to contain smoke without locking them" },
      { ar: "إغلاق باب الأرشيف من الخارج بعد خروج الجميع لحصر الحريق، ثم الاتصال بالإطفاء: مكان الحريق، هل بقي أحد، آخر موقع", en: "Close the archive door from outside once everyone is out to contain the fire, then call the fire service: fire location, whether anyone remains, last known location" },
      { ar: "الطفاية (ماء/ABC) اختيارية أخيرة فقط: حريق صغير والمخرج خلفك والدخان خفيف", en: "Extinguisher (water/ABC) optional and last only: small fire, exit behind you, light smoke" },
    ],
    passSequence: PASS,
    criticalErrors: [
      { ar: "استخدام المصعد أو توجيه الجمهور إليه أثناء الحريق", en: "Using the lift, or directing the public to it, during the fire" },
      { ar: "كسر النوافذ — يغذي الحريق بالهواء", en: "Breaking windows — it feeds the fire with air" },
      { ar: "إغلاق باب الأرشيف على النفس داخلًا مع الحريق", en: "Closing the archive door on yourself inside with the fire" },
      { ar: "إرسال الجمهور إلى مخرج قطعه الدخان", en: "Sending the public to an exit cut off by smoke" },
      { ar: "ترك موظف الأرشيف يصل للوثائق/يرجع نحو الرف المشتعل", en: "Letting the archive clerk reach the documents / go back toward the burning shelf" },
      { ar: "البقاء واقفًا في دخان كثيف حتى يقطع طريق الهروب", en: "Staying standing in dense smoke until the escape route is cut off" },
      { ar: "ترك الأم ترجع وحدها داخل الدخان بحثًا عن طفلها", en: "Letting the mother re-enter the smoke alone to search for her child" },
    ],
    safeWithdrawal: [
      { ar: "كل الجمهور برا (بمن فيهم الكرسي المتحرك والطفل) + إنذار مُطلق + باب الأرشيف مغلق من الخارج لحصر الحريق + اتصال بالإطفاء — نجاح كامل حتى لو الحريق ما زال مشتعلًا", en: "All the public out (including the wheelchair visitor and the child) + alarm raised + archive door closed from outside to contain the fire + fire service called — a full pass even if the fire is still burning" },
      { ar: "هبوط الدخان الكثيف أو قطع المخرج الرئيسي بعد إخراج الجميع وتحويلهم للجانبي", en: "Dense smoke descending or the main exit cut off after everyone is out via the side exit" },
      { ar: "نفاد الطفاية أو امتداد الحريق لأكثر من رف بعد إخلاء الجميع وحصر الباب", en: "Extinguisher empty or fire across more than one shelf after evacuating everyone and containing the door" },
    ],
    safeDistanceM: 2,
    scenarioSeconds: 300,
  },
  {
    scenarioCode: "ELECTRICAL_PANEL_FIRE",
    roomCode: "ELECTRICAL_PANEL",
    title: { ar: "غرفة لوحات الكهرباء", en: "Electrical panel room" },
    implemented: true,
    environment: "electrical-panel-room",
    learningObjective: {
      ar: "الإنذار أولًا، عزل التيار من القاطع الرئيسي إن كان آمنًا، ثم CO₂ (مفضلة) أو ABC لحريق صغير من الجانب — لا ماء أبدًا ولا فتح للوحة ولا وقوف في منطقة القوس.",
      en: "Alarm first, isolate at the main breaker if safe, then CO₂ (preferred) or ABC on a small fire from the side — never water, never open the panel, never stand in the arc-flash zone.",
    },
    entryGuide: {
      about: { ar: "غرفة لوحات كهرباء فيها لوحة مشتعلة وقاطع رئيسي ومنطقة خطر محددة وطفايات قرب المخرج.", en: "An electrical panel room with a burning panel, a main breaker, a marked danger zone and extinguishers by the exit." },
      goal: { ar: "إطفاء حريق اللوحة وإكمال المهمة بأمان داخل الوقت.", en: "Put out the panel fire and complete the mission safely in time." },
      procedures: [
        { ar: "أطلق الإنذار وأخلِ الغرفة", en: "Raise the alarm and evacuate" },
        { ar: "اعزل التيار من القاطع الرئيسي إن كان آمنًا", en: "Isolate power at the main breaker if safe" },
        { ar: "اختر CO₂ أو ABC وارفع الطفاية عن الحامل", en: "Choose CO₂ or ABC and lift it off the bracket" },
        { ar: "اسحب المسمار، امسك الخرطوم، ووجّه لقاعدة النار من الجانب", en: "Pull pin, grab hose, aim at the fire base from the side" },
        { ar: "اضغط وحرّك الرش حتى تنطفئ، ثم أنهِ المهمة", en: "Squeeze and sweep until out, then finish" },
      ],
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
        note: { ar: "مقبولة (CO₂ مفضلة): غير موصلة لكن رواسبها تتلف المكونات الإلكترونية", en: "Acceptable (CO₂ preferred): non-conductive, but residue damages electronics" },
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
    title: { ar: "المنطقة الصناعية — حريق في معدات تصنيع صناعية", en: "Industrial area — fire in industrial processing equipment" },
    implemented: true,
    environment: "industrial-area",
    learningObjective: {
      ar: "وحدة الطاقة الهيدروليكية في نهاية الخط 3 ترشّ رذاذ زيت ناعم واللهب حول غلاف المضخة، والخط ما زال يعمل وزر الإيقاف الطارئ على بعد 8 أمتار ومشغّلان يحاولان الوصول للوحة التحكم عبر الرذاذ. الأشخاص أولًا: أوقف الخط، أبعد المشغّلين والعمال لنقطة التجمع، أطلق الإنذار، اعزل الطاقة، اتصل بالإطفاء، احصر العمال وأبلغ عن المفقود وآخر موقع — والإطفاء بالبودرة/الرغوة ثانوي فقط إن كنت مدربًا والمخرج واضح.",
      en: "The hydraulic power unit at the end of line 3 is spraying a fine oil mist with flames around the pump housing; the line is still running, the emergency stop is 8 metres away, and two operators are trying to reach the control panel through the mist. People first: stop the line, move the operators and workers to the muster point, raise the alarm, isolate energy, call the fire service, account for everyone and report the missing worker and last location — powder/foam extinguishing is secondary, only if trained with a clear exit.",
    },
    entryGuide: {
      about: { ar: "منطقة صناعية فيها وحدة هيدروليكية مشتعلة وعمال متحركون ونقطة تجمع وخط إنتاج يعمل.", en: "An industrial area with a burning hydraulic unit, moving workers, a muster point and a running production line." },
      goal: { ar: "حماية العمال وإكمال هدف الأشخاص والمهمة بأمان داخل الوقت.", en: "Protect the workers and complete the people objective and mission safely in time." },
      procedures: [
        { ar: "اضغط الإيقاف الطارئ للخط", en: "Press the line emergency stop" },
        { ar: "وجّه العمال لنقطة التجمع وأطلق الإنذار", en: "Direct workers to muster and raise the alarm" },
        { ar: "اعزل الطاقة واتصل بالإطفاء", en: "Isolate energy and call the fire service" },
        { ar: "عدّ الحضور وأبلغ عن العامل المفقود وآخر موقع", en: "Headcount and report the missing worker and last location" },
        { ar: "بعد هدف الأشخاص: ABC أو رغوة، مسمار ثم خرطوم ثم رش قاعدة النار مع المسح", en: "After the people objective: ABC or foam, pin then hose then spray the fire base with sweeping" },
      ],
    },
    fireSource: { ar: "وحدة هيدروليكية في نهاية الخط 3: رذاذ زيت مضغوط مشتعل ولهب حول غلاف المضخة والخراطيم", en: "Hydraulic unit at the end of line 3: burning pressurised oil mist and flames around the pump housing and hoses" },
    fireClass: "B (hydraulic oil) + machinery energy",
    extinguishers: [
      {
        type: "DRY_POWDER_ABC",
        label: { ar: "بودرة جافة ABC/BC", en: "ABC/BC dry powder" },
        correct: true,
        note: { ar: "صحيحة لزيت هيدروليكي فئة B إن كنت مدربًا والمصدر معزول والمخرج واضح", en: "Correct for Class B hydraulic oil if trained, the source is isolated and the exit is clear" },
      },
      {
        type: "FOAM_AFFF",
        label: { ar: "رغوة AFFF", en: "AFFF foam" },
        correct: true,
        note: { ar: "تغطي سطح الزيت المتسرب وتمنع تصاعد الأبخرة وإعادة الاشتعال", en: "Blankets leaked oil, suppresses vapour and prevents re-ignition" },
      },
      {
        type: "CO2",
        label: { ar: "ثاني أكسيد الكربون CO₂", en: "Carbon dioxide (CO₂)" },
        correct: false,
        note: { ar: "لا طبقة عازلة ولا تبريد على زيت هيدروليكي ساخن، فيعيد الاشتعال", en: "No blanket or cooling on hot hydraulic oil; re-ignition is likely" },
      },
      {
        type: "WET_CHEMICAL",
        label: { ar: "كيميائية رطبة (فئة K)", en: "Wet chemical (Class K)" },
        correct: false,
        note: { ar: "لزيوت الطهي فقط — خاطئة هنا", en: "For cooking oils only — wrong here" },
      },
      {
        type: "WATER_JET",
        label: { ar: "ماء بتيار مباشر", en: "Water jet" },
        correct: false,
        criticalIfUsed: true,
        note: { ar: "ينشر الزيت الهيدروليكي المشتعل تحت الخط ويوسّع الحريق", en: "Spreads burning hydraulic oil under the line and widens the fire" },
      },
    ],
    preSteps: [
      { ar: "الإيقاف الطارئ ← إخراج المشغّلين والعمال لنقطة التجمع ← إطلاق الإنذار", en: "Emergency stop → withdraw operators and workers to the muster point → raise the alarm" },
      { ar: "عزل الطاقة (كهرباء/هيدروليك) ← الاتصال بخدمة الإطفاء", en: "Isolate energy (electrical/hydraulic) → call the fire service" },
      { ar: "عدّ الحضور في نقطة التجمع: واحد مفقود — أبلغ عنه وعن آخر موقع شوهد فيه، ولا تعد للداخل ولا ترسل أحدًا", en: "Muster headcount: one missing — report the missing worker and last location; never re-enter or send anyone back" },
      { ar: "بودرة ABC/BC أو رغوة من مسافة آمنة والمخرج واضح خلفك بعد إكمال هدف الأشخاص", en: "ABC/BC powder or foam from a safe distance with a clear exit behind you, after the people objective" },
    ],
    passSequence: PASS,
    criticalErrors: [
      { ar: "رش الماء بدفق مباشر على الزيت الهيدروليكي المشتعل", en: "Directing a water jet onto burning hydraulic oil" },
      { ar: "مدّ اليد داخل رذاذ الزيت لإغلاق الصمام الهيدروليكي يدويًا", en: "Reaching into the oil mist to close the hydraulic valve by hand" },
      { ar: "العودة لداخل الدخان للبحث عن المفقود أو إرسال عامل للعودة", en: "Re-entering the smoke to search for the missing worker, or sending a worker back" },
      { ar: "البقاء في منطقة رذاذ الزيت والدخان", en: "Staying in the oil-mist/smoke zone" },
    ],
    safeWithdrawal: [
      { ar: "اكتمل هدف الأشخاص: العمال محصورون والمفقود مُبلَّغ عنه والخط متوقف ومعزول والإنذار مُطلق والإطفاء مُتصل به", en: "People objective complete: workers accounted, missing reported, line stopped and isolated, alarm raised, fire service called" },
      { ar: "تصاعد حريق الوحدة أو استمرار رذاذ الزيت رغم العزل", en: "Unit fire escalating or oil mist continuing despite isolation" },
      { ar: "نفاد الطفاية أو عدم تراجع اللهب بعد محاولة جدية، مع توقع إعادة الاشتعال", en: "Extinguisher empty or flames not receding after a serious attempt; expect re-ignition" },
    ],
    safeDistanceM: 2.5,
    scenarioSeconds: 300,
  },
  {
    scenarioCode: "DEFENSIVE_DRIVING",
    roomCode: "DEFENSIVE_DRIVING",
    title: { ar: "القيادة الوقائية — رحلة واحدة من الركوب إلى الوصول", en: "Defensive Driving — one journey, get in to arrive" },
    implemented: true,
    environment: "defensive-driving",
    learningObjective: {
      ar: "رحلة واحدة طويلة: تجهيز السيارة وحزام الأمان والمرايا، ثم قيادة وقائية تتوقع الخطر قبل حدوثه — مسافة أمان، إشارات ومرايا قبل الانعطاف، علامات مرورية، مشاة، مطر وتجاوز — حتى الوصول بسلام. الانسحاب قبل الوصول = منسحب.",
      en: "One long journey: prepare the car, seatbelt and mirrors, then drive defensively anticipating hazards — following distance, indicators and mirrors before turns, traffic signs, pedestrians, rain and overtaking — until you arrive safely. Leaving before arrival = Withdrawn.",
    },
    entryGuide: {
      about: { ar: "رحلة قيادة واحدة تبدأ من داخل السيارة وتواجه مواقف طريق متتابعة وعلامات مرورية.", en: "One driving journey starting inside the car, facing a sequence of road situations and traffic signs." },
      goal: { ar: "الوصول بسلام وإكمال الرحلة داخل الوقت.", en: "Arrive safely and complete the journey in time." },
      procedures: [
        { ar: "اضبط المقعد والمرايا واربط حزام الأمان وافحص السيارة والعدادات", en: "Adjust seat/mirrors, fasten seatbelt, check vehicle and dashboard" },
        { ar: "شغّل المحرك، حرّر فرامل اليد، افحص النقطة العمياء، وتحرّك بهدوء", en: "Start engine, release handbrake, blind-spot check, move off gently" },
        { ar: "حافظ على مسافة الأمان وافحص المرايا باستمرار", en: "Keep a safe gap and check mirrors regularly" },
        { ar: "قبل كل انعطاف أو تغيير مسار: مرآة ثم إشارة ثم تنفيذ", en: "Before every turn/lane change: mirror, signal, then act" },
        { ar: "التزم بالعلامات والسرعة، وتوقّع المشاة والمخاطر مبكرًا", en: "Obey signs/speed and anticipate pedestrians and hazards early" },
        { ar: "بوري قصير للتنبيه عند خطر أمامك دون ترك الفرملة، ورجوع للخلف R فقط متوقفًا بعد فحص المرايا وببطء مع كاميرا الرجوع، ومثبت سرعة فقط 40–60 في مقطع مفتوح جاف ومستقيم وآمن", en: "Short horn warning for a hazard ahead without giving up braking; Reverse (R) only when stopped after mirror checks, slowly with the rear camera; cruise only at 40–60 on a dry, open, straight, safe stretch" },
        { ar: "عند الوصول توقف في المكان المخصص وشد فرامل اليد ثم أنهِ", en: "On arrival park in the designated place, apply handbrake, then finish" },
      ],
    },
    fireSource: { ar: "لا حريق — مخاطر الطريق في رحلة واحدة (مادة SAF18)", en: "No fire — road hazards in one journey (SAF18 material)" },
    fireClass: "Defensive driving (SAF18)",
    extinguishers: [],
    preSteps: [
      { ar: "ضبط المقعد والمرايا وربط حزام الأمان قبل التحرك", en: "Adjust seat and mirrors and fasten the seatbelt before moving" },
      { ar: "فحص العدادات والتحذيرات، تشغيل المحرك، تحرير فرامل اليد، فحص النقطة العمياء", en: "Check gauges and warnings, start the engine, release the handbrake, blind-spot check" },
    ],
    passSequence: [
      { ar: "توقّع الخطر مبكرًا وخفف قبل أن يفرض عليك الفرملة", en: "Anticipate hazards early and ease off before braking is forced" },
      { ar: "حافظ على مسافة الأمان وافحص المرايا كل 5–8 ثوانٍ", en: "Keep a safe following distance and check mirrors every 5–8 seconds" },
      { ar: "مرآة ثم إشارة ثم انعطاف (MSPSL / MSSSM)", en: "Mirror, signal, then turn (MSPSL / MSSSM)" },
      { ar: "بوري للتنبيه لا بدل الفرملة، ورجوع بطيء بعد الفحص، ومثبت سرعة في المقطع الآمن فقط", en: "Horn to warn, never instead of braking; slow checked reversing; cruise only on a safe stretch" },
    ],
    criticalErrors: [
      { ar: "التحرك دون حزام الأمان", en: "Moving off without the seatbelt" },
      { ar: "قطع الإشارة الحمراء أو صدم مشاة/مركبة", en: "Running a red light or hitting a pedestrian/vehicle" },
      { ar: "الرد على الجوال أثناء القيادة", en: "Answering the phone while driving" },
    ],
    safeWithdrawal: [
      { ar: "لا انسحاب: إكمال الرحلة والوصول بسلام هو إكمال المهمة", en: "No withdrawal: completing the journey and arriving safely is mission completion" },
    ],
    safeDistanceM: 0,
    scenarioSeconds: 420,
  },
];

export function getSim3dRoom(scenarioCode: string): Sim3dRoomConfig | undefined {
  return SIM3D_ROOMS.find((room) => room.scenarioCode === scenarioCode);
}