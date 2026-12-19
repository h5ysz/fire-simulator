// GCC LAB Fire Simulator — 3D practical-test scoring
// =====================================================================
// Pure, framework-free scoring over an event log emitted by the 3D
// simulator client. The same function can run in the browser for live
// feedback and later on the server to validate a submitted event log
// before the result is written into SimulationAttempt/SimulationResult.
// The client never decides pass/fail on its own in production: it sends
// the log, the server re-scores it with this module.
//
// Rubric (start at 100):
//   hose grabbed before pin removed ......... -10 (once)
//   squeeze before pin removed .............. -10 (once, no discharge)
//   squeeze before hose grabbed/aimed ....... -10 (once)
//   aiming at flame tops instead of base .... -5 each, capped -15
//   standing too close ...................... -5 each, capped -10
//   wasting agent away from the fire ........ -5 each, capped -10
//   no side-to-side sweeping ................ -5 (once)
//   heat source not isolated ................ -5 (once, kitchen-type rooms)
//   extinguisher empty, fire still burning .. -15 and automatic fail
//   fire not out within the scenario time ... automatic fail
// Pass requires the fire fully extinguished AND score >= 70.
//
// Electrical panel room (scenarioCode ELECTRICAL_PANEL_FIRE) adds:
//   alarm not raised ........................ -5 (fire out / withdrawn)
//   power not isolated ...................... -5 (fire out / withdrawn)
//   water discharged after isolation ........ -20 (wrong agent, ineffective)
//   water discharged on a LIVE panel ........ critical fail
//   pin pulled on water, then swapped ....... -5
//   standing in the marked arc-flash zone ... -5 each, capped -10
//     (sustained >2 s in the zone while live = critical, client-emitted)
//   opening/touching the live panel ......... critical fail
//   unjustified withdrawal (gave up) ........ -20 and automatic fail
//   correct withdrawal (agent empty, or a reasonable discharge attempt
//     against continuing arcing, or >=120 s) can PASS at >= 70 with the
//     fire still burning — stopping and evacuating is sometimes right.
//
// Electrical transformer yard (ELECTRICAL_TRANSFORMER_FIRE) shares the
// panel choice-room rules (alarm, isolation, CO2/ABC vs water, barrier/
// arc zone, touch, withdrawal) with transformer wording, plus:
//   CO2/ABC discharged before isolation ..... -10 (fire cannot be fully
//     extinguished while live; heavily reduced effect in the engine)
//   Isolation may come from the control room (detail CONTROL) or the
//   technician's local switch (detail TECHNICIAN) — emergency case,
//   both correct, no deduction either way, using both is free. But
//   notifying the control room is MANDATORY in all cases: requesting
//   isolation from control notifies inherently; after a local
//   technician isolation the trainee must still notify control via
//   the phone/radio point before fighting the fire.
//   fighting before notifying control ....... -10 once
//   (CONTROL_NOT_NOTIFIED; also applied at fire-out/withdrawal/
//   timeout if never notified — never double-counted, not critical)
//   water after isolation ................... -20 (spreads the oil pool)
//   water/foam on a LIVE transformer, crossing the safety barrier and
//   staying >2 s, or touching the live/burning transformer = critical.
// Warehouse (WAREHOUSE_FIRE) — Yaser's site scenario «حريق كرتون في
// مستودع تخزين»: flattened-cardboard stack burning beside the aisle,
// flames reaching the lower packaging shelf, smoke banking under the
// roof, forklift parked nearby with keys in, exit behind. Sequence:
// people first -> alarm -> evacuate along the wall -> confirm exits
// clear -> fire team called -> only trained staff tackle a small
// Class A fire with a clear exit behind. No electrical/charger hazard.
//   fighting (agent on fire) before alarm .. -10 once (alarm first)
//   alarm never raised ...................... -5 (fire out / withdrawn)
//   exit route never confirmed clear ........ -5 (fire out / withdrawn)
//   water or ABC on small Class A ........... correct (no deduction)
//   CO2 on deep-seated paper/wood ........... -10 once, weak/re-ignition
//   wet chemical (Class K) .................. -10 once, wrong class
//   entering the dense-smoke aisle zone ..... -5 each, capped -10
//     (staying >2.5 s = critical, client-emitted; fire between the
//     trainee and the exit cuts off escape)
//   driving the forklift into smoke to pull burning pallets,
//   raising the roller shutter to vent, or moving burning cartons
//   by hand ................................. critical fail
//   flammable-materials exposure (paint/solvent cans + drums in the
//   adjacent bay, Yaser's addition): delay lets the fire threaten then
//   reach them — escalation accelerates, withdrawal closing the fire
//   door becomes the correct call (justified from the threat point).
//   Trainer defaults (adjustable): handling the containers BEFORE
//   flames reach them -15 (not instant critical); spraying on after
//   flames reach them -15 then withdrawal is required — staying
//   fighting or handling them after that point is critical.
//   Extinguisher choice is unchanged while it is a Class A fire.
//   justified withdrawal (agent empty, or a discharge attempt and
//     >=40 s, or >=90 s as the smoke layer drops, or alarm + exit
//     confirmed and >=30 s then closing the fire door for the fire
//     team) can PASS at >= 70; early withdrawal without that fails.
// Gas station (GASOLINE_FIRE) — Yaser's site scenario «حريق عند مضخة
// وقود في محطة تعبئة»: split dispenser hose at pump 3 spilling petrol
// beside a customer vehicle, vapour ignited, low pool flame growing,
// two customers at the next pump, remote emergency stop beside the
// safe exit. Sequence: people first (evacuate customers upwind) ->
// alarm -> remote fuel shut-off/isolation -> only then, if the fire
// is still small, foam/ABC from upwind at a safe distance with the
// exit behind. Trainer defaults (adjustable):
//   fighting before alarm ................... -10 once
//   fighting before customers evacuated ..... -10 once
//   spraying before fuel isolation .......... -10 once (fire cannot
//     go fully out while fuel still feeds it)
//   alarm never raised / customers never evacuated upwind /
//   fuel never isolated ..................... -5 each (fire out/withdrawn)
//   foam AFFF or ABC on small Class B ....... correct
//   CO2 on outdoor fuel pool ................ -10 once (wind/pool,
//     no blanket, re-ignition)
//   water on fuel (before OR after isolation) critical fail
//   starting/moving a vehicle, driving through the pool, standing
//   in the pool/downwind zone >2 s .......... critical fail
//   delay lets the pool spread (~2 m): spraying on after that -15,
//     staying fighting = critical; withdrawal to the safe exit
//     (alarm + fuel isolated + people upwind, >=30 s, or pool
//     spreading/large, or empty/serious attempt) can PASS — a
//     two-metre pool fire belongs to fire crews with foam.
// Industrial area (INDUSTRIAL_EQUIPMENT_FIRE) — Yaser's site scenario
// «حريق في معدات تصنيع صناعية»: hydraulic power unit at the end of
// line 3 spraying a fine oil mist, flames around the pump housing,
// line still running, emergency stop 8 m away, two operators trying
// to reach the control panel through the mist. The heart of this room
// is PEOPLE: direct the workers (one pushing through the mist, one
// frozen, one returning for belongings, others evacuate on alarm),
// muster + headcount reveals one missing, report the missing worker
// and last location at the radio point — never re-enter or send
// anyone back. Sequence: e-stop -> withdraw operators/workers ->
// alarm -> isolate energy -> call the fire service -> ABC/BC powder
// or foam only if trained with a clear exit; extinguishing is
// secondary to people accounted/reported + stopped/isolated + alarm,
// and a correct withdrawal to the muster point can pass with the
// fire still burning. Trainer defaults (adjustable):
//   fighting before workers are out ......... -10 once (people first)
//   fighting before alarm ................... -10 once
//   spraying before e-stop/isolation ........ -10 once (re-ignition;
//     the fire cannot go fully out while the unit is pressurised)
//   worker enters mist / returns undirected . -10 each, capped -20
//   e-stop never pressed .................... -10 (line still running)
//   workers never accounted (no headcount) .. -10
//   missing worker never reported ........... -10
//   alarm / isolation never done ............ -5 each
//   fire service never called ............... -5
//   ABC powder or foam on hydraulic oil ..... correct
//   CO2 / wet chemical (Class K) ............ -10 each (wrong class,
//     no blanket/cooling, re-ignition)
//   water jet on hydraulic oil, hand into the mist to close the
//   valve, re-entering/sending a worker back to search, staying in
//   the mist zone, staying fighting after escalation .. critical
// Elapsed time is reported only; there is no speed bonus.

export type Sim3dEventType =
  | "extinguisher_lifted" // lifted/unhooked off the wall bracket
  | "pin_removed"
  | "hose_grabbed"
  | "squeeze_attempt" // handle pressed (may or may not discharge)
  | "aim_top" // sustained spray at flame tops instead of the base
  | "too_close" // trainee inside the minimum safe distance
  | "waste_agent" // sustained spray away from the fire
  | "no_sweep" // effective discharge without side-to-side sweeping
  | "heat_isolated" // stove/gas/energy source turned off safely
  | "alarm_raised" // panel room: fire alarm call point operated
  | "power_isolated" // breaker/isolator opened; transformer detail = CONTROL | TECHNICIAN (both correct)
  | "control_notified" // transformer yard: control room notified (mandatory; inherent in a control-room isolation request)
  | "exit_confirmed" // warehouse: evacuation route / exit confirmed clear
  | "flammables_threatened" // warehouse: fire growing toward paint/solvent store
  | "flammables_involved" // warehouse: flames reached the flammable liquids
  | "flammables_handled" // warehouse: moved paint/solvent containers
  | "estop_pressed" // industrial: line emergency stop pressed (8 m point)
  | "workers_directed" // industrial: worker(s) directed to muster (detail = worker id / SHOUT)
  | "worker_hazard" // industrial: undirected worker entered mist / returned for belongings
  | "headcount_done" // industrial: muster headcount done (detail = count, e.g. 5_OF_6)
  | "missing_reported" // industrial: missing worker + last location reported at radio point
  | "fire_service_called" // industrial: fire service called from radio/report point
  | "extinguisher_chosen" // panel room: detail = CO2 | DRY_POWDER_ABC | WATER
  | "extinguisher_swapped" // panel room: put one back, took another (detail = new type)
  | "agent_on_fire" // discharge actually reached the fire (detail = agent type)
  | "agent_empty" // panel room: agent exhausted (non-terminal; may swap/withdraw)
  | "arc_zone" // panel room: entered the marked arc-flash zone while live
  | "panel_open_attempt" // panel room: tried to open/touch the arcing panel
  | "critical_error" // scenario-defined, immediate fail (see room config)
  | "extinguisher_empty"
  | "fire_out"
  | "timeout"
  | "withdrawn" // panel room terminal: evacuated through the exit door
  | "critical" // terminal: run ended by a critical error
  | "ended_early"; // trainee/trainer ended the run with the fire burning

export interface Sim3dEvent {
  type: Sim3dEventType;
  /** Seconds since the scenario started. */
  atSeconds: number;
  /** State snapshot for order checks (squeeze/hose events). */
  pinRemoved?: boolean;
  hoseGrabbed?: boolean;
  /** Free-form detail, e.g. the critical-error code from the room config. */
  detail?: string;
}

export type DeductionCode =
  | "HOSE_BEFORE_PIN"
  | "SQUEEZE_BEFORE_PIN"
  | "SQUEEZE_BEFORE_HOSE"
  | "AIM_TOP"
  | "TOO_CLOSE"
  | "WASTE_AGENT"
  | "NO_SWEEP"
  | "HEAT_NOT_ISOLATED"
  | "ALARM_NOT_RAISED"
  | "POWER_NOT_ISOLATED"
  | "WRONG_EXTINGUISHER_WATER"
  | "SWAP_AFTER_PIN"
  | "ARC_ZONE"
  | "UNJUSTIFIED_WITHDRAWAL"
  | "SPRAY_BEFORE_ISOLATION"
  | "CONTROL_NOT_NOTIFIED"
  | "FIGHT_BEFORE_ALARM"
  | "FIGHT_BEFORE_EVACUATION"
  | "CO2_DEEP_SEATED"
  | "EXIT_NOT_CONFIRMED"
  | "WRONG_EXTINGUISHER_WET_CHEMICAL"
  | "FIGHTING_FLAMMABLE_LIQUIDS"
  | "HANDLING_FLAMMABLES"
  | "EXTINGUISHER_EMPTY"
  | "ESTOP_NOT_PRESSED"
  | "WORKERS_NOT_ACCOUNTED"
  | "MISSING_NOT_REPORTED"
  | "FIRE_SERVICE_NOT_CALLED"
  | "WORKER_IN_HAZARD";

export interface Sim3dDeduction {
  code: DeductionCode;
  /** Negative number of points. */
  points: number;
  atSeconds: number;
  reasonAr: string;
  reasonEn: string;
}

export interface Sim3dScoreOutcome {
  score: number;
  maxScore: 100;
  passed: boolean;
  fireOut: boolean;
  timedOut: boolean;
  criticalFail: boolean;
  /** Panel room: trainee withdrew through the exit door. */
  withdrawn: boolean;
  /** Withdrawal met the safe-withdrawal conditions (can pass). */
  correctWithdrawal: boolean;
  alarmRaised: boolean;
  powerIsolated: boolean;
  /** Transformer yard: control room notified (mandatory step). */
  controlNotified: boolean;
  /** Warehouse: evacuation route / exit confirmed clear. */
  exitConfirmed: boolean;
  /** Industrial: line emergency stop pressed. */
  estopPressed: boolean;
  /** Industrial: muster headcount done (one missing revealed). */
  headcountDone: boolean;
  /** Industrial: missing worker + last location reported. */
  missingReported: boolean;
  /** Industrial: fire service called. */
  fireServiceCalled: boolean;
  /** Last extinguisher type chosen (panel room), if any. */
  extinguisherType: string | null;
  failReasonsAr: string[];
  failReasonsEn: string[];
  deductions: Sim3dDeduction[];
  durationSeconds: number | null;
}

export const SIM3D_PASS_SCORE = 70;
export const SIM3D_SCENARIO_SECONDS = 180;

const RULES: Record<
  DeductionCode,
  { points: number; cap: number; reasonAr: string; reasonEn: string }
> = {
  HOSE_BEFORE_PIN: {
    points: -10,
    cap: -10,
    reasonAr: "مسك الخرطوم قبل سحب مسمار الأمان",
    reasonEn: "Grabbed the hose before removing the safety pin",
  },
  SQUEEZE_BEFORE_PIN: {
    points: -10,
    cap: -10,
    reasonAr: "الضغط على المقبض قبل سحب مسمار الأمان",
    reasonEn: "Squeezed the handle before removing the safety pin",
  },
  SQUEEZE_BEFORE_HOSE: {
    points: -10,
    cap: -10,
    reasonAr: "الضغط على المقبض قبل مسك الخرطوم وتوجيهه",
    reasonEn: "Squeezed the handle before grabbing and aiming the hose",
  },
  AIM_TOP: {
    points: -5,
    cap: -15,
    reasonAr: "توجيه الرش لأعلى اللهب بدل قاعدة النار",
    reasonEn: "Aimed the spray at the top of the flames instead of the base",
  },
  TOO_CLOSE: {
    points: -5,
    cap: -10,
    reasonAr: "الاقتراب من النار أكثر من مسافة الأمان",
    reasonEn: "Stood closer to the fire than the safe distance",
  },
  WASTE_AGENT: {
    points: -5,
    cap: -10,
    reasonAr: "إهدار مادة الإطفاء بعيدًا عن النار",
    reasonEn: "Wasted extinguishing agent away from the fire",
  },
  NO_SWEEP: {
    points: -5,
    cap: -5,
    reasonAr: "عدم تحريك الرش يمينًا ويسارًا على قاعدة النار",
    reasonEn: "Did not sweep the spray side to side across the base",
  },
  HEAT_NOT_ISOLATED: {
    points: -5,
    cap: -5,
    reasonAr: "عدم إغلاق مصدر الحرارة/الغاز بأمان",
    reasonEn: "Did not safely turn off the heat/gas source",
  },
  ALARM_NOT_RAISED: {
    points: -5,
    cap: -5,
    reasonAr: "عدم إطلاق إنذار الحريق",
    reasonEn: "Did not raise the fire alarm",
  },
  POWER_NOT_ISOLATED: {
    points: -5,
    cap: -5,
    reasonAr: "عدم عزل التيار من القاطع الرئيسي",
    reasonEn: "Did not isolate power at the main breaker",
  },
  WRONG_EXTINGUISHER_WATER: {
    points: -20,
    cap: -20,
    reasonAr: "استخدام الماء على حريق لوحة كهرباء (حتى بعد العزل: طفاية خاطئة وغير فعالة)",
    reasonEn: "Used water on an electrical panel fire (wrong agent even after isolation)",
  },
  SWAP_AFTER_PIN: {
    points: -5,
    cap: -5,
    reasonAr: "سحب مسمار طفاية الماء ثم تبديلها",
    reasonEn: "Pulled the pin on the water extinguisher, then swapped it",
  },
  ARC_ZONE: {
    points: -5,
    cap: -10,
    reasonAr: "الوقوف داخل منطقة القوس الكهربائي أمام اللوحة الحية",
    reasonEn: "Stood in the arc-flash zone in front of the live panel",
  },
  UNJUSTIFIED_WITHDRAWAL: {
    points: -20,
    cap: -20,
    reasonAr: "الانسحاب دون محاولة جدية رغم إمكانية التعامل مع الحريق",
    reasonEn: "Withdrew without a serious attempt although the fire was fightable",
  },
  CONTROL_NOT_NOTIFIED: {
    points: -10,
    cap: -10,
    reasonAr: "عدم إبلاغ غرفة التحكم — الإبلاغ إلزامي حتى عند عزل الفني محليًا",
    reasonEn: "Did not notify the control room — notification is mandatory even when the technician isolates locally",
  },
  SPRAY_BEFORE_ISOLATION: {
    points: -10,
    cap: -10,
    reasonAr: "رش الطفاية قبل عزل المحول — لا ينطفئ الحريق كاملًا والمحول حي",
    reasonEn: "Discharged before isolating the transformer — the fire cannot go fully out while it is live",
  },
  FIGHT_BEFORE_ALARM: {
    points: -10,
    cap: -10,
    reasonAr: "مكافحة الحريق قبل إطلاق إنذار الحريق — الإنذار أولًا",
    reasonEn: "Fought the fire before raising the fire alarm — alarm first",
  },
  FIGHT_BEFORE_EVACUATION: {
    points: -10,
    cap: -10,
    reasonAr: "مكافحة الحريق قبل إخلاء العملاء عكس اتجاه الريح — الأشخاص أولًا",
    reasonEn: "Fought the fire before evacuating customers upwind — people first",
  },
  CO2_DEEP_SEATED: {
    points: -10,
    cap: -10,
    reasonAr: "استخدام CO₂ على حريق كراتين/طبليات عميق — ضعيف ولا يبرّد الجمر فيعيد الاشتعال",
    reasonEn: "Used CO₂ on a deep-seated carton/pallet fire — weak, does not cool embers, re-ignition likely",
  },
  EXIT_NOT_CONFIRMED: {
    points: -5,
    cap: -5,
    reasonAr: "عدم التأكد من خلو طريق الإخلاء والمخرج",
    reasonEn: "Did not confirm the evacuation route and exit were clear",
  },
  WRONG_EXTINGUISHER_WET_CHEMICAL: {
    points: -10,
    cap: -10,
    reasonAr: "استخدام الكيميائية الرطبة (فئة K) على حريق كرتون/خشب — طفاية خاطئة",
    reasonEn: "Used wet chemical (Class K) on a cardboard/wood fire — wrong extinguisher",
  },
  FIGHTING_FLAMMABLE_LIQUIDS: {
    points: -15,
    cap: -15,
    reasonAr: "الاستمرار في المكافحة بعد وصول اللهب للمواد القابلة للاشتعال — الانسحاب وإغلاق باب الحريق هو القرار الصحيح",
    reasonEn: "Kept fighting after flames reached the flammable materials — withdraw and close the fire door instead",
  },
  HANDLING_FLAMMABLES: {
    points: -15,
    cap: -15,
    reasonAr: "تحريك عبوات/براميل المواد القابلة للاشتعال أثناء الحريق — اتركها وانسحب",
    reasonEn: "Moved flammable paint/solvent containers during the fire — leave them and withdraw",
  },
  ESTOP_NOT_PRESSED: {
    points: -10,
    cap: -10,
    reasonAr: "عدم الضغط على زر الإيقاف الطارئ — الخط ما زال يعمل ويغذي الحريق بالطاقة",
    reasonEn: "Did not press the emergency stop — the line kept running and feeding energy to the fire",
  },
  WORKERS_NOT_ACCOUNTED: {
    points: -10,
    cap: -10,
    reasonAr: "عدم حصر العمال بعدّ الحضور في نقطة التجمع — لا تعرف من خرج ومن بقي",
    reasonEn: "Did not account for the workers with a muster headcount — you do not know who is out and who is missing",
  },
  MISSING_NOT_REPORTED: {
    points: -10,
    cap: -10,
    reasonAr: "عدم الإبلاغ عن العامل المفقود وآخر موقع شوهد فيه عند نقطة اللاسلكي",
    reasonEn: "Did not report the missing worker and last known location at the radio/report point",
  },
  FIRE_SERVICE_NOT_CALLED: {
    points: -5,
    cap: -5,
    reasonAr: "عدم الاتصال بخدمة الإطفاء",
    reasonEn: "Did not call the fire service",
  },
  WORKER_IN_HAZARD: {
    points: -10,
    cap: -20,
    reasonAr: "دخول عامل رذاذ الزيت/منطقة الخطر أو عودته لأغراضه دون توجيه — الأشخاص أولًا",
    reasonEn: "A worker entered the oil mist/hazard area or went back for belongings undirected — people first",
  },
  EXTINGUISHER_EMPTY: {
    points: -15,
    cap: -15,
    reasonAr: "نفاد الطفاية قبل إطفاء الحريق",
    reasonEn: "Extinguisher ran empty before the fire was out",
  },
};

const PANEL_ONLY_CODES: DeductionCode[] = [
  "ALARM_NOT_RAISED",
  "POWER_NOT_ISOLATED",
  "WRONG_EXTINGUISHER_WATER",
  "SWAP_AFTER_PIN",
  "ARC_ZONE",
  "UNJUSTIFIED_WITHDRAWAL",
  "SPRAY_BEFORE_ISOLATION",
  "CONTROL_NOT_NOTIFIED",
  "FIGHT_BEFORE_ALARM",
  "FIGHT_BEFORE_EVACUATION",
  "CO2_DEEP_SEATED",
  "EXIT_NOT_CONFIRMED",
  "WRONG_EXTINGUISHER_WET_CHEMICAL",
  "FIGHTING_FLAMMABLE_LIQUIDS",
  "HANDLING_FLAMMABLES",
  "ESTOP_NOT_PRESSED",
  "WORKERS_NOT_ACCOUNTED",
  "MISSING_NOT_REPORTED",
  "FIRE_SERVICE_NOT_CALLED",
  "WORKER_IN_HAZARD",
];

export type Sim3dRubricRow = {
  code: DeductionCode;
  points: number;
  cap: number;
  reasonAr: string;
  reasonEn: string;
};

/** Rubric rows for the «طريقة احتساب الدرجات» listing in the UI (kitchen). */
export const SIM3D_RUBRIC: Sim3dRubricRow[] = (Object.keys(RULES) as DeductionCode[])
  .filter((code) => !PANEL_ONLY_CODES.includes(code))
  .map((code) => ({ code, ...RULES[code] }));

/** Rubric rows for the electrical panel room (heat row replaced). */
export const SIM3D_PANEL_RUBRIC: Sim3dRubricRow[] = (Object.keys(RULES) as DeductionCode[])
  .filter(
    (code) =>
      code !== "HEAT_NOT_ISOLATED" &&
      code !== "CONTROL_NOT_NOTIFIED" &&
      code !== "FIGHT_BEFORE_ALARM" &&
      code !== "FIGHT_BEFORE_EVACUATION" &&
      code !== "CO2_DEEP_SEATED" &&
      code !== "EXIT_NOT_CONFIRMED" &&
      code !== "WRONG_EXTINGUISHER_WET_CHEMICAL" &&
      code !== "FIGHTING_FLAMMABLE_LIQUIDS" &&
      code !== "HANDLING_FLAMMABLES" &&
      code !== "ESTOP_NOT_PRESSED" &&
      code !== "WORKERS_NOT_ACCOUNTED" &&
      code !== "MISSING_NOT_REPORTED" &&
      code !== "FIRE_SERVICE_NOT_CALLED" &&
      code !== "WORKER_IN_HAZARD",
  )
  .map((code) => ({ code, ...RULES[code] }));

export const SIM3D_PANEL_SCENARIO_CODE = "ELECTRICAL_PANEL_FIRE";
export const SIM3D_TRANSFORMER_SCENARIO_CODE = "ELECTRICAL_TRANSFORMER_FIRE";
export const SIM3D_WAREHOUSE_SCENARIO_CODE = "WAREHOUSE_FIRE";
export const SIM3D_GAS_STATION_SCENARIO_CODE = "GASOLINE_FIRE";
export const SIM3D_INDUSTRIAL_SCENARIO_CODE = "INDUSTRIAL_EQUIPMENT_FIRE";

/** Transformer wording for shared choice-room deduction codes. */
const TRANSFORMER_RULE_OVERRIDES: Partial<
  Record<DeductionCode, { reasonAr: string; reasonEn: string }>
> = {
  POWER_NOT_ISOLATED: {
    reasonAr: "عدم عزل المحول — لا من غرفة التحكم ولا من مفتاح عزل الفني",
    reasonEn: "Did not isolate the transformer — neither via the control room nor the technician's isolation switch",
  },
  WRONG_EXTINGUISHER_WATER: {
    reasonAr: "استخدام الماء على بركة زيت المحول بعد العزل — ينشر الزيت المشتعل",
    reasonEn: "Used water on the transformer oil pool after isolation — it spreads burning oil",
  },
  ARC_ZONE: {
    reasonAr: "تجاوز حاجز الأمان نحو المحول الحي قبل العزل",
    reasonEn: "Crossed the safety barrier toward the live transformer before isolation",
  },
};

/**
 * Rubric rows for the transformer yard (shared rules, own wording).
 * Derived from RULES rather than the panel rubric so the transformer-only
 * CONTROL_NOT_NOTIFIED row (mandatory control-room notification, -10) is
 * listed; the panel rubric filters that code out.
 */
export const SIM3D_TRANSFORMER_RUBRIC: Sim3dRubricRow[] = (
  Object.keys(RULES) as DeductionCode[]
)
  .filter(
    (code) =>
      code !== "HEAT_NOT_ISOLATED" &&
      code !== "FIGHT_BEFORE_ALARM" &&
      code !== "FIGHT_BEFORE_EVACUATION" &&
      code !== "CO2_DEEP_SEATED" &&
      code !== "EXIT_NOT_CONFIRMED" &&
      code !== "WRONG_EXTINGUISHER_WET_CHEMICAL" &&
      code !== "FIGHTING_FLAMMABLE_LIQUIDS" &&
      code !== "HANDLING_FLAMMABLES" &&
      code !== "ESTOP_NOT_PRESSED" &&
      code !== "WORKERS_NOT_ACCOUNTED" &&
      code !== "MISSING_NOT_REPORTED" &&
      code !== "FIRE_SERVICE_NOT_CALLED" &&
      code !== "WORKER_IN_HAZARD",
  )
  .map((code) => ({
    code,
    ...RULES[code],
    ...(TRANSFORMER_RULE_OVERRIDES[code] ?? {}),
  }));

/** Warehouse wording for shared choice-room deduction codes. */
const WAREHOUSE_RULE_OVERRIDES: Partial<
  Record<DeductionCode, { reasonAr: string; reasonEn: string }>
> = {
  ARC_ZONE: {
    reasonAr: "دخول منطقة الدخان الكثيف في الممر بعد نقطة الأمان",
    reasonEn: "Entered the dense-smoke zone in the aisle beyond the safe point",
  },
  SWAP_AFTER_PIN: {
    reasonAr: "سحب مسمار طفاية ثم تبديلها بأخرى",
    reasonEn: "Pulled an extinguisher pin, then swapped to another extinguisher",
  },
};

/**
 * Every deduction code the warehouse scoring can emit. The displayed
 * rubric is derived from this list, and a test asserts the two match
 * exactly (the transformer CONTROL_NOT_NOTIFIED omission must not
 * repeat). Water and ABC are correct on the small Class A fire, so
 * there is no water/isolation deduction in this room.
 */
export const SIM3D_WAREHOUSE_DEDUCTION_CODES: DeductionCode[] = [
  "HOSE_BEFORE_PIN",
  "SQUEEZE_BEFORE_PIN",
  "SQUEEZE_BEFORE_HOSE",
  "AIM_TOP",
  "TOO_CLOSE",
  "WASTE_AGENT",
  "NO_SWEEP",
  "ALARM_NOT_RAISED",
  "FIGHT_BEFORE_ALARM",
  "EXIT_NOT_CONFIRMED",
  "CO2_DEEP_SEATED",
  "WRONG_EXTINGUISHER_WET_CHEMICAL",
  "FIGHTING_FLAMMABLE_LIQUIDS",
  "HANDLING_FLAMMABLES",
  "SWAP_AFTER_PIN",
  "ARC_ZONE",
  "UNJUSTIFIED_WITHDRAWAL",
  "EXTINGUISHER_EMPTY",
];

/** Rubric rows for the warehouse (shared rules, own wording). */
export const SIM3D_WAREHOUSE_RUBRIC: Sim3dRubricRow[] =
  SIM3D_WAREHOUSE_DEDUCTION_CODES.map((code) => ({
    code,
    ...RULES[code],
    ...(WAREHOUSE_RULE_OVERRIDES[code] ?? {}),
  }));


/** Gas-station wording for shared choice-room deduction codes. */
const GAS_STATION_RULE_OVERRIDES: Partial<
  Record<DeductionCode, { reasonAr: string; reasonEn: string }>
> = {
  POWER_NOT_ISOLATED: {
    reasonAr: "عدم عزل الوقود بزر الإيقاف الطارئ عن بُعد قرب المخرج الآمن",
    reasonEn: "Did not isolate the fuel with the remote emergency stop beside the safe exit",
  },
  EXIT_NOT_CONFIRMED: {
    reasonAr: "عدم إخلاء العملاء عكس اتجاه الريح والتأكد من خلو ساحة المحطة",
    reasonEn: "Did not evacuate customers upwind and confirm the forecourt was clear",
  },
  SPRAY_BEFORE_ISOLATION: {
    reasonAr: "رش الطفاية قبل عزل الوقود — التسرب يغذي الحريق فلا ينطفئ كاملًا",
    reasonEn: "Discharged before isolating the fuel — the leak keeps feeding the fire",
  },
  CO2_DEEP_SEATED: {
    reasonAr: "استخدام CO₂ على بركة بنزين في الهواء الطلق — لا يكوّن طبقة عازلة فيعيد البخار الاشتعال",
    reasonEn: "Used CO₂ on an outdoor petrol pool — no vapour blanket, re-ignition likely",
  },
  ARC_ZONE: {
    reasonAr: "الوقوف داخل بركة الوقود أو أسفل اتجاه الريح والدخان قرب المضخة",
    reasonEn: "Stood in the fuel pool or downwind in the smoke near the dispenser",
  },
  SWAP_AFTER_PIN: {
    reasonAr: "سحب مسمار طفاية ثم تبديلها بأخرى",
    reasonEn: "Pulled an extinguisher pin, then swapped to another extinguisher",
  },
  FIGHTING_FLAMMABLE_LIQUIDS: {
    reasonAr: "الاستمرار في المكافحة بعد انتشار بركة البنزين — انسحب واتركها لفرق الإطفاء بالرغوة",
    reasonEn: "Kept fighting after the petrol pool spread — withdraw and leave it to fire crews with foam",
  },
};

/**
 * Every deduction code the gas-station scoring can emit; the displayed
 * rubric is derived from this list and a test asserts they match.
 * Water on fuel is critical (never a mere deduction), so there is no
 * water deduction row.
 */
export const SIM3D_GAS_STATION_DEDUCTION_CODES: DeductionCode[] = [
  "HOSE_BEFORE_PIN",
  "SQUEEZE_BEFORE_PIN",
  "SQUEEZE_BEFORE_HOSE",
  "AIM_TOP",
  "TOO_CLOSE",
  "WASTE_AGENT",
  "NO_SWEEP",
  "ALARM_NOT_RAISED",
  "FIGHT_BEFORE_ALARM",
  "FIGHT_BEFORE_EVACUATION",
  "EXIT_NOT_CONFIRMED",
  "POWER_NOT_ISOLATED",
  "SPRAY_BEFORE_ISOLATION",
  "CO2_DEEP_SEATED",
  "FIGHTING_FLAMMABLE_LIQUIDS",
  "SWAP_AFTER_PIN",
  "ARC_ZONE",
  "UNJUSTIFIED_WITHDRAWAL",
  "EXTINGUISHER_EMPTY",
];

/** Rubric rows for the gas station (shared rules, own wording). */
export const SIM3D_GAS_STATION_RUBRIC: Sim3dRubricRow[] =
  SIM3D_GAS_STATION_DEDUCTION_CODES.map((code) => ({
    code,
    ...RULES[code],
    ...(GAS_STATION_RULE_OVERRIDES[code] ?? {}),
  }));

/** Industrial wording for shared choice-room deduction codes. */
const INDUSTRIAL_RULE_OVERRIDES: Partial<
  Record<DeductionCode, { reasonAr: string; reasonEn: string }>
> = {
  POWER_NOT_ISOLATED: {
    reasonAr: "عدم عزل الطاقة (كهرباء/هيدروليك) من مفتاح العزل بعد الإيقاف الطارئ",
    reasonEn: "Did not isolate the energy (electrical/hydraulic) at the isolator after the emergency stop",
  },
  EXIT_NOT_CONFIRMED: {
    reasonAr: "عدم إخراج جميع العمال الظاهرين لنقطة التجمع ومنع عودتهم",
    reasonEn: "Did not get every visible worker out to the muster point and prevent re-entry",
  },
  FIGHT_BEFORE_EVACUATION: {
    reasonAr: "مكافحة الحريق قبل إخراج العمال لنقطة التجمع — الأشخاص أولًا، الإطفاء ثانوي",
    reasonEn: "Fought the fire before the workers were out at the muster point — people first, extinguishing second",
  },
  SPRAY_BEFORE_ISOLATION: {
    reasonAr: "رش الطفاية قبل الإيقاف الطارئ/عزل الطاقة — الوحدة تحت الضغط فيعيد الاشتعال ولا ينطفئ كاملًا",
    reasonEn: "Discharged before the emergency stop / energy isolation — the pressurised unit re-ignites and cannot go fully out",
  },
  CO2_DEEP_SEATED: {
    reasonAr: "استخدام CO₂ على حريق زيت هيدروليكي — لا طبقة عازلة ولا تبريد فيعيد الاشتعال؛ الصحيح بودرة ABC/BC أو رغوة",
    reasonEn: "Used CO₂ on a hydraulic-oil fire — no blanket or cooling, re-ignition likely; ABC/BC powder or foam is correct",
  },
  WRONG_EXTINGUISHER_WET_CHEMICAL: {
    reasonAr: "استخدام الكيميائية الرطبة (فئة K لزيوت الطهي) على زيت هيدروليكي — طفاية خاطئة",
    reasonEn: "Used wet chemical (Class K, cooking oils) on hydraulic oil — wrong extinguisher",
  },
  ARC_ZONE: {
    reasonAr: "دخول منطقة رذاذ الزيت والدخان قرب الوحدة الهيدروليكية",
    reasonEn: "Entered the oil-mist/smoke zone beside the hydraulic unit",
  },
  SWAP_AFTER_PIN: {
    reasonAr: "سحب مسمار طفاية ثم تبديلها بأخرى",
    reasonEn: "Pulled an extinguisher pin, then swapped to another extinguisher",
  },
  FIGHTING_FLAMMABLE_LIQUIDS: {
    reasonAr: "الاستمرار في المكافحة بعد تصاعد حريق الوحدة — انسحب لنقطة التجمع واتركه لفرق الإطفاء",
    reasonEn: "Kept fighting after the unit fire escalated — withdraw to the muster point and leave it to fire crews",
  },
  UNJUSTIFIED_WITHDRAWAL: {
    reasonAr: "الانسحاب قبل حصر العمال والإبلاغ عن المفقود وإيقاف الخط وعزله وإطلاق الإنذار",
    reasonEn: "Withdrew before accounting for the workers, reporting the missing worker, stopping/isolating the line and raising the alarm",
  },
};

/**
 * Every deduction code the industrial scoring can emit; the displayed
 * rubric is derived from this list and a test asserts they match.
 * Water jet on hydraulic oil is critical (never a mere deduction).
 */
export const SIM3D_INDUSTRIAL_DEDUCTION_CODES: DeductionCode[] = [
  "HOSE_BEFORE_PIN",
  "SQUEEZE_BEFORE_PIN",
  "SQUEEZE_BEFORE_HOSE",
  "AIM_TOP",
  "TOO_CLOSE",
  "WASTE_AGENT",
  "NO_SWEEP",
  "ESTOP_NOT_PRESSED",
  "FIGHT_BEFORE_EVACUATION",
  "WORKER_IN_HAZARD",
  "ALARM_NOT_RAISED",
  "FIGHT_BEFORE_ALARM",
  "POWER_NOT_ISOLATED",
  "SPRAY_BEFORE_ISOLATION",
  "EXIT_NOT_CONFIRMED",
  "WORKERS_NOT_ACCOUNTED",
  "MISSING_NOT_REPORTED",
  "FIRE_SERVICE_NOT_CALLED",
  "CO2_DEEP_SEATED",
  "WRONG_EXTINGUISHER_WET_CHEMICAL",
  "FIGHTING_FLAMMABLE_LIQUIDS",
  "SWAP_AFTER_PIN",
  "ARC_ZONE",
  "UNJUSTIFIED_WITHDRAWAL",
  "EXTINGUISHER_EMPTY",
];

/** Rubric rows for the industrial area (shared rules, own wording). */
export const SIM3D_INDUSTRIAL_RUBRIC: Sim3dRubricRow[] =
  SIM3D_INDUSTRIAL_DEDUCTION_CODES.map((code) => ({
    code,
    ...RULES[code],
    ...(INDUSTRIAL_RULE_OVERRIDES[code] ?? {}),
  }));

/** Bilingual fail reasons for known critical-error detail codes. */
const CRITICAL_REASONS: Record<string, { ar: string; en: string }> = {
  WATER_ON_LIVE_PANEL: {
    ar: "رش الماء على لوحة كهرباء حية قبل عزل التيار — خطر صعق",
    en: "Sprayed water on a live electrical panel before isolating power — shock hazard",
  },
  ARC_FLASH_ZONE: {
    ar: "البقاء في مسار انفجار القوس الكهربائي أمام اللوحة الحية",
    en: "Stayed in the arc-flash path in front of the live panel",
  },
  PANEL_OPENED_LIVE: {
    ar: "فتح أو لمس اللوحة أثناء القوس الكهربائي",
    en: "Opened or touched the panel during arcing",
  },
  WATER_ON_LIVE_TRANSFORMER: {
    ar: "رش الماء أو الرغوة على محول حي قبل العزل — خطر صعق قاتل",
    en: "Sprayed water/foam on a live transformer before isolation — lethal shock hazard",
  },
  TRANSFORMER_BARRIER_CROSSED: {
    ar: "تجاوز حاجز الأمان والبقاء قرب المحول الحي قبل العزل",
    en: "Crossed the safety barrier and stayed near the live transformer before isolation",
  },
  HANDLING_FLAMMABLES: {
    ar: "تحريك عبوات/براميل المواد القابلة للاشتعال بعد وصول اللهب إليها",
    en: "Moved paint/solvent containers after flames reached them",
  },
  STAYED_FIGHTING_FLAMMABLES: {
    ar: "البقاء في المكافحة بعد وصول اللهب للمواد القابلة للاشتعال بدل الانسحاب",
    en: "Stayed fighting after flames reached the flammable materials instead of withdrawing",
  },
  FORKLIFT_INTO_SMOKE: {
    ar: "قيادة الرافعة الشوكية داخل الدخان لسحب المنصات المشتعلة",
    en: "Drove the forklift into the smoke to pull the burning pallets away",
  },
  RAISING_ROLLER_SHUTTER: {
    ar: "رفع باب الرولر لتصريف الدخان — يهب الهواء ويعبر الحريق الممر وتنخفض طبقة الدخان",
    en: "Raised the roller shutter to vent smoke — air rushes in, the fire crosses the aisle and the smoke layer drops",
  },
  MOVING_BURNING_STOCK: {
    ar: "تحريك الكراتين/الطبليات المشتعلة أو محاولة نقلها",
    en: "Moved or tried to move the burning cartons/pallets",
  },
  SMOKE_ZONE_STAYED: {
    ar: "البقاء في الدخان الكثيف داخل الممر بحيث قطع الحريق طريق الهروب للمخرج",
    en: "Stayed in dense smoke in the aisle with the fire cutting off the escape route to the exit",
  },
  WATER_ON_FUEL: {
    ar: "رش الماء على بنزين مشتعل — يدفع الوقود المشتعل تحت المركبة ونحو المضخة المجاورة",
    en: "Sprayed water on burning petrol — it pushes burning fuel under the vehicle and toward the next dispenser",
  },
  VEHICLE_STARTED_OR_MOVED: {
    ar: "تشغيل مركبة أو تحريكها قرب حريق الوقود — مصدر اشتعال وقيادة عبر البركة المشتعلة",
    en: "Started or moved a vehicle beside the fuel fire — an ignition source, driving through the burning pool",
  },
  POOL_ZONE_STAYED: {
    ar: "البقاء داخل بركة الوقود أو أسفل اتجاه الريح بحيث قطع الحريق طريق الهروب",
    en: "Stayed in the fuel pool / downwind with the fire cutting off the escape route",
  },
  STAYED_FIGHTING_POOL: {
    ar: "البقاء في مكافحة بركة بنزين منتشرة بدل الانسحاب لفرق الإطفاء",
    en: "Stayed fighting a spreading petrol pool instead of withdrawing for fire crews",
  },
  WATER_ON_HYDRAULIC_OIL: {
    ar: "رش الماء بدفق مباشر على زيت هيدروليكي مشتعل — ينشر الزيت المشتعل تحت الخط",
    en: "Sprayed a water jet on burning hydraulic oil — it spreads burning oil under the line",
  },
  HAND_IN_MIST_VALVE: {
    ar: "مدّ اليد داخل رذاذ الزيت لإغلاق الصمام الهيدروليكي يدويًا — الصمام ساخن وتحت الضغط",
    en: "Reached into the oil mist to close the hydraulic valve by hand — hot and under pressure",
  },
  REENTER_SEARCH: {
    ar: "العودة لداخل الدخان للبحث أو إرسال عامل للعودة — أبلغ عن المفقود وآخر موقع واترك البحث لفرق الإطفاء",
    en: "Re-entered the smoke to search or sent a worker back — report the missing worker and last location, leave searching to fire crews",
  },
  MIST_ZONE_STAYED: {
    ar: "البقاء في منطقة رذاذ الزيت والدخان قرب الوحدة بحيث قطع الحريق طريق الهروب",
    en: "Stayed in the oil-mist/smoke zone beside the unit with the fire cutting off the escape route",
  },
  STAYED_FIGHTING_INDUSTRIAL: {
    ar: "البقاء في مكافحة حريق وحدة متصاعد بدل الانسحاب لنقطة التجمع لفرق الإطفاء",
    en: "Stayed fighting an escalating unit fire instead of withdrawing to the muster point for fire crews",
  },
  TRANSFORMER_TOUCHED_LIVE: {
    ar: "لمس المحول أو كابلاته وهو حي أو مشتعل",
    en: "Touched the transformer or its cables while live or burning",
  },
};

export function scoreSim3dEvents(
  events: Sim3dEvent[],
  options: {
    passScore?: number;
    scenarioSeconds?: number;
    requiresHeatIsolation?: boolean;
    /** Scenario-aware rules (electrical panel). Inferred from panel-only
     *  event types when omitted, so old kitchen callers are unchanged. */
    scenarioCode?: string;
  } = {},
): Sim3dScoreOutcome {
  const passScore = options.passScore ?? SIM3D_PASS_SCORE;
  const scenarioSeconds = options.scenarioSeconds ?? SIM3D_SCENARIO_SECONDS;
  const ordered = [...events].sort((a, b) => a.atSeconds - b.atSeconds);
  const isTransformer =
    options.scenarioCode === SIM3D_TRANSFORMER_SCENARIO_CODE;
  const isWarehouse =
    options.scenarioCode === SIM3D_WAREHOUSE_SCENARIO_CODE;
  const isGasStation =
    options.scenarioCode === SIM3D_GAS_STATION_SCENARIO_CODE;
  const isIndustrial =
    options.scenarioCode === SIM3D_INDUSTRIAL_SCENARIO_CODE;
  const isPanel =
    options.scenarioCode === SIM3D_PANEL_SCENARIO_CODE ||
    isTransformer ||
    isWarehouse ||
    isGasStation ||
    isIndustrial ||
    ordered.some((e) =>
      ["alarm_raised", "power_isolated", "extinguisher_chosen", "withdrawn", "agent_on_fire"].includes(e.type),
    );

  const deductions: Sim3dDeduction[] = [];
  const deductedByCode = new Map<DeductionCode, number>();
  const deduct = (code: DeductionCode, atSeconds: number) => {
    const rule = RULES[code];
    const already = deductedByCode.get(code) ?? 0;
    if (already <= rule.cap) return; // category cap reached
    const points = Math.max(rule.points, rule.cap - already);
    deductedByCode.set(code, already + points);
    const wording = isTransformer
      ? { ...rule, ...(TRANSFORMER_RULE_OVERRIDES[code] ?? {}) }
      : isWarehouse
        ? { ...rule, ...(WAREHOUSE_RULE_OVERRIDES[code] ?? {}) }
        : isGasStation
          ? { ...rule, ...(GAS_STATION_RULE_OVERRIDES[code] ?? {}) }
          : isIndustrial
            ? { ...rule, ...(INDUSTRIAL_RULE_OVERRIDES[code] ?? {}) }
            : rule;
    deductions.push({ code, points, atSeconds, reasonAr: wording.reasonAr, reasonEn: wording.reasonEn });
  };

  let pinRemoved = false;
  let hoseGrabbed = false;
  let fireOut = false;
  let timedOut = false;
  let criticalFail = false;
  let emptyBeforeOut = false;
  let heatIsolated = false;
  let alarmRaised = false;
  let powerIsolated = false;
  let controlNotified = false;
  let exitConfirmed = false;
  let estopPressed = false;
  let headcountDone = false;
  let missingReported = false;
  let fireServiceCalled = false;
  let flammablesThreatened = false;
  let flammablesInvolved = false;
  let sprayAfterInvolved = 0;
  let extinguisherType: string | null = null;
  let dischargedOnFire = false;
  let emptyOutstanding = false;
  let emptyAtSeconds = 0;
  let withdrawn = false;
  let durationSeconds: number | null = null;
  const failReasonsAr: string[] = [];
  const failReasonsEn: string[] = [];
  const addCritical = (detail: string | undefined) => {
    if (criticalFail) return;
    criticalFail = true;
    const known = detail ? CRITICAL_REASONS[detail] : undefined;
    failReasonsAr.push(known?.ar ?? detail ?? "خطأ حرج يهدد السلامة");
    failReasonsEn.push(known?.en ?? "Critical safety error");
  };

  for (const event of ordered) {
    switch (event.type) {
      case "pin_removed":
        pinRemoved = true;
        break;
      case "hose_grabbed": {
        const pin = event.pinRemoved ?? pinRemoved;
        if (!pin) deduct("HOSE_BEFORE_PIN", event.atSeconds);
        hoseGrabbed = true;
        break;
      }
      case "squeeze_attempt": {
        const pin = event.pinRemoved ?? pinRemoved;
        const hose = event.hoseGrabbed ?? hoseGrabbed;
        if (!pin) deduct("SQUEEZE_BEFORE_PIN", event.atSeconds);
        else if (!hose) deduct("SQUEEZE_BEFORE_HOSE", event.atSeconds);
        break;
      }
      case "aim_top":
        deduct("AIM_TOP", event.atSeconds);
        break;
      case "too_close":
        deduct("TOO_CLOSE", event.atSeconds);
        break;
      case "waste_agent":
        deduct("WASTE_AGENT", event.atSeconds);
        break;
      case "no_sweep":
        deduct("NO_SWEEP", event.atSeconds);
        break;
      case "heat_isolated":
        heatIsolated = true;
        break;
      case "alarm_raised":
        alarmRaised = true;
        break;
      case "power_isolated":
        powerIsolated = true;
        // Isolation requested from the control room notifies it
        // inherently; a technician's local isolation does not.
        if (event.detail === "CONTROL") controlNotified = true;
        break;
      case "control_notified":
        controlNotified = true;
        break;
      case "exit_confirmed":
        exitConfirmed = true;
        break;
      case "estop_pressed":
        estopPressed = true;
        break;
      case "workers_directed":
        break;
      case "worker_hazard":
        if (isIndustrial) deduct("WORKER_IN_HAZARD", event.atSeconds);
        break;
      case "headcount_done":
        headcountDone = true;
        break;
      case "missing_reported":
        missingReported = true;
        break;
      case "fire_service_called":
        fireServiceCalled = true;
        break;
      case "flammables_threatened":
        flammablesThreatened = true;
        break;
      case "flammables_involved":
        flammablesThreatened = true;
        flammablesInvolved = true;
        break;
      case "flammables_handled":
        if (isWarehouse) {
          if (flammablesInvolved) addCritical("HANDLING_FLAMMABLES");
          else deduct("HANDLING_FLAMMABLES", event.atSeconds);
        }
        break;
      case "extinguisher_chosen":
        extinguisherType = event.detail ?? extinguisherType;
        emptyOutstanding = false;
        break;
      case "extinguisher_swapped": {
        // Swapping before the pin is pulled is realistic and free;
        // pulling the water pin first, then swapping, costs 5.
        if (
          pinRemoved &&
          (extinguisherType === "WATER" || isWarehouse || isGasStation || isIndustrial)
        ) {
          deduct("SWAP_AFTER_PIN", event.atSeconds);
        }
        extinguisherType = event.detail ?? extinguisherType;
        pinRemoved = false;
        hoseGrabbed = false;
        emptyOutstanding = false;
        break;
      }
      case "agent_on_fire": {
        dischargedOnFire = true;
        // Fighting before notifying control: -10 once (the end-of-test
        // check below shares the same cap, so no double count).
        if (isTransformer && !controlNotified) {
          deduct("CONTROL_NOT_NOTIFIED", event.atSeconds);
        }
        const agent = event.detail ?? extinguisherType;
        if (isIndustrial) {
          if (!exitConfirmed) deduct("FIGHT_BEFORE_EVACUATION", event.atSeconds);
          if (!alarmRaised) deduct("FIGHT_BEFORE_ALARM", event.atSeconds);
          if (agent === "WATER" || agent === "WATER_JET") {
            // Water jet on hydraulic oil is critical before AND after isolation.
            addCritical("WATER_ON_HYDRAULIC_OIL");
          } else {
            if (!estopPressed || !powerIsolated) {
              deduct("SPRAY_BEFORE_ISOLATION", event.atSeconds);
            }
            if (agent === "CO2") deduct("CO2_DEEP_SEATED", event.atSeconds);
            if (agent === "WET_CHEMICAL") {
              deduct("WRONG_EXTINGUISHER_WET_CHEMICAL", event.atSeconds);
            }
            // ABC/BC powder or foam are correct on hydraulic oil.
          }
          if (flammablesInvolved && agent !== "WATER" && agent !== "WATER_JET") {
            sprayAfterInvolved += 1;
            if (sprayAfterInvolved >= 2) addCritical("STAYED_FIGHTING_INDUSTRIAL");
            else deduct("FIGHTING_FLAMMABLE_LIQUIDS", event.atSeconds);
          }
        } else if (isGasStation) {
          if (!alarmRaised) deduct("FIGHT_BEFORE_ALARM", event.atSeconds);
          if (!exitConfirmed) deduct("FIGHT_BEFORE_EVACUATION", event.atSeconds);
          if (agent === "WATER" || agent === "WATER_JET") {
            // Water on fuel is critical before AND after isolation.
            addCritical("WATER_ON_FUEL");
          } else {
            if (!powerIsolated) deduct("SPRAY_BEFORE_ISOLATION", event.atSeconds);
            if (agent === "CO2") deduct("CO2_DEEP_SEATED", event.atSeconds);
            // Foam AFFF / ABC are correct on a small Class B fire.
          }
          if (flammablesInvolved && agent !== "WATER" && agent !== "WATER_JET") {
            sprayAfterInvolved += 1;
            if (sprayAfterInvolved >= 2) addCritical("STAYED_FIGHTING_POOL");
            else deduct("FIGHTING_FLAMMABLE_LIQUIDS", event.atSeconds);
          }
        } else if (isWarehouse) {
          if (!alarmRaised) deduct("FIGHT_BEFORE_ALARM", event.atSeconds);
          // Water / ABC are correct on the small Class A fire.
          if (agent === "CO2") deduct("CO2_DEEP_SEATED", event.atSeconds);
          if (agent === "WET_CHEMICAL") {
            deduct("WRONG_EXTINGUISHER_WET_CHEMICAL", event.atSeconds);
          }
          if (flammablesInvolved) {
            sprayAfterInvolved += 1;
            if (sprayAfterInvolved >= 2) addCritical("STAYED_FIGHTING_FLAMMABLES");
            else deduct("FIGHTING_FLAMMABLE_LIQUIDS", event.atSeconds);
          }
        } else if (agent === "WATER") {
          if (!powerIsolated) {
            addCritical(
              isTransformer ? "WATER_ON_LIVE_TRANSFORMER" : "WATER_ON_LIVE_PANEL",
            );
          } else deduct("WRONG_EXTINGUISHER_WATER", event.atSeconds);
        } else if (isTransformer && !powerIsolated && agent) {
          // CO2/ABC on a live transformer: heavily reduced effect and
          // the fire cannot go fully out until isolation — deducted.
          deduct("SPRAY_BEFORE_ISOLATION", event.atSeconds);
        }
        break;
      }
      case "agent_empty":
        if (!fireOut) {
          emptyBeforeOut = true;
          emptyOutstanding = true;
          emptyAtSeconds = event.atSeconds;
        }
        break;
      case "arc_zone":
        deduct("ARC_ZONE", event.atSeconds);
        break;
      case "panel_open_attempt":
        if (isIndustrial) {
          // Hand into the mist to close the valve: critical.
          addCritical("HAND_IN_MIST_VALVE");
        } else if (isGasStation) {
          addCritical("VEHICLE_STARTED_OR_MOVED");
        } else if (isWarehouse) {
          // Warehouse: trying to move the burning stock is critical.
          addCritical("MOVING_BURNING_STOCK");
        } else if (!powerIsolated) {
          // Transformer: touching while live OR still burning is
          // critical (the client also emits the critical_error code).
          addCritical(isTransformer ? "TRANSFORMER_TOUCHED_LIVE" : "PANEL_OPENED_LIVE");
        } else if (isTransformer && event.detail === "BURNING") {
          addCritical("TRANSFORMER_TOUCHED_LIVE");
        }
        break;
      case "critical_error":
        addCritical(event.detail);
        break;
      case "extinguisher_empty":
        if (!fireOut) {
          emptyBeforeOut = true;
          emptyOutstanding = true;
          emptyAtSeconds = event.atSeconds;
          // Kitchen legacy: immediate deduction. Panel uses agent_empty
          // and the deduction is decided at the terminal (below), so a
          // correct withdrawal after emptying is not punished for it.
          if (!isPanel) deduct("EXTINGUISHER_EMPTY", event.atSeconds);
        }
        break;
      case "fire_out":
        if (event.atSeconds <= scenarioSeconds) {
          fireOut = true;
          durationSeconds = event.atSeconds;
        } else {
          timedOut = true;
        }
        break;
      case "timeout":
        timedOut = true;
        durationSeconds = durationSeconds ?? event.atSeconds;
        break;
      case "withdrawn":
        withdrawn = true;
        durationSeconds = durationSeconds ?? event.atSeconds;
        break;
      case "critical":
        addCritical(event.detail);
        durationSeconds = durationSeconds ?? event.atSeconds;
        break;
      case "ended_early":
        durationSeconds = durationSeconds ?? event.atSeconds;
        break;
      case "extinguisher_lifted":
        if (event.detail) extinguisherType = event.detail;
        break;
    }
  }

  const endAt = durationSeconds ?? scenarioSeconds;
  // Safe withdrawal: agent exhausted with nothing fresh taken, or a
  // reasonable discharge attempt against continuing arcing (longer if
  // power was never isolated), or a prolonged incident. Withdrawing
  // immediately with a full extinguisher is giving up.
  const correctWithdrawal =
    withdrawn &&
    !criticalFail &&
    (isIndustrial
      ? // People-first success: everyone out + accounted + missing
        // reported, line stopped and isolated, alarm raised and the
        // fire service called — withdrawing to the muster point for
        // fire crews passes even with the fire still burning.
        // Escalation / empty / serious attempt also justify it once
        // people are out and the line is stopped.
        (exitConfirmed &&
          headcountDone &&
          missingReported &&
          estopPressed &&
          powerIsolated &&
          alarmRaised &&
          fireServiceCalled) ||
        (exitConfirmed && estopPressed && alarmRaised &&
          (flammablesThreatened || emptyOutstanding ||
            (dischargedOnFire && endAt >= 40) || endAt >= 90))
      : isGasStation
      ? // Pool spreading/large (leave to fire crews), or empty, or a
        // serious attempt, or alarm + fuel isolated + people upwind
        // then withdrawing to the safe exit for the fire service.
        emptyOutstanding ||
        flammablesThreatened ||
        (dischargedOnFire && endAt >= 40) ||
        endAt >= 90 ||
        (alarmRaised && powerIsolated && exitConfirmed && endAt >= 30)
      : isWarehouse
      ? // Empty, or a serious attempt as the fire grows / smoke layer
        // drops, or a prolonged incident, or alarm raised + exit
        // confirmed then closing the fire door for the fire team.
        // Early withdrawal without that is giving up and fails.
        emptyOutstanding ||
        flammablesThreatened ||
        (dischargedOnFire && endAt >= 40) ||
        endAt >= 90 ||
        (alarmRaised && exitConfirmed && endAt >= 30)
      : emptyOutstanding ||
        (dischargedOnFire && endAt >= 45) ||
        (dischargedOnFire && powerIsolated && endAt >= 30) ||
        endAt >= 120);
  const unjustifiedWithdrawal = withdrawn && !correctWithdrawal && !criticalFail;

  if (options.requiresHeatIsolation && fireOut && !heatIsolated) {
    deduct("HEAT_NOT_ISOLATED", endAt);
  }
  if (isPanel && (fireOut || withdrawn)) {
    if (!alarmRaised) deduct("ALARM_NOT_RAISED", endAt);
    if (isIndustrial) {
      if (!estopPressed) deduct("ESTOP_NOT_PRESSED", endAt);
      if (!exitConfirmed) deduct("EXIT_NOT_CONFIRMED", endAt);
      if (!headcountDone) deduct("WORKERS_NOT_ACCOUNTED", endAt);
      if (!missingReported) deduct("MISSING_NOT_REPORTED", endAt);
      if (!fireServiceCalled) deduct("FIRE_SERVICE_NOT_CALLED", endAt);
      if (!powerIsolated) deduct("POWER_NOT_ISOLATED", endAt);
    } else if (isGasStation) {
      if (!exitConfirmed) deduct("EXIT_NOT_CONFIRMED", endAt);
      if (!powerIsolated) deduct("POWER_NOT_ISOLATED", endAt);
    } else if (isWarehouse) {
      if (!exitConfirmed) deduct("EXIT_NOT_CONFIRMED", endAt);
    } else if (!powerIsolated) deduct("POWER_NOT_ISOLATED", endAt);
  }
  if (isTransformer && (fireOut || withdrawn || timedOut) && !controlNotified) {
    deduct("CONTROL_NOT_NOTIFIED", endAt);
  }
  if (unjustifiedWithdrawal) deduct("UNJUSTIFIED_WITHDRAWAL", endAt);
  if (isPanel && emptyOutstanding && !fireOut && !correctWithdrawal) {
    deduct("EXTINGUISHER_EMPTY", emptyAtSeconds);
  }
  // Keep deductions in time order for the result breakdown.
  deductions.sort((a, b) => a.atSeconds - b.atSeconds);

  if (emptyOutstanding && !fireOut && !correctWithdrawal) {
    failReasonsAr.push("نفدت الطفاية والحريق ما زال مشتعلًا");
    failReasonsEn.push("The extinguisher ran empty with the fire still burning");
  }
  if (timedOut) {
    failReasonsAr.push("لم يُطفأ الحريق خلال وقت السيناريو (03:00)");
    failReasonsEn.push("The fire was not extinguished within the scenario time (03:00)");
  }
  if (unjustifiedWithdrawal) {
    failReasonsAr.push("انسحبت قبل محاولة جدية رغم أن الحريق كان قابلًا للتعامل معه");
    failReasonsEn.push("You withdrew before a serious attempt although the fire was fightable");
  }
  if (!fireOut && !correctWithdrawal && !timedOut && !emptyBeforeOut && !criticalFail && !withdrawn) {
    failReasonsAr.push("انتهى التدريب والحريق ما زال مشتعلًا");
    failReasonsEn.push("Training ended with the fire still burning");
  }

  const totalDeducted = deductions.reduce((sum, d) => sum + d.points, 0);
  const score = Math.max(0, Math.min(100, 100 + totalDeducted));
  if ((fireOut || correctWithdrawal) && score < passScore) {
    failReasonsAr.push(`الدرجة ${score} أقل من درجة النجاح ${passScore}`);
    failReasonsEn.push(`Score ${score} is below the pass mark ${passScore}`);
  }

  const passed =
    (fireOut || correctWithdrawal) &&
    !timedOut &&
    !criticalFail &&
    (!emptyOutstanding || correctWithdrawal || fireOut) &&
    score >= passScore;
  return {
    score,
    maxScore: 100,
    passed,
    fireOut,
    timedOut,
    criticalFail,
    withdrawn,
    correctWithdrawal,
    alarmRaised,
    powerIsolated,
    controlNotified,
    exitConfirmed,
    estopPressed,
    headcountDone,
    missingReported,
    fireServiceCalled,
    extinguisherType,
    failReasonsAr,
    failReasonsEn,
    deductions,
    durationSeconds,
  };
}
