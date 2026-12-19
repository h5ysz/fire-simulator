// GCC LAB — fire-book question bank (SAF02 «أساسيات مكافحة الحرائق»)
// =====================================================================
// 38 bilingual questions extracted from Yaser's course book
// (11._Basic_Firefighting__1__compressed.pdf, Saudi Electricity
// Company 2020, 84 pages) and approved by him for the question bank.
// Each question: 5 points, mapped to its simulator room(s), with the
// source page in the book. Images, where attached, are clean
// diagram/photo crops only — labels on the object itself are kept;
// only surrounding curriculum explanation text is removed (Yaser correction 2026-12-19). "ALL" = general / every fire room
// (never the Defensive Driving course). Import is idempotent: ids
// are stable (fire-book-01…38) and the kitchen settings bank merge
// (see db-migrate) adds only ids that are not already present.

import type { Sim3dQuestion } from "./sim3d-questions";

export const FIRE_ROOM_CODES = [
  "KITCHEN_OIL_FIRE",
  "ELECTRICAL_PANEL_FIRE",
  "ELECTRICAL_TRANSFORMER_FIRE",
  "WAREHOUSE_FIRE",
  "GASOLINE_FIRE",
  "INDUSTRIAL_EQUIPMENT_FIRE",
  "WOODEN_ROOM_FIRE",
] as const;

export interface FireBookQuestion extends Sim3dQuestion {
  /** Scenario codes this question belongs to (all fire rooms if general). */
  rooms: string[];
  /** Source page in the SAF02 book. */
  sourcePage: number;
}

const K = "KITCHEN_OIL_FIRE";
const P = "ELECTRICAL_PANEL_FIRE";
const T = "ELECTRICAL_TRANSFORMER_FIRE";
const W = "WAREHOUSE_FIRE";
const G = "GASOLINE_FIRE";
const I = "INDUSTRIAL_EQUIPMENT_FIRE";
const A = "WOODEN_ROOM_FIRE";
const ALL: string[] = [...FIRE_ROOM_CODES];

function q(
  n: number,
  rooms: string[],
  sourcePage: number,
  image: string | null,
  textAr: string,
  textEn: string,
  correctIndex: number,
  optionsAr: string[],
  optionsEn: string[],
): FireBookQuestion {
  return {
    id: `fire-book-${String(n).padStart(2, "0")}`,
    rooms,
    sourcePage,
    textAr,
    textEn,
    options: optionsAr.map((ar, i) => ({ id: "abcd"[i], ar, en: optionsEn[i] })),
    correctId: "abcd"[correctIndex],
    points: 5,
    imageUrl: image ? `/fire-book/${image}` : null,
  };
}

export const FIRE_BOOK_QUESTIONS: FireBookQuestion[] = [
  q(1, ALL, 14, null, "ما العناصر الأربعة اللازمة لحدوث الحريق واستمراره؟", "What are the four elements required for a fire to start and continue?", 1,
    ["الوقود، الماء، الضوء، الضغط", "الوقود، الأكسجين، الحرارة، التفاعل الكيميائي المتسلسل", "الأكسجين، الدخان، الرماد، اللهب", "الحرارة، الوقود، الدخان، السناج"],
    ["Fuel, water, light, pressure", "Fuel, oxygen, heat, chemical chain reaction", "Oxygen, smoke, ash, flame", "Heat, fuel, smoke, soot"]),
  q(2, ALL, 16, null, "في أي مرحلة لا يُشاهد الدخان أو اللهب ولا يُحس بالحرارة وتستجيب كواشف التأين؟", "In which stage are smoke, flame and heat not yet noticeable while ionization detectors respond?", 2,
    ["مرحلة الحرارة", "مرحلة اللهب", "المرحلة الابتدائية", "المرحلة الدخانية"],
    ["Heat stage", "Flame stage", "Preliminary stage", "Smoking stage"]),
  q(3, [A, K], 17, null, "كيف تمتد النار من أسفل إلى أعلى؟", "How does fire spread upward?", 1,
    ["بالإشعاع فقط", "باللهب والشرر وانتقال الغازات والأبخرة والهواء الحار", "بالتلامس المباشر فقط", "بانخفاض الحرارة"],
    ["By radiation only", "By flame, sparks, and moving hot gases, vapours and air", "By direct contact only", "By temperature drop"]),
  q(4, [P], 19, null, "ما الخطر الرئيسي من عيوب التوصيلات الكهربائية؟", "What is the main danger of faulty electrical connections?", 1,
    ["انخفاض الاستهلاك", "شرارة تفريغ قرب مواد سهلة الاشتعال", "زيادة التهوية", "تبريد الأسطح"],
    ["Lower consumption", "A discharge spark near flammable materials", "More ventilation", "Cooling surfaces"]),
  q(5, [I], 20, null, "ما نظام الوقاية من حرائق الاحتكاك؟", "How are friction fires prevented?", 2,
    ["زيادة سرعة المعدات", "إيقاف التفتيش", "صيانة وقائية وتفتيش", "ترك المخلفات قرب المعدات"],
    ["Running equipment faster", "Stopping inspection", "Preventive maintenance and inspection", "Leaving waste near equipment"]),
  q(6, [W], 21, null, "أي إجراء من إجراءات التخزين الجيد؟", "Which is a good storage practice?", 1,
    ["تقريب المواد القابلة للاشتعال", "ترك مسافات مناسبة بين المواد المخزونة", "تراكم المخلفات", "التدخين قرب المواد"],
    ["Storing flammables close together", "Leaving suitable distances between stored materials", "Letting waste accumulate", "Smoking near the materials"]),
  q(7, [G], 23, null, "ما الإجراء الصحيح قبل تموين السيارة؟", "What is the correct action before refuelling a car?", 1,
    ["إبقاء المحرك يعمل", "إيقاف المحرك قبل التموين", "ثني الخرطوم", "ترك الغطاء مفتوحًا بعد التعبئة"],
    ["Keep the engine running", "Stop the engine before refuelling", "Bend the hose", "Leave the cap open after filling"]),
  q(8, [W, A], 26, "clean-class-a-fire.jpg", "حرائق الخشب والورق والأقمشة: أي مجموعة ومادتا إطفائها في الكتاب؟", "Wood, paper and fabric fires: which class, and which two agents does the book give?", 2,
    ["B — رغوة ومساحيق", "C — CO2 ومساحيق", "A — ماء ورغوة", "D — بودرة خاصة"],
    ["B — foam and powders", "C — CO2 and powders", "A — water and foam", "D — special powder"]),
  q(9, [G, I, T, W, K], 26, null, "ما مواد إطفاء حرائق السوائل القابلة للاشتعال B في الكتاب؟", "What are the Class B flammable-liquid extinguishing agents in the book?", 1,
    ["الماء فقط", "الرغوة والمساحيق الكيميائية الجافة", "البطانية فقط", "رمل مبلل"],
    ["Water only", "Foam and dry chemical powders", "Blanket only", "Wet sand"]),
  q(10, [T, P], 27, null, "أي مثال ينتمي لحرائق C؟", "Which example belongs to Class C fires?", 2,
    ["ورق وأقمشة", "بنزين وزيوت", "محول أو قاطع متصل بالكهرباء", "زيوت مطبخ"],
    ["Paper and fabric", "Petrol and oils", "An energized transformer or breaker", "Kitchen oils"]),
  q(11, [K], 28, null, "بماذا تختص حرائق K؟", "What do Class K fires involve?", 1,
    ["معادن خفيفة", "زيوت ودهون الطهي في المطابخ", "معدات كهربائية", "خشب وورق"],
    ["Light metals", "Cooking oils and fats in kitchens", "Electrical equipment", "Wood and paper"]),
  q(12, ALL, 28, null, "ما المقصود بخنق الحريق؟", "What does smothering a fire mean?", 2,
    ["إبعاد المواد عن اللهب", "تخفيض الحرارة بالماء", "منع وصول الأكسجين كالتغطية بالرغوة أو CO2", "زيادة الوقود"],
    ["Moving materials away from the flame", "Reducing heat with water", "Blocking oxygen, e.g. covering with foam or CO2", "Adding more fuel"]),
  q(13, ALL, 39, null, "ما المقصود بـ«التجويع» في نظرية الإطفاء؟", "What does “starvation” mean in extinguishing theory?", 0,
    ["فصل الجزء المشتعل عن غير المشتعل", "فصل الأكسجين", "تخفيض الحرارة", "منع جسيمات سلسلة التفاعل"],
    ["Separating the burning part from the unburned part", "Separating oxygen", "Reducing temperature", "Stopping chain-reaction particles"]),
  q(14, ALL, 39, null, "ما المواد الأربع لإخماد أي حريق في الكتاب؟", "What are the four extinguishing media in the book?", 0,
    ["الماء والرغوة والمسحوق الجاف وCO2", "الماء والرمل والبطانية والهالون", "الرغوة والبخار والتراب وCO2", "الماء والمسحوق والنيتروجين والرمل"],
    ["Water, foam, dry powder and CO2", "Water, sand, blanket and halon", "Foam, steam, soil and CO2", "Water, powder, nitrogen and sand"]),
  q(15, [W, A], 40, "clean-water-extinguishers.jpg", "عند التبريد بالماء أين يوجَّه الرذاذ الغزير؟", "When cooling with water, where is the heavy spray directed?", 0,
    ["قاعدة اللهب", "أعلى اللهب فقط", "بعيدًا عن المادة", "السقف فقط"],
    ["The base of the flame", "The top of the flame only", "Away from the material", "The ceiling only"]),
  q(16, [I], 41, null, "ما المقصود بـ«التخفيف» بالماء؟", "What does “dilution” with water mean?", 0,
    ["إضافة الماء لسوائل قابلة للامتزاج لتخفيف المادة القابلة للاشتعال", "بخار كثيف يقلل الأكسجين", "مستحلب مع سائل لا يذوب", "عامل تبليل للاختراق"],
    ["Adding water to miscible liquids to dilute the flammable material", "Dense steam reducing oxygen", "An emulsion with an immiscible liquid", "A wetting agent for penetration"]),
  q(17, [P, T], 42, null, "لماذا لا يُستخدم الماء في حرائق C الكهربائية؟", "Why is water not used on Class C electrical fires?", 0,
    ["موصل للتيار وقد يصعق القائم بالإطفاء", "يزيد الأكسجين", "يتحول لرغوة موصلة", "لا يبرّد المسامية"],
    ["It conducts electricity and may shock the firefighter", "It increases oxygen", "It turns into conductive foam", "It does not cool porous materials"]),
  q(18, [G], 43, "clean-foam-extinguishers.jpg", "ما التأثيرات الأربعة للرغوة؟", "What are foam's four effects?", 0,
    ["الحجب والعزل والتبريد والاستحالب", "التجويع والتهوية والتخفيف والتفاعل", "الحجب والتسخين والتبخير والانتشار", "العزل والتوصيل والتخفيف والتجويع"],
    ["Blanketing, insulating, cooling and emulsifying", "Starvation, ventilation, dilution and reaction", "Blanketing, heating, evaporation and spreading", "Insulating, conduction, dilution and starvation"]),
  q(19, [G, I], 43, "clean-foam-extinguishers.jpg", "كيف تُلقى الرغوة على سائل مشتعل؟", "How is foam applied to a burning liquid?", 0,
    ["أسرع من تكسّر فقاعاتها ودون توجيه مباشر للسطح", "ببطء متقطع", "بقوة لعمق السائل", "بعد رش الماء"],
    ["Faster than its bubbles break down, without aiming straight at the surface", "Slowly and intermittently", "Forcefully into the depth of the liquid", "After spraying water"]),
  q(20, [P, T], 45, null, "أي حالة لا تناسبها الرغوة؟", "Which situation is foam unsuitable for?", 0,
    ["الأجهزة والمعدات الكهربائية", "سوائل أقل كثافة من الماء", "تغطية تسرب", "عزل عن الإشعاع"],
    ["Electrical devices and equipment", "Liquids less dense than water", "Covering a spill", "Insulating from radiation"]),
  q(21, [G], 46, "clean-foam-extinguishers.jpg", "لماذا يُحظر الماء للتبريد بعد الرغوة؟", "Why is water for cooling prohibited after foam?", 0,
    ["حتى لا تتكسر الرغوة ويعود الاشتعال", "يحوّلها لمسحوق", "يمنع انسيابها", "يزيد كثافتها عن الوقود"],
    ["So the foam does not break and reignite", "It turns it into powder", "It stops it flowing", "It makes it denser than the fuel"]),
  q(22, [K, P], 49, null, "ما الاستخدام غير المنصوح به للمسحوق متعدد الأغراض ABC رغم صلاحيته لفئات A وB وC؟", "Multipurpose ABC powder covers classes A, B and C; which use is still not recommended?", 0,
    ["الشحوم والنسيج والأجهزة الكهربائية الحساسة لتلف الإلكترونيات", "حرائق A", "حرائق B", "حرائق C"],
    ["Grease, textiles and sensitive electrical equipment (electronics damage)", "Class A fires", "Class B fires", "Class C fires"]),
  q(23, [W, I, K], 50, null, "ما أفضل طريقة لرش المسحوق فوق سائل مشتعل؟", "What is the best way to apply powder over a burning liquid?", 0,
    ["تغطية كاملة بالكنس يمينًا ويسارًا من مركز الاشتعال", "رش متقطع على الأطراف", "أعلى اللهب", "إيقاف عند اختفاء اللهب"],
    ["Full sweeping coverage side to side from the centre of the fire", "Intermittent spraying on the edges", "At the top of the flame", "Stopping as soon as the flame vanishes"]),
  q(24, [P, T], 51, "clean-co2-extinguishers.jpg", "أي عبارة صحيحة عن CO2؟", "Which statement about CO2 is true?", 0,
    ["أثقل من الهواء مرة ونصف، غير موصل، يطفئ بالخنق", "أخف وموصل ويبرّد", "فعال لمعادن كالصوديوم", "يترك أثرًا ويُمنع بغرف الكهرباء"],
    ["1.5× heavier than air, non-conductive, extinguishes by smothering", "Lighter than air, conductive, cools", "Effective on metals like sodium", "Leaves residue and is banned in electrical rooms"]),
  q(25, ALL, 57, null, "ما الاستخدام الرئيسي للطفاية اليدوية؟", "What is the main use of a portable extinguisher?", 0,
    ["حرائق صغيرة في مراحلها الأولى", "حرائق كبيرة منتشرة", "بديل الأنظمة الثابتة", "تبريد المبنى بعد الحريق"],
    ["Small fires in their early stages", "Large spread fires", "A replacement for fixed systems", "Cooling the building after the fire"]),
  q(26, ALL, 57, null, "ما وظيفة مسمار الأمان؟", "What is the safety pin's function?", 0,
    ["تثبيت الذراع ومنع الانطلاق الخاطئ", "قياس الضغط", "الحمل", "التوجيه"],
    ["Securing the lever and preventing accidental discharge", "Measuring pressure", "Carrying", "Aiming"]),
  q(27, [P, T], 57, null, "أي طفاية بلا مقياس ضغط عادة وتُفحص بالوزن؟", "Which extinguisher usually has no pressure gauge and is checked by weight?", 2,
    ["الماء", "الرغوة", "CO2", "المسحوق الجاف"],
    ["Water", "Foam", "CO2", "Dry powder"]),
  q(28, [W, A], 58, "clean-water-extinguishers.jpg", "لأي حرائق تُستخدم طفاية الماء؟", "For which fires is a water extinguisher used?", 0,
    ["A مواد صلبة كالخشب والورق", "كهرباء", "سوائل", "غازات"],
    ["Class A solids such as wood and paper", "Electrical", "Liquids", "Gases"]),
  q(29, [G, I], 61, "clean-foam-extinguishers.jpg", "مبدأ طفاية الرغوة وفئتاها؟", "What is the foam extinguisher's principle and its two classes?", 1,
    ["تبريد، A", "خنق وتبريد، A وB", "خنق، B وC", "تبريد، كهرباء"],
    ["Cooling, A", "Smothering and cooling, A and B", "Smothering, B and C", "Cooling, electrical"]),
  q(30, [G], 61, "clean-foam-extinguishers.jpg", "مكافحة سائل مشتعل داخل خزان بالرغوة؟", "How is a burning liquid inside a tank fought with foam?", 1,
    ["مباشرة بقوة للسطح", "للجدار الداخلي فوق السائل لتنتشر", "أسفل السطح", "أعلى اللهب"],
    ["Directly and forcefully at the surface", "Onto the inner wall above the liquid so it spreads", "Below the surface", "At the top of the flame"]),
  q(31, [P, T], 63, "clean-co2-extinguishers.jpg", "مبدأ CO2 وفئتاه في الكتاب؟", "What is CO2's principle and its two classes in the book?", 2,
    ["تبريد A", "خنق وتبريد A,B", "خنق B,C", "تبريد مواد متجمرة"],
    ["Cooling, A", "Smothering and cooling, A and B", "Smothering, B and C", "Cooling deep-seated materials"]),
  q(32, [T, P], 65, "clean-co2-extinguishers.jpg", "أيٌّ من عيوب CO2؟", "Which is a disadvantage of CO2?", 3,
    ["رواسب", "موصل", "صدأ", "غير فعال خارجيًا مع الرياح"],
    ["Leaves residue", "Conductive", "Causes rust", "Ineffective outdoors in wind"]),
  q(33, [I, G, W, T, P], 65, null, "مسحوق BC العادي يُستخدم أساسًا في أي حرائق، بينما ABC متعدد الأغراض يضيف فئة A؟", "Ordinary BC powder is mainly for which fires, while multipurpose ABC adds Class A?", 1,
    ["مواد صلبة فقط", "سوائل وغازات وكهرباء", "أقمشة وورق فقط", "حرائق لا تناسبها الطفايات اليدوية"],
    ["Solids only", "Liquids, gases and electrical", "Fabric and paper only", "Fires unsuitable for portable extinguishers"]),
  q(34, [W, I, G, K], 66, null, "أيٌّ من عيوب المسحوق الجاف؟", "Which is a disadvantage of dry powder?", 2,
    ["لا يقضي على اللهب بسرعة", "موصل", "لا يبرّد وقد يتجدد الحريق", "يترك المنطقة نظيفة تمامًا"],
    ["Does not knock down flame quickly", "Conductive", "Does not cool, so the fire may reignite", "Leaves the area completely clean"]),
  q(35, ALL, 67, null, "ما ترتيب PASS الصحيح؟", "What is the correct PASS order?", 1,
    ["ضغط، سحب، تحريك، تصويب", "سحب المسمار، تصويب لقاعدة اللهب، ضغط، تحريك يمينًا ويسارًا", "تصويب للأعلى، سحب، ضغط، تحريك", "تحريك، ضغط، سحب، تصويب"],
    ["Squeeze, Pull, Sweep, Aim", "Pull the pin, Aim at the base, Squeeze, Sweep side to side", "Aim at the top, Pull, Squeeze, Sweep", "Sweep, Squeeze, Pull, Aim"]),
  q(36, ALL, 69, null, "أيٌّ من الأخطاء الشائعة؟", "Which is a common mistake?", 2,
    ["الريح خلفك تدفع اللهب بعيدًا عنك", "توجيه لقاعدة اللهب", "الريح في وجهك تدفع اللهب والدخان نحوك", "التأكد من الإخماد"],
    ["Fighting with the wind behind you", "Aiming at the base of the flame", "Wind in your face pushing flame and smoke toward you", "Confirming extinguishment"]),
  q(37, ALL, 69, null, "ما الحد الأدنى للمسافة المناسبة؟", "What is the minimum suitable distance?", 3,
    ["قدمان", "أربعة أقدام", "ستة أقدام", "ثمانية أقدام على الأقل"],
    ["2 feet", "4 feet", "6 feet", "At least 8 feet"]),
  q(38, [T, I], 74, null, "أي تطبيق لأنظمة الرغوة الثابتة في الكتاب؟", "Which is a fixed foam system application in the book?", 2,
    ["أرشيف ورقي", "مطابخ زيوت", "خزانات وغرف محولات كهرباء بالزيت", "لوحات جافة"],
    ["Paper archive", "Oil kitchens", "Fuel tanks and oil-filled transformer rooms", "Dry panel rooms"]),
];

/** Book questions mapped to a scenario room (empty for driving/unknown). */
export function fireBookQuestionsFor(scenarioCode?: string): FireBookQuestion[] {
  if (!scenarioCode) return [];
  return FIRE_BOOK_QUESTIONS.filter(
    (question) =>
      question.rooms.includes(scenarioCode) &&
      // Kitchen room bank already asks PASS (pass-order); do not ask twice.
      !(scenarioCode === "KITCHEN_OIL_FIRE" && question.id === "fire-book-35"),
  );
}

/** Plain Sim3dQuestion copies (rooms/source stripped) for a room bank. */
export function fireBookBankFor(scenarioCode?: string): Sim3dQuestion[] {
  return fireBookQuestionsFor(scenarioCode).map(({ rooms, sourcePage, ...rest }) => ({
    ...rest,
    group: rooms.length >= FIRE_ROOM_CODES.length ? "fire-general" : `fire:${rooms.join("+")}:${sourcePage <= 34 ? "causes" : sourcePage <= 52 ? "control" : "systems"}`,
    options: rest.options.map((option) => ({ ...option })),
  }));
}
