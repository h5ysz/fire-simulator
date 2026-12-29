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
//   extinguisher empty, fire still burning .. -15 (mission incomplete)
//   fire not out within the scenario time ... mission not completed -50
// Pass/fail is the FINAL COMBINED score only (>= 70 passes): critical
// errors deduct -20 in the breakdown, never a hidden gate. Withdrawn /
// mission-incomplete (incl. late submission) caps the combined score
// at 69. Simulator-only result states mission accomplished or not.
//
// Electrical panel room (scenarioCode ELECTRICAL_PANEL_FIRE) adds:
//   alarm not raised ........................ -5 (fire out / withdrawn)
//   power not isolated ...................... -5 (fire out / withdrawn)
//   water discharged after isolation ........ -20 (wrong agent, ineffective)
//   water discharged on a LIVE panel ........ critical error (-20)
//   pin pulled on water, then swapped ....... -5
//   standing in the marked arc-flash zone ... -5 each, capped -10
//     (sustained >2 s in the zone while live = critical, client-emitted)
//   opening/touching the live panel ......... critical error (-20)
//   unjustified withdrawal (gave up) ........ withdrawn, capped 69
//   Withdrawal is never a solution («الانسحاب ماهو حل»): leaving before
//     completing the mission is «منسحب», never a pass.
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
//   by hand ................................. critical error (-20)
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
//   water on fuel (before OR after isolation) critical error (-20)
//   starting/moving a vehicle, driving through the pool, standing
//   in the pool/downwind zone >2 s .......... critical error (-20)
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
// Wooden archive room (WOODEN_ROOM_FIRE) — public evacuation, not
// extinguishing first: waste-bin fire spread to a wooden shelf in a
// public archive/library hall, ~8 visitors who do not know the
// building, a wheelchair visitor, a child hiding under a table
// separated from his mother, a clerk going back for documents, a
// visitor filming/blocking the corridor, one heading for the lift,
// and descending smoke that can cut off the main exit (reroute to
// the side exit). Sequence: alarm + shout directions -> direct the
// public to the usable exit -> assist wheelchair / reunite child /
// stop the clerk -> sweep if safe -> close the archive door from
// outside (contain) -> call the fire service -> water/ABC only last,
// small fire, exit behind, light smoke. Trainer defaults:
//   fighting before the public are all out .. -10 once (people first)
//   fighting before alarm ................... -10 once
//   alarm never raised ...................... -10 (archive value)
//   fire service never called ............... -5
//   water or ABC on Class A ................. correct (no critical agent)
//   CO2 deep-seated / wet chemical .......... -10 each (wrong class)
//   door not contained ...................... -10 on withdrawn/timeout
//     only — a fire put out early is not punished for the door, since
//     containment matters when leaving the fire to burn
//   wheelchair not assisted / child not reunited /
//     public not all out .................... -15 each (ended without)
//   clerk returning and never stopped ....... -10
//   person in hazard (filming blocking / heading for lift /
//     mother returning) ..................... -5 each, capped -10
//   smoke exposure (standing in descending smoke) -5 each, cap -10
//   lift used, windows broken, closing the door on yourself,
//   sending people to the smoke-cut exit, clerk reaching the
//   documents, staying in dense smoke, mother re-entering alone
//   ......................................... critical error (-20)
// Pass gates: score >= 70 AND no critical AND people_evacuated
// (ALL_OUT) AND wheelchair_assisted AND child_reunited. A correct
// withdrawal (all out + alarm + door contained + fire service
// called) passes with the fire still burning; withdrawing while
// people are still inside is unjustified (-20). A fire-out pass
// also requires everyone out.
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
  | "fire_service_called" // industrial/archive: fire service called from radio/report point
  | "people_directed" // archive: public directed (detail = personId | SHOUT | REROUTE_SIDE)
  | "person_hazard" // archive: detail = CLERK_RETURNING | FILMING_BLOCKING | LIFT_HEADING | MOTHER_RETURNING
  | "wheelchair_assisted" // archive: wheelchair visitor assisted to a step-free exit
  | "child_reunited" // archive: hidden child found and reunited with his mother
  | "clerk_stopped" // archive: clerk stopped from going back for documents
  | "door_contained" // archive: archive door closed from outside to contain the fire
  | "rooms_swept" // archive: rooms / under tables swept for anyone left behind
  | "main_exit_cut" // archive: smoke has cut off the main exit (reroute to the side exit)
  | "smoke_exposure" // archive: sustained standing in descending smoke
  | "people_evacuated" // archive: detail = ALL_OUT when every public member incl. wheelchair + child is out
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
  | "driving_deduction" // defensive driving: detail = "pts|reasonAr|reasonEn"
  | "driving_checkpoint" // defensive driving journey evidence: moved_off | distance:<m> | parked_secure
  | "mission_complete" // defensive driving terminal: arrived safely and finished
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
  | "WORKER_IN_HAZARD"
  | "DOOR_NOT_CONTAINED"
  | "WHEELCHAIR_NOT_ASSISTED"
  | "CHILD_NOT_REUNITED"
  | "CLERK_NOT_STOPPED"
  | "SMOKE_EXPOSURE"
  | "PEOPLE_NOT_EVACUATED"
  | "PERSON_IN_HAZARD"
  | "CRITICAL_ERROR"
  | "MISSION_NOT_COMPLETED"
  | "NO_MISSION_ACTION"
  | "ENDED_EARLY"
  | "DRIVING_DEDUCTION"
  | "LATE_SUBMISSION";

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
  /** Left before completing the mission: «منسحب / Withdrawn», never pass. */
  withdrawnStatus: boolean;
  /** Withdrawal met the safe-withdrawal conditions (can pass). */
  correctWithdrawal: boolean;
  /** Fire out or the room objective (evacuation/withdrawal) complete. */
  missionComplete: boolean;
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
  /** Archive: every public member (incl. wheelchair + child) is out. */
  peopleEvacuated: boolean;
  /** Archive: wheelchair visitor assisted to a step-free exit. */
  wheelchairAssisted: boolean;
  /** Archive: child found and reunited with his mother. */
  childReunited: boolean;
  /** Archive: archive door closed from outside to contain the fire. */
  doorContained: boolean;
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
  DRIVING_DEDUCTION: {
    points: -5,
    cap: -100,
    reasonAr: "خصم قيادة وقائية",
    reasonEn: "Defensive driving deduction",
  },
  LATE_SUBMISSION: {
    points: -50,
    cap: -100,
    reasonAr: "سُلّم السجل بعد انتهاء مهلة المحاولة بوقت طويل",
    reasonEn: "Log submitted long after the attempt deadline",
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
    reasonAr: "الخروج/الانسحاب قبل إكمال المهمة — الانسحاب ليس حلًا، لازم تواجه وتكمل",
    reasonEn: "Left/withdrew before completing the mission — withdrawal is not a solution; face and complete the task",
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
  DOOR_NOT_CONTAINED: {
    points: -10,
    cap: -10,
    reasonAr: "عدم إغلاق باب الأرشيف من الخارج بعد خروج الجميع لحصر الحريق والدخان — تركه مفتوحًا ينشر الدخان للممر",
    reasonEn: "Did not close the archive door from outside once everyone was out to contain the fire and smoke — left open it spreads smoke to the corridor",
  },
  WHEELCHAIR_NOT_ASSISTED: {
    points: -15,
    cap: -15,
    reasonAr: "ترك الزائرة على الكرسي المتحرك دون مساعدة لمخرج بلا درج",
    reasonEn: "Left the wheelchair visitor without assistance to a step-free exit",
  },
  CHILD_NOT_REUNITED: {
    points: -15,
    cap: -15,
    reasonAr: "عدم العثور على الطفل المختبئ ولمّه مع أمه",
    reasonEn: "Did not find the hidden child and reunite him with his mother",
  },
  CLERK_NOT_STOPPED: {
    points: -10,
    cap: -10,
    reasonAr: "عدم منع موظف الأرشيف من الرجوع نحو الرف المشتعل لإنقاذ الوثائق — لا وثائق تستحق حياة",
    reasonEn: "Did not stop the archive clerk going back toward the burning shelf for documents — no document is worth a life",
  },
  SMOKE_EXPOSURE: {
    points: -5,
    cap: -10,
    reasonAr: "الوقوف طويلًا في الدخان الهابط بدل الانخفاض تحته أو الخروج منه",
    reasonEn: "Stood too long in the descending smoke instead of staying low under it or getting out of it",
  },
  PEOPLE_NOT_EVACUATED: {
    points: -15,
    cap: -15,
    reasonAr: "انتهى الاختبار وليس كل الجمهور برا — الإخلاء الكامل هو قلب هذه الغرفة",
    reasonEn: "The test ended without all the public out — complete evacuation is the heart of this room",
  },
  PERSON_IN_HAZARD: {
    points: -5,
    cap: -10,
    reasonAr: "ترك شخص من الجمهور في خطر دون توجيه: يسد الممر للتصوير، أو يتجه للمصعد، أو أم ترجع وحدها",
    reasonEn: "Left a member of the public in hazard undirected: blocking the corridor filming, heading for the lift, or a mother going back alone",
  },
  CRITICAL_ERROR: {
    points: -20,
    cap: -20,
    reasonAr: "خطأ سلامة حرج — خصم كبير يظهر في التفصيل، والنجاح بالدرجة النهائية فقط",
    reasonEn: "Critical safety error — a large deduction shown in the breakdown; pass is by final score only",
  },
  MISSION_NOT_COMPLETED: {
    points: -50,
    cap: -50,
    reasonAr: "انتهت مدة المهمة قبل إطفاء الحريق أو إكمال هدف الغرفة (إخلاء الجميع والحصر/الإبلاغ)",
    reasonEn: "Mission time expired before the fire was extinguished or the room objective (everyone evacuated, headcount/report) was completed",
  },
  NO_MISSION_ACTION: {
    points: -25,
    cap: -25,
    reasonAr: "لم يواجه المهمة أصلًا — لا إنذار ولا عزل ولا إخلاء ولا محاولة إطفاء قبل انتهاء الوقت/الخروج",
    reasonEn: "Did not confront the task at all — no alarm, isolation, evacuation or extinguishing attempt before time expired / leaving",
  },
  ENDED_EARLY: {
    points: -40,
    cap: -40,
    reasonAr: "انتهت المحاولة مبكرًا قبل إكمال السيناريو",
    reasonEn: "Attempt ended early before completing the scenario",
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
  "HANDLING_FLAMMABLES",
  "ESTOP_NOT_PRESSED",
  "WORKERS_NOT_ACCOUNTED",
  "MISSING_NOT_REPORTED",
  "FIRE_SERVICE_NOT_CALLED",
  "WORKER_IN_HAZARD",
  "DOOR_NOT_CONTAINED",
  "WHEELCHAIR_NOT_ASSISTED",
  "CHILD_NOT_REUNITED",
  "CLERK_NOT_STOPPED",
  "SMOKE_EXPOSURE",
  "PEOPLE_NOT_EVACUATED",
  "PERSON_IN_HAZARD",
  "FIGHTING_FLAMMABLE_LIQUIDS",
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
  .filter((code) => !PANEL_ONLY_CODES.includes(code) && code !== "DRIVING_DEDUCTION" && code !== "LATE_SUBMISSION")
  .map((code) => ({ code, ...RULES[code] }));

/** Rubric rows for the electrical panel room (heat row replaced). */
export const SIM3D_PANEL_RUBRIC: Sim3dRubricRow[] = (Object.keys(RULES) as DeductionCode[])
  .filter(
    (code) =>
      code !== "DRIVING_DEDUCTION" &&
      code !== "LATE_SUBMISSION" &&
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
      code !== "WORKER_IN_HAZARD" &&
      code !== "DOOR_NOT_CONTAINED" &&
      code !== "WHEELCHAIR_NOT_ASSISTED" &&
      code !== "CHILD_NOT_REUNITED" &&
      code !== "CLERK_NOT_STOPPED" &&
      code !== "SMOKE_EXPOSURE" &&
      code !== "PEOPLE_NOT_EVACUATED" &&
      code !== "PERSON_IN_HAZARD",
  )
  .map((code) => ({ code, ...RULES[code] }));

export const SIM3D_PANEL_SCENARIO_CODE = "ELECTRICAL_PANEL_FIRE";
export const SIM3D_TRANSFORMER_SCENARIO_CODE = "ELECTRICAL_TRANSFORMER_FIRE";
export const SIM3D_WAREHOUSE_SCENARIO_CODE = "WAREHOUSE_FIRE";
export const SIM3D_GAS_STATION_SCENARIO_CODE = "GASOLINE_FIRE";
export const SIM3D_INDUSTRIAL_SCENARIO_CODE = "INDUSTRIAL_EQUIPMENT_FIRE";
export const SIM3D_ARCHIVE_SCENARIO_CODE = "WOODEN_ROOM_FIRE";
export const SIM3D_DRIVING_SCENARIO_CODE = "DEFENSIVE_DRIVING";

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
      code !== "DRIVING_DEDUCTION" &&
      code !== "LATE_SUBMISSION" &&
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
      code !== "WORKER_IN_HAZARD" &&
      code !== "DOOR_NOT_CONTAINED" &&
      code !== "WHEELCHAIR_NOT_ASSISTED" &&
      code !== "CHILD_NOT_REUNITED" &&
      code !== "CLERK_NOT_STOPPED" &&
      code !== "SMOKE_EXPOSURE" &&
      code !== "PEOPLE_NOT_EVACUATED" &&
      code !== "PERSON_IN_HAZARD",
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
  "HANDLING_FLAMMABLES",
  "SWAP_AFTER_PIN",
  "ARC_ZONE",
  "UNJUSTIFIED_WITHDRAWAL",
  "EXTINGUISHER_EMPTY",
  "ENDED_EARLY",
  "MISSION_NOT_COMPLETED",
  "NO_MISSION_ACTION",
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
  "SWAP_AFTER_PIN",
  "ARC_ZONE",
  "UNJUSTIFIED_WITHDRAWAL",
  "EXTINGUISHER_EMPTY",
  "ENDED_EARLY",
  "MISSION_NOT_COMPLETED",
  "NO_MISSION_ACTION",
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
  "SWAP_AFTER_PIN",
  "ARC_ZONE",
  "UNJUSTIFIED_WITHDRAWAL",
  "EXTINGUISHER_EMPTY",
  "ENDED_EARLY",
  "MISSION_NOT_COMPLETED",
  "NO_MISSION_ACTION",
];

/** Rubric rows for the industrial area (shared rules, own wording). */
export const SIM3D_INDUSTRIAL_RUBRIC: Sim3dRubricRow[] =
  SIM3D_INDUSTRIAL_DEDUCTION_CODES.map((code) => ({
    code,
    ...RULES[code],
    ...(INDUSTRIAL_RULE_OVERRIDES[code] ?? {}),
  }));

/**
 * Archive wording (and, for ALARM_NOT_RAISED, archive points) for
 * shared deduction codes. The public do not know the building, so
 * the alarm that starts their evacuation is worth -10 here, not
 * the -5 of the staff rooms.
 */
const ARCHIVE_RULE_OVERRIDES: Partial<
  Record<
    DeductionCode,
    { points?: number; cap?: number; reasonAr: string; reasonEn: string }
  >
> = {
  ALARM_NOT_RAISED: {
    points: -10,
    cap: -10,
    reasonAr: "عدم إطلاق إنذار الحريق — الجمهور لا يعرف المبنى والإنذار يبدأ إخلاءهم",
    reasonEn: "Did not raise the fire alarm — the public do not know the building and the alarm starts their evacuation",
  },
  FIGHT_BEFORE_EVACUATION: {
    reasonAr: "مكافحة الحريق قبل إخراج كل الجمهور — الأشخاص أولًا، الطفاية آخر شي",
    reasonEn: "Fought the fire before all the public were out — people first, the extinguisher last",
  },
  FIGHT_BEFORE_ALARM: {
    reasonAr: "مكافحة الحريق قبل إطلاق الإنذار وتوجيه الجمهور — الإنذار والإخلاء أولًا",
    reasonEn: "Fought the fire before raising the alarm and directing the public — alarm and evacuation first",
  },
  CO2_DEEP_SEATED: {
    reasonAr: "استخدام CO₂ على حريق ورق وخشب متعمق — لا يبرّد الجمر فيعيد الاشتعال؛ الصحيح ماء أو ABC",
    reasonEn: "Used CO₂ on a deep-seated paper/wood fire — it does not cool embers, re-ignition likely; water or ABC is correct",
  },
  WRONG_EXTINGUISHER_WET_CHEMICAL: {
    reasonAr: "استخدام الكيميائية الرطبة (فئة K لزيوت الطهي) على حريق ورق وخشب — طفاية خاطئة",
    reasonEn: "Used wet chemical (Class K, cooking oils) on a paper/wood fire — wrong extinguisher",
  },
  SWAP_AFTER_PIN: {
    reasonAr: "سحب مسمار طفاية ثم تبديلها بأخرى",
    reasonEn: "Pulled an extinguisher pin, then swapped to another extinguisher",
  },
  UNJUSTIFIED_WITHDRAWAL: {
    reasonAr: "الانسحاب والجمهور ما زال داخل المبنى — لا تترك الناس خلفك",
    reasonEn: "Withdrew while the public were still inside the building — never leave people behind",
  },
};

/**
 * Every deduction code the archive scoring can emit; the displayed
 * rubric is derived from this list and a test asserts they match.
 * There is no critical extinguisher agent in this room (water is
 * correct on Class A), so there is no water/isolation row.
 */
export const SIM3D_ARCHIVE_DEDUCTION_CODES: DeductionCode[] = [
  "HOSE_BEFORE_PIN",
  "SQUEEZE_BEFORE_PIN",
  "SQUEEZE_BEFORE_HOSE",
  "AIM_TOP",
  "TOO_CLOSE",
  "WASTE_AGENT",
  "NO_SWEEP",
  "FIGHT_BEFORE_EVACUATION",
  "FIGHT_BEFORE_ALARM",
  "ALARM_NOT_RAISED",
  "PEOPLE_NOT_EVACUATED",
  "WHEELCHAIR_NOT_ASSISTED",
  "CHILD_NOT_REUNITED",
  "CLERK_NOT_STOPPED",
  "PERSON_IN_HAZARD",
  "SMOKE_EXPOSURE",
  "DOOR_NOT_CONTAINED",
  "FIRE_SERVICE_NOT_CALLED",
  "CO2_DEEP_SEATED",
  "WRONG_EXTINGUISHER_WET_CHEMICAL",
  "SWAP_AFTER_PIN",
  "UNJUSTIFIED_WITHDRAWAL",
  "EXTINGUISHER_EMPTY",
  "ENDED_EARLY",
  "MISSION_NOT_COMPLETED",
  "NO_MISSION_ACTION",
];

/** Rubric rows for the wooden archive room (shared rules, own wording). */
export const SIM3D_ARCHIVE_RUBRIC: Sim3dRubricRow[] =
  SIM3D_ARCHIVE_DEDUCTION_CODES.map((code) => ({
    code,
    ...RULES[code],
    ...(ARCHIVE_RULE_OVERRIDES[code] ?? {}),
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
  LIFT_USED: {
    ar: "استخدام المصعد أثناء الحريق — قد يتوقف ويحبس من فيه في الدخان؛ الدرج والمخارج فقط",
    en: "Used the lift during the fire — it can stop and trap people in smoke; stairs and exits only",
  },
  WINDOW_BROKEN: {
    ar: "كسر النوافذ — يغذي الحريق بالهواء ويشعل الرفوف أسرع",
    en: "Broke windows — it feeds the fire with air and makes the shelving burn faster",
  },
  CLOSED_SELF_IN: {
    ar: "إغلاق باب الأرشيف على النفس داخلًا مع الحريق والدخان",
    en: "Closed the archive door on yourself inside with the fire and smoke",
  },
  SENT_TO_CUT_EXIT: {
    ar: "إرسال الجمهور إلى مخرج قطعه الدخان بدل تحويلهم للمخرج الجانبي الصالح",
    en: "Sent the public to an exit cut off by smoke instead of rerouting them to the usable side exit",
  },
  CLERK_REACHED_DOCUMENTS: {
    ar: "ترك موظف الأرشيف يصل للوثائق عند الرف المشتعل — لا وثائق تستحق حياة",
    en: "Let the archive clerk reach the documents at the burning shelf — no document is worth a life",
  },
  STAYED_IN_DENSE_SMOKE: {
    ar: "البقاء واقفًا في الدخان الكثيف حتى قطع طريق الهروب",
    en: "Stayed standing in dense smoke until the escape route was cut off",
  },
  MOTHER_REENTERED: {
    ar: "ترك الأم ترجع وحدها داخل الدخان بحثًا عن طفلها بدل لمّهما معًا بأمان",
    en: "Let the mother re-enter the smoke alone to search for her child instead of reuniting them safely",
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
  // Default duration follows the room, not a flat 180s: gas/transformer/
  // warehouse run 240s and industrial/archive 300s, so a fire put out
  // at 200s in the gas station is complete, not a timeout.
  const scenarioSeconds =
    options.scenarioSeconds ??
    (options.scenarioCode === SIM3D_GAS_STATION_SCENARIO_CODE ||
    options.scenarioCode === SIM3D_TRANSFORMER_SCENARIO_CODE ||
    options.scenarioCode === SIM3D_WAREHOUSE_SCENARIO_CODE
      ? 240
      : options.scenarioCode === SIM3D_INDUSTRIAL_SCENARIO_CODE ||
          options.scenarioCode === SIM3D_ARCHIVE_SCENARIO_CODE
        ? 300
        : SIM3D_SCENARIO_SECONDS);
  const ordered = [...events].sort((a, b) => a.atSeconds - b.atSeconds);
  if (options.scenarioCode === SIM3D_DRIVING_SCENARIO_CODE) {
    return scoreDrivingEvents(ordered, passScore);
  }
  const isTransformer =
    options.scenarioCode === SIM3D_TRANSFORMER_SCENARIO_CODE;
  const isWarehouse =
    options.scenarioCode === SIM3D_WAREHOUSE_SCENARIO_CODE;
  const isGasStation =
    options.scenarioCode === SIM3D_GAS_STATION_SCENARIO_CODE;
  const isIndustrial =
    options.scenarioCode === SIM3D_INDUSTRIAL_SCENARIO_CODE;
  const isArchive =
    options.scenarioCode === SIM3D_ARCHIVE_SCENARIO_CODE;
  const isPanel =
    options.scenarioCode === SIM3D_PANEL_SCENARIO_CODE ||
    isTransformer ||
    isWarehouse ||
    isGasStation ||
    isIndustrial ||
    isArchive ||
    ordered.some((e) =>
      ["alarm_raised", "power_isolated", "extinguisher_chosen", "withdrawn", "agent_on_fire"].includes(e.type),
    );

  const deductions: Sim3dDeduction[] = [];
  const deductedByCode = new Map<DeductionCode, number>();
  const deduct = (code: DeductionCode, atSeconds: number) => {
    const rule = RULES[code];
    // Archive overrides may carry their own points/cap (alarm -10).
    const wording = isTransformer
      ? { ...rule, ...(TRANSFORMER_RULE_OVERRIDES[code] ?? {}) }
      : isWarehouse
        ? { ...rule, ...(WAREHOUSE_RULE_OVERRIDES[code] ?? {}) }
        : isGasStation
          ? { ...rule, ...(GAS_STATION_RULE_OVERRIDES[code] ?? {}) }
          : isIndustrial
            ? { ...rule, ...(INDUSTRIAL_RULE_OVERRIDES[code] ?? {}) }
            : isArchive
              ? { ...rule, ...(ARCHIVE_RULE_OVERRIDES[code] ?? {}) }
              : rule;
    const already = deductedByCode.get(code) ?? 0;
    if (already <= wording.cap) return; // category cap reached
    const points = Math.max(wording.points, wording.cap - already);
    deductedByCode.set(code, already + points);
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
  let peopleEvacuated = false;
  let wheelchairAssisted = false;
  let childReunited = false;
  let clerkStopped = false;
  let clerkReturning = false;
  let doorContained = false;
  let endedEarly = false;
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
  const addCritical = (detail: string | undefined, atSeconds = 0) => {
    if (criticalFail) return;
    criticalFail = true;
    const known = detail ? CRITICAL_REASONS[detail] : undefined;
    failReasonsAr.push(known?.ar ?? detail ?? "خطأ حرج يهدد السلامة");
    failReasonsEn.push(known?.en ?? "Critical safety error");
    deduct("CRITICAL_ERROR", atSeconds);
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
      case "people_directed":
      case "rooms_swept":
      case "main_exit_cut":
        // Direction/sweep/exit-loss are recorded for the debrief;
        // scoring bites on the outcomes (people out, hazards) below.
        break;
      case "person_hazard":
        if (isArchive) {
          if (event.detail === "CLERK_RETURNING") {
            // Deducted at the end only if he was never stopped.
            clerkReturning = true;
          } else {
            // FILMING_BLOCKING / LIFT_HEADING / MOTHER_RETURNING.
            deduct("PERSON_IN_HAZARD", event.atSeconds);
          }
        }
        break;
      case "wheelchair_assisted":
        wheelchairAssisted = true;
        break;
      case "child_reunited":
        childReunited = true;
        break;
      case "clerk_stopped":
        clerkStopped = true;
        break;
      case "door_contained":
        doorContained = true;
        break;
      case "smoke_exposure":
        if (isArchive) deduct("SMOKE_EXPOSURE", event.atSeconds);
        break;
      case "people_evacuated":
        // Only ALL_OUT counts: every public member, wheelchair
        // visitor and child included, is outside.
        if (event.detail === "ALL_OUT") peopleEvacuated = true;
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
          if (flammablesInvolved) addCritical("HANDLING_FLAMMABLES", event.atSeconds);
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
          (extinguisherType === "WATER" || isWarehouse || isGasStation || isIndustrial || isArchive)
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
        if (isArchive) {
          // People first, alarm first; the extinguisher is last.
          if (!peopleEvacuated) deduct("FIGHT_BEFORE_EVACUATION", event.atSeconds);
          if (!alarmRaised) deduct("FIGHT_BEFORE_ALARM", event.atSeconds);
          // Water / ABC are correct on Class A — no critical agent
          // in this room. CO2 cannot cool deep-seated embers and
          // wet chemical is a cooking-oil agent: wrong class.
          if (agent === "CO2") deduct("CO2_DEEP_SEATED", event.atSeconds);
          if (agent === "WET_CHEMICAL") {
            deduct("WRONG_EXTINGUISHER_WET_CHEMICAL", event.atSeconds);
          }
        } else if (isIndustrial) {
          if (!exitConfirmed) deduct("FIGHT_BEFORE_EVACUATION", event.atSeconds);
          if (!alarmRaised) deduct("FIGHT_BEFORE_ALARM", event.atSeconds);
          if (agent === "WATER" || agent === "WATER_JET") {
            // Water jet on hydraulic oil is critical before AND after isolation.
            addCritical("WATER_ON_HYDRAULIC_OIL", event.atSeconds);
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
        } else if (isGasStation) {
          if (!alarmRaised) deduct("FIGHT_BEFORE_ALARM", event.atSeconds);
          if (!exitConfirmed) deduct("FIGHT_BEFORE_EVACUATION", event.atSeconds);
          if (agent === "WATER" || agent === "WATER_JET") {
            // Water on fuel is critical before AND after isolation.
            addCritical("WATER_ON_FUEL", event.atSeconds);
          } else {
            if (!powerIsolated) deduct("SPRAY_BEFORE_ISOLATION", event.atSeconds);
            if (agent === "CO2") deduct("CO2_DEEP_SEATED", event.atSeconds);
            // Foam AFFF / ABC are correct on a small Class B fire.
          }
        } else if (isWarehouse) {
          if (!alarmRaised) deduct("FIGHT_BEFORE_ALARM", event.atSeconds);
          // Water / ABC are correct on the small Class A fire.
          if (agent === "CO2") deduct("CO2_DEEP_SEATED", event.atSeconds);
          if (agent === "WET_CHEMICAL") {
            deduct("WRONG_EXTINGUISHER_WET_CHEMICAL", event.atSeconds);
          }
        } else if (agent === "WATER") {
          if (!powerIsolated) {
            addCritical(
              isTransformer ? "WATER_ON_LIVE_TRANSFORMER" : "WATER_ON_LIVE_PANEL",
              event.atSeconds,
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
          addCritical("HAND_IN_MIST_VALVE", event.atSeconds);
        } else if (isGasStation) {
          addCritical("VEHICLE_STARTED_OR_MOVED", event.atSeconds);
        } else if (isWarehouse) {
          // Warehouse: trying to move the burning stock is critical.
          addCritical("MOVING_BURNING_STOCK", event.atSeconds);
        } else if (!powerIsolated) {
          // Transformer: touching while live OR still burning is
          // critical (the client also emits the critical_error code).
          addCritical(isTransformer ? "TRANSFORMER_TOUCHED_LIVE" : "PANEL_OPENED_LIVE", event.atSeconds);
        } else if (isTransformer && event.detail === "BURNING") {
          addCritical("TRANSFORMER_TOUCHED_LIVE", event.atSeconds);
        }
        break;
      case "critical_error":
        addCritical(event.detail, event.atSeconds);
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
        addCritical(event.detail, event.atSeconds);
        durationSeconds = durationSeconds ?? event.atSeconds;
        break;
      case "ended_early":
        endedEarly = true;
        durationSeconds = durationSeconds ?? event.atSeconds;
        break;
      case "extinguisher_lifted":
        if (event.detail) extinguisherType = event.detail;
        break;
    }
  }

  const endAt = durationSeconds ?? scenarioSeconds;
  // Yaser: «الانسحاب ماهو حل» — withdrawal/leaving is NEVER a
  // successful completion. Fire rooms: extinguish the fire. People
  // rooms: complete the evacuation + containment/report objective
  // (that completion is the mission, not leaving). correctWithdrawal
  // is kept in the outcome shape for compatibility and is always
  // false now.
  const peopleObjectiveComplete =
    (isArchive && peopleEvacuated && alarmRaised && doorContained && fireServiceCalled) ||
    (isIndustrial && exitConfirmed && headcountDone && missingReported && estopPressed && powerIsolated && alarmRaised && fireServiceCalled);
  const correctWithdrawal = false;
  const unjustifiedWithdrawal = withdrawn && !fireOut && !peopleObjectiveComplete;

  if (options.requiresHeatIsolation && (fireOut || timedOut) && !heatIsolated) {
    deduct("HEAT_NOT_ISOLATED", endAt);
  }
  if (isPanel && (fireOut || withdrawn || timedOut)) {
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
    } else if (isArchive) {
      // Archive end-of-test rows are applied just below, on every
      // ending (fire out / withdrawn / timeout / ended early).
    } else if (isWarehouse) {
      if (!exitConfirmed) deduct("EXIT_NOT_CONFIRMED", endAt);
    } else if (!powerIsolated) deduct("POWER_NOT_ISOLATED", endAt);
  }
  if (isArchive && (fireOut || withdrawn || timedOut || endedEarly)) {
    // Cap-shared with the block above, so the alarm row (archive
    // -10) is never double-counted.
    if (!alarmRaised) deduct("ALARM_NOT_RAISED", endAt);
    if (!fireServiceCalled) deduct("FIRE_SERVICE_NOT_CALLED", endAt);
    if (!peopleEvacuated) deduct("PEOPLE_NOT_EVACUATED", endAt);
    if (!wheelchairAssisted) deduct("WHEELCHAIR_NOT_ASSISTED", endAt);
    if (!childReunited) deduct("CHILD_NOT_REUNITED", endAt);
    if (clerkReturning && !clerkStopped) deduct("CLERK_NOT_STOPPED", endAt);
    // Containment is expected when leaving the fire to burn
    // (withdrawn/timeout), not when it was put out early.
    if ((withdrawn || timedOut) && !doorContained) {
      deduct("DOOR_NOT_CONTAINED", endAt);
    }
  }
  if (isTransformer && (fireOut || withdrawn || timedOut) && !controlNotified) {
    deduct("CONTROL_NOT_NOTIFIED", endAt);
  }
  // People rooms (industrial/archive): fire-out alone is NOT the
  // mission — everyone out/accounted + containment/report is.
  // Archive can complete without extinguishing (people + door +
  // report); industrial likewise needs its full people objective.
  const missionComplete =
    isArchive || isIndustrial ? peopleObjectiveComplete : fireOut || peopleObjectiveComplete;
  if ((timedOut || unjustifiedWithdrawal || endedEarly) && !missionComplete) {
    deduct("MISSION_NOT_COMPLETED", endAt);
    const confronted = ordered.some((e) =>
      ["alarm_raised", "power_isolated", "heat_isolated", "control_notified", "exit_confirmed",
       "estop_pressed", "headcount_done", "missing_reported", "fire_service_called",
       "people_evacuated", "people_directed", "workers_directed", "door_contained",
       "extinguisher_chosen", "extinguisher_lifted", "agent_on_fire"].includes(e.type),
    );
    if (!confronted) deduct("NO_MISSION_ACTION", endAt);
  }
  if (unjustifiedWithdrawal) deduct("UNJUSTIFIED_WITHDRAWAL", endAt);
  if (endedEarly) deduct("ENDED_EARLY", endAt);
  if (isPanel && emptyOutstanding && !missionComplete) {
    deduct("EXTINGUISHER_EMPTY", emptyAtSeconds);
  }
  // Keep deductions in time order for the result breakdown.
  deductions.sort((a, b) => a.atSeconds - b.atSeconds);

  if (emptyOutstanding && !missionComplete) {
    failReasonsAr.push("نفدت الطفاية والحريق ما زال مشتعلًا");
    failReasonsEn.push("The extinguisher ran empty with the fire still burning");
  }
  if (timedOut) {
    const clock = `${String(Math.floor(scenarioSeconds / 60)).padStart(2, "0")}:${String(scenarioSeconds % 60).padStart(2, "0")}`;
    failReasonsAr.push(
      isArchive
        ? `انتهى وقت السيناريو (${clock}) قبل إكمال الإخلاء والحصر والبلاغ`
        : `لم يُطفأ الحريق خلال وقت السيناريو (${clock})`,
    );
    failReasonsEn.push(
      isArchive
        ? `The scenario time (${clock}) ran out before evacuation, containment and the call were complete`
        : `The fire was not extinguished within the scenario time (${clock})`,
    );
  }
  if (unjustifiedWithdrawal) {
    failReasonsAr.push(
      isArchive
        ? "انسحبت والجمهور ما زال داخل المبنى — الإخلاء الكامل أولًا"
        : "انسحبت قبل محاولة جدية رغم أن الحريق كان قابلًا للتعامل معه",
    );
    failReasonsEn.push(
      isArchive
        ? "You withdrew while the public were still inside — complete evacuation first"
        : "You withdrew before a serious attempt although the fire was fightable",
    );
  }
  // Archive missing-objective reasons, named plainly when an ending
  // (fire out / withdrawn) is missing one of them.
  if (isArchive && (fireOut || withdrawn) && !criticalFail) {
    if (!peopleEvacuated) {
      failReasonsAr.push("ليس كل الجمهور برا");
      failReasonsEn.push("Not all the public are out");
    }
    if (!wheelchairAssisted) {
      failReasonsAr.push("الزائرة على الكرسي المتحرك لم تُساعَد للخروج");
      failReasonsEn.push("The wheelchair visitor was not assisted out");
    }
    if (!childReunited) {
      failReasonsAr.push("الطفل لم يُلمّ مع أمه");
      failReasonsEn.push("The child was not reunited with his mother");
    }
    if (withdrawn && peopleEvacuated && !peopleObjectiveComplete) {
      if (!alarmRaised) {
        failReasonsAr.push("الإنذار لم يُطلق قبل الانسحاب");
        failReasonsEn.push("The alarm was not raised before withdrawing");
      }
      if (!doorContained) {
        failReasonsAr.push("باب الأرشيف لم يُغلق من الخارج لحصر الحريق قبل الانسحاب");
        failReasonsEn.push("The archive door was not closed from outside to contain the fire before withdrawing");
      }
      if (!fireServiceCalled) {
        failReasonsAr.push("لم يتم الاتصال بالإطفاء قبل الانسحاب");
        failReasonsEn.push("The fire service was not called before withdrawing");
      }
    }
  }
  if (!missionComplete && !timedOut && !emptyBeforeOut && !criticalFail && !withdrawn) {
    failReasonsAr.push("انتهى التدريب والحريق ما زال مشتعلًا");
    failReasonsEn.push("Training ended with the fire still burning");
  }

  const totalDeducted = deductions.reduce((sum, d) => sum + d.points, 0);
  const score = Math.max(0, Math.min(100, 100 + totalDeducted));
  // No pass-threshold wording on the simulator result: pass/fail is
  // the final combined score after the questions.

  // Yaser's rule (2026-12-19): pass/fail is the score only. Critical
  // errors, fire not out, timeout and archive people gates are
  // deductions/feedback in the breakdown — never hidden gates that
  // turn a >=70 score into FAIL.
  const passed = score >= passScore;
  return {
    score,
    maxScore: 100,
    passed,
    fireOut,
    timedOut,
    criticalFail,
    withdrawn,
    withdrawnStatus: withdrawn && !missionComplete,
    correctWithdrawal,
    missionComplete,
    alarmRaised,
    powerIsolated,
    controlNotified,
    exitConfirmed,
    estopPressed,
    headcountDone,
    missingReported,
    fireServiceCalled,
    peopleEvacuated,
    wheelchairAssisted,
    childReunited,
    doorContained,
    extinguisherType,
    failReasonsAr,
    failReasonsEn,
    deductions,
    durationSeconds,
  };
}

/**
 * Whether the room objective is genuinely complete, for showing the
 * trainee's «تم الإطفاء / اكتملت المهمة — إنهاء» button. Fire-out is
 * client state (intensity), so this covers the evacuation/withdrawal
 * objective: it scores a provisional withdrawal (critical errors
 * stripped — they deduct, they do not trap the trainee) and requires
 * the full people sequence in archive/industrial. Callers gate the
 * other rooms on the trainee actually reaching the exit/withdrawal
 * point, so this never becomes an early end-test button.
 */

/**
 * Defensive Driving (one long journey, SAF18): the driving simulator
 * emits one driving_deduction event per scored error
 * (detail = "pts|reasonAr|reasonEn") and a terminal event:
 * mission_complete (arrived), withdrawn, timeout or critical
 * (accident). Server re-scores from the log: start 100 minus
 * deductions (each validated 1..60, total capped at 100). Leaving /
 * timing out / accident before arrival always carries at least the
 * mission-not-completed -50, so idle or withdrawn can never reach a
 * combined pass. Pass/fail itself stays combined-score-only (>=70).
 */
function scoreDrivingEvents(ordered: Sim3dEvent[], passScore: number): Sim3dScoreOutcome {
  const deductions: Sim3dDeduction[] = [];
  let total = 0;
  for (const event of ordered) {
    if (event.type !== "driving_deduction") continue;
    const [ptsRaw, reasonAr, reasonEn] = (event.detail ?? "").split("|");
    const pts = Math.min(60, Math.max(0, Math.round(Number(ptsRaw) || 0)));
    if (pts === 0 || total >= 100) continue;
    const applied = Math.min(pts, 100 - total);
    total += applied;
    deductions.push({
      code: "DRIVING_DEDUCTION",
      points: -applied,
      atSeconds: event.atSeconds,
      reasonAr: (reasonAr || "خصم قيادة وقائية").slice(0, 200),
      reasonEn: (reasonEn || "Defensive driving deduction").slice(0, 200),
    });
  }
  const last = ordered[ordered.length - 1];
  // Arrival must carry journey evidence, not a bare terminal event:
  // moved off, covered the route distance, parked securely, and a
  // plausible journey duration. A crafted clean log scores as
  // mission-not-completed instead of 100.
  const checkpoints = ordered.filter((e) => e.type === "driving_checkpoint");
  const distance = Math.max(
    0,
    ...checkpoints.map((e) => {
      const match = /^distance:(\d+)$/.exec(e.detail ?? "");
      return match ? Number(match[1]) : 0;
    }),
  );
  const journeyEvidence =
    checkpoints.some((e) => e.detail === "moved_off") &&
    distance >= 3400 &&
    checkpoints.some((e) => e.detail === "parked_secure") &&
    (last?.atSeconds ?? 0) >= 90;
  const arrived = last?.type === "mission_complete" && journeyEvidence;
  const withdrawn = last?.type === "withdrawn";
  const timedOut = last?.type === "timeout";
  const criticalFail = last?.type === "critical";
  if (!arrived && total < 50) {
    const applied = 50 - total;
    total += applied;
    deductions.push({
      code: "MISSION_NOT_COMPLETED",
      points: -applied,
      atSeconds: last?.atSeconds ?? 0,
      reasonAr: withdrawn
        ? "انسحبت قبل إكمال الرحلة والوصول — المهمة لم تكتمل"
        : "لم تكمل الرحلة ولم تصل — المهمة لم تكتمل",
      reasonEn: withdrawn
        ? "Withdrew before completing the journey — mission not completed"
        : "Did not complete the journey — mission not completed",
    });
  }
  const score = Math.max(0, 100 - total);
  return {
    score,
    maxScore: 100,
    passed: score >= passScore,
    fireOut: false,
    timedOut,
    criticalFail,
    withdrawn,
    withdrawnStatus: withdrawn,
    correctWithdrawal: false,
    missionComplete: arrived,
    alarmRaised: false,
    powerIsolated: false,
    controlNotified: false,
    exitConfirmed: false,
    estopPressed: false,
    headcountDone: false,
    missingReported: false,
    fireServiceCalled: false,
    peopleEvacuated: false,
    wheelchairAssisted: false,
    childReunited: false,
    doorContained: false,
    extinguisherType: null,
    failReasonsAr: withdrawn
      ? ["خرجت قبل الوصول — النتيجة «منسحب» وليست نجاحًا"]
      : criticalFail
        ? ["انتهت الرحلة بحادث قبل الوصول"]
        : timedOut
          ? ["انتهى الوقت قبل إكمال الرحلة"]
          : [],
    failReasonsEn: withdrawn
      ? ["Left before arriving — result is Withdrawn, never a pass"]
      : criticalFail
        ? ["The journey ended in an accident before arrival"]
        : timedOut
          ? ["Time ran out before completing the journey"]
          : [],
    deductions,
    durationSeconds: last ? Math.round(last.atSeconds) : null,
  };
}

export function sim3dObjectiveReady(
  events: Sim3dEvent[],
  options: { scenarioCode?: string; scenarioSeconds?: number; elapsedSeconds: number },
): boolean {
  const clean = events.filter(
    (e) => e.type !== "critical_error" && e.type !== "critical" &&
      e.type !== "fire_out" && e.type !== "timeout" && e.type !== "withdrawn" &&
      e.type !== "ended_early" && e.type !== "extinguisher_empty",
  );
  const outcome = scoreSim3dEvents(
    [...clean, { type: "withdrawn", atSeconds: options.elapsedSeconds }],
    { scenarioCode: options.scenarioCode, scenarioSeconds: options.scenarioSeconds },
  );
  if (options.scenarioCode === SIM3D_ARCHIVE_SCENARIO_CODE) {
    return outcome.peopleEvacuated && outcome.alarmRaised && outcome.doorContained && outcome.fireServiceCalled;
  }
  if (options.scenarioCode === SIM3D_INDUSTRIAL_SCENARIO_CODE) {
    return outcome.exitConfirmed && outcome.headcountDone && outcome.missingReported &&
      outcome.estopPressed && outcome.powerIsolated && outcome.alarmRaised && outcome.fireServiceCalled;
  }
  return false; // fire rooms: only extinguishing completes the mission
}
