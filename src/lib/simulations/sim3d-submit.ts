// GCC LAB Fire Simulator — 3D simulator submission validation/mapping
// =====================================================================
// Pure helpers for the trainee 3D submit endpoint. The client sends ONLY
// the event log + how the run ended; it never sends a score. The server
// validates the log shape here, re-scores it with scoreSim3dEvents, and
// maps the outcome onto the existing SimulationAttempt/SimulationResult
// fields (no schema change). Kept framework/DB-free so it is unit-tested
// directly, like grading.ts and sim3d-scoring.ts.

import { gradeForPercent, type Grade } from "./grading";
import {
  SIM3D_PASS_SCORE,
  scoreSim3dEvents,
  type Sim3dEvent,
  type Sim3dEventType,
  type Sim3dScoreOutcome,
} from "./sim3d-scoring";

export type Sim3dEndedBy =
  | "fire_out"
  | "timeout"
  | "ended_early"
  | "extinguisher_empty"
  | "withdrawn" // panel room: evacuated through the exit (may pass)
  | "critical"; // run ended by a critical safety error

export const SIM3D_MAX_EVENTS = 500;
export const SIM3D_MAX_BODY_BYTES = 64 * 1024;
/** Event timestamps may overshoot the scenario clock by this much (frame
 *  rounding on the timeout tick) and still be a sane log. */
export const SIM3D_TIME_TOLERANCE_SECONDS = 5;

const EVENT_TYPES: ReadonlySet<string> = new Set<Sim3dEventType>([
  "extinguisher_lifted",
  "pin_removed",
  "hose_grabbed",
  "squeeze_attempt",
  "aim_top",
  "too_close",
  "waste_agent",
  "no_sweep",
  "heat_isolated",
  "alarm_raised",
  "power_isolated",
  "control_notified",
  "exit_confirmed",
  "flammables_threatened",
  "flammables_involved",
  "flammables_handled",
  "estop_pressed",
  "workers_directed",
  "worker_hazard",
  "headcount_done",
  "missing_reported",
  "fire_service_called",
  "people_directed",
  "person_hazard",
  "wheelchair_assisted",
  "child_reunited",
  "clerk_stopped",
  "door_contained",
  "rooms_swept",
  "main_exit_cut",
  "smoke_exposure",
  "people_evacuated",
  "extinguisher_chosen",
  "extinguisher_swapped",
  "agent_on_fire",
  "agent_empty",
  "arc_zone",
  "panel_open_attempt",
  "critical_error",
  "extinguisher_empty",
  "fire_out",
  "timeout",
  "withdrawn",
  "critical",
  "ended_early",
  "driving_deduction",
  "driving_checkpoint",
  "mission_complete",
]);

const TERMINAL_TYPES: ReadonlySet<string> = new Set([
  "mission_complete",
  "fire_out",
  "timeout",
  "ended_early",
  "extinguisher_empty",
  "withdrawn",
  "critical",
]);

export class Sim3dValidationError extends Error {
  code: string;
  status: number;
  constructor(message: string, code: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/** Reads a submit request body with a hard size bound before JSON parsing. */
export async function readSim3dBody(request: Request): Promise<unknown> {
  const text = await request.text();
  if (new TextEncoder().encode(text).length > SIM3D_MAX_BODY_BYTES) {
    throw new Sim3dValidationError("Event log payload is too large", "PAYLOAD_TOO_LARGE", 413);
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Sim3dValidationError("Submission body must be valid JSON", "INVALID_JSON", 400);
  }
}

export interface Sim3dSubmission {
  events: Sim3dEvent[];
  endedBy: Sim3dEndedBy;
}

function invalid(message: string): never {
  throw new Sim3dValidationError(message, "INVALID_EVENT_LOG", 400);
}

/**
 * Validates an untrusted submit body. Unknown fields are stripped, never
 * trusted: the returned events are rebuilt field by field, so a client
 * cannot smuggle a score, a pass flag, or extra state into storage.
 */
export function validateSim3dSubmission(
  body: unknown,
  options: { scenarioSeconds: number },
): Sim3dSubmission {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    invalid("Submission body must be an object with an event log");
  }
  const { events: rawEvents, endedBy } = body as { events?: unknown; endedBy?: unknown };

  if (typeof endedBy !== "string" || !TERMINAL_TYPES.has(endedBy)) {
    invalid("endedBy must be one of mission_complete, fire_out, timeout, ended_early, extinguisher_empty, withdrawn, critical");
  }
  if (!Array.isArray(rawEvents) || rawEvents.length === 0) {
    invalid("Event log is missing or empty");
  }
  if (rawEvents.length > SIM3D_MAX_EVENTS) {
    invalid(`Event log exceeds ${SIM3D_MAX_EVENTS} events`);
  }

  const maxSeconds = options.scenarioSeconds + SIM3D_TIME_TOLERANCE_SECONDS;
  const events: Sim3dEvent[] = [];
  let previousSeconds = 0;
  let terminalCount = 0;

  for (const raw of rawEvents) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      invalid("Every event must be an object");
    }
    const candidate = raw as Record<string, unknown>;
    const type = candidate.type;
    if (typeof type !== "string" || !EVENT_TYPES.has(type)) {
      invalid(`Unknown event type: ${String(type)}`);
    }
    const atSeconds = candidate.atSeconds;
    if (
      typeof atSeconds !== "number" ||
      !Number.isFinite(atSeconds) ||
      atSeconds < 0 ||
      atSeconds > maxSeconds
    ) {
      invalid("Event timestamps must be within the scenario window");
    }
    if (atSeconds < previousSeconds) {
      invalid("Event timestamps must be monotonic");
    }
    previousSeconds = atSeconds;
    if (TERMINAL_TYPES.has(type)) terminalCount += 1;

    const event: Sim3dEvent = { type: type as Sim3dEventType, atSeconds };
    if (candidate.pinRemoved !== undefined) {
      if (typeof candidate.pinRemoved !== "boolean") invalid("pinRemoved must be a boolean");
      event.pinRemoved = candidate.pinRemoved;
    }
    if (candidate.hoseGrabbed !== undefined) {
      if (typeof candidate.hoseGrabbed !== "boolean") invalid("hoseGrabbed must be a boolean");
      event.hoseGrabbed = candidate.hoseGrabbed;
    }
    if (candidate.detail !== undefined) {
      if (typeof candidate.detail !== "string" || candidate.detail.length > 500) {
        invalid("Event detail must be a short string");
      }
      event.detail = candidate.detail;
    }
    events.push(event);
  }

  // The simulator emits exactly one terminal event, as the last event,
  // and it is how the run ended. Anything else is a malformed log.
  const last = events[events.length - 1];
  if (terminalCount !== 1 || last.type !== endedBy) {
    invalid("Event log must end with exactly one terminal event matching endedBy");
  }

  return { events, endedBy: endedBy as Sim3dEndedBy };
}

export interface Sim3dResultMapping {
  outcome: Sim3dScoreOutcome;
  /** SimulationAttempt fields. */
  attempt: {
    score: number;
    maxScore: number;
    scorePercent: number;
    passed: boolean;
    criticalFail: boolean;
    timedOut: boolean;
    durationSec: number | null;
    answers: string;
  };
  /** SimulationResult fields (JSON strings, existing formats). */
  result: {
    scorePercent: number;
    passed: boolean;
    grade: Grade;
    criticalFail: boolean;
    criticalErrors: string;
    competencies: string;
    strengths: string;
    weaknesses: string;
  };
}

const COMPETENCY_BUCKETS: Array<{
  type: string;
  en: string;
  ar: string;
  deductionCodes: string[];
}> = [
  {
    type: "SEQUENCE",
    en: "Correct procedural order (PASS)",
    ar: "الترتيب الصحيح للإجراءات (PASS)",
    deductionCodes: ["HOSE_BEFORE_PIN", "SQUEEZE_BEFORE_PIN", "SQUEEZE_BEFORE_HOSE"],
  },
  {
    type: "AIM_AND_SWEEP",
    en: "Aiming at the base and sweeping",
    ar: "التوجيه لقاعدة النار والمسح",
    deductionCodes: ["AIM_TOP", "NO_SWEEP", "WASTE_AGENT"],
  },
  {
    type: "SAFE_DISTANCE",
    en: "Safe approach distance",
    ar: "مسافة الاقتراب الآمنة",
    deductionCodes: ["TOO_CLOSE"],
  },
  {
    type: "HEAT_ISOLATION",
    en: "Isolating the heat/gas source",
    ar: "عزل مصدر الحرارة/الغاز",
    deductionCodes: ["HEAT_NOT_ISOLATED"],
  },
];

/**
 * Re-scores a validated log and maps it onto the existing result format:
 * weaknesses are the deduction reasons ({en, ar} like the decision flow),
 * criticalErrors keeps the existing JSON string-array shape, and the full
 * event log is stored in the attempt's answers JSON for audit/replay.
 */
export function buildSim3dResult(
  submission: Sim3dSubmission,
  options: {
    scenarioCode: string;
    scenarioSeconds: number;
    requiresHeatIsolation: boolean;
    /** Wall-clock deadline passed before submission: treated as
     *  mission incomplete, so the final combined score is capped
     *  at 69 whatever the simulator weight (like withdrawn). */
    forceTimedOut?: boolean;
    /** ISO time the one-attempt start was claimed, kept for audit. */
    startClaimedAt?: string | null;
  },
): Sim3dResultMapping {
  const isTransformer = options.scenarioCode === "ELECTRICAL_TRANSFORMER_FIRE";
  const isWarehouse = options.scenarioCode === "WAREHOUSE_FIRE";
  const isGasStation = options.scenarioCode === "GASOLINE_FIRE";
  const isIndustrial = options.scenarioCode === "INDUSTRIAL_EQUIPMENT_FIRE";
  const isArchive = options.scenarioCode === "WOODEN_ROOM_FIRE";
  const isDriving = options.scenarioCode === "DEFENSIVE_DRIVING";
  const isPanel =
    options.scenarioCode === "ELECTRICAL_PANEL_FIRE" || isTransformer || isWarehouse || isGasStation || isIndustrial || isArchive;
  const scored = scoreSim3dEvents(submission.events, {
    passScore: SIM3D_PASS_SCORE,
    scenarioSeconds: options.scenarioSeconds,
    requiresHeatIsolation: options.requiresHeatIsolation,
    scenarioCode: options.scenarioCode,
  });
  const outcome: Sim3dScoreOutcome = options.forceTimedOut
    ? {
        ...scored,
        timedOut: true,
        // Submitted long after the wall-clock deadline: the mission
        // counts as not completed, so resolveSim3dFinalOutcome caps
        // the FINAL combined score at 69 even at a low simulator
        // weight with perfect questions (withdrawn rule). The
        // simulator score itself is also capped with a reason row.
        missionComplete: false,
        score: Math.min(scored.score, 50),
        passed: false,
        deductions: [
          ...scored.deductions,
          ...(scored.score > 50
            ? [{
                code: "LATE_SUBMISSION" as const,
                points: -(scored.score - 50),
                atSeconds: options.scenarioSeconds,
                reasonAr: "سُلّم السجل بعد انتهاء مهلة المحاولة بوقت طويل",
                reasonEn: "Log submitted long after the attempt deadline",
              }]
            : []),
        ],
        failReasonsAr: [...scored.failReasonsAr, "سُلّم بعد انتهاء مهلة المحاولة"],
        failReasonsEn: [...scored.failReasonsEn, "Submitted after the attempt deadline"],
      }
    : scored;

  // Aggregate deductions per code so the report lists each weakness once
  // with its total points, mirroring the simulator result screen.
  const byCode = new Map<string, { points: number; reasonEn: string; reasonAr: string }>();
  for (const deduction of outcome.deductions) {
    const existing = byCode.get(deduction.code);
    if (existing) existing.points += deduction.points;
    else {
      byCode.set(deduction.code, {
        points: deduction.points,
        reasonEn: deduction.reasonEn,
        reasonAr: deduction.reasonAr,
      });
    }
  }
  const weaknesses = [...byCode.values()].map((item) => ({
    en: `${item.reasonEn} (${item.points})`,
    ar: `${item.reasonAr} (${item.points})`,
  }));
  // Archive: with everyone out, leaving the fire contained for the
  // fire service is the job done — not a weakness.
  if (!outcome.missionComplete) {
    weaknesses.push(
      isDriving
        ? { en: "Did not complete the journey and arrive safely", ar: "لم يكمل الرحلة ولم يصل بسلام" }
        : { en: "The fire was not extinguished", ar: "لم يتم إطفاء الحريق" },
    );
  }
  if (!isWarehouse && !isGasStation && !isIndustrial && !isArchive && isPanel && submission.events.some((e) => e.type === "agent_on_fire" && e.detail === "DRY_POWDER_ABC")) {
    weaknesses.push(
      isTransformer
        ? {
            en: "ABC powder works on the oil pool but leaves heavy residue — CO₂ is preferred",
            ar: "بودرة ABC فعالة على بركة الزيت لكنها تترك رواسب كثيفة — CO₂ هو الأفضل",
          }
        : {
            en: "ABC powder works but its residue damages panel electronics — CO₂ is preferred",
            ar: "بودرة ABC فعالة لكن رواسبها تتلف إلكترونيات اللوحة — CO₂ هو الأفضل",
          },
    );
  }

  const strengths: Array<{ en: string; ar: string }> = [];
  if (outcome.fireOut) {
    strengths.push({ en: "Extinguished the fire", ar: "أطفأ الحريق" });
  }
  if (isDriving && outcome.missionComplete) {
    strengths.push({ en: "Completed the journey and arrived safely", ar: "أكمل الرحلة ووصل بسلام" });
  }
  if (submission.events.some((event) => event.type === "heat_isolated")) {
    strengths.push({
      en: "Isolated the heat/gas source safely",
      ar: "عزل مصدر الحرارة/الغاز بأمان",
    });
  }
  if (isPanel && outcome.alarmRaised) {
    strengths.push({ en: "Raised the fire alarm", ar: "أطلق إنذار الحريق" });
  }
  if (isWarehouse && outcome.exitConfirmed) {
    strengths.push({
      en: "Confirmed the evacuation route and exit were clear",
      ar: "تأكد من خلو طريق الإخلاء والمخرج",
    });
  }
  if (isGasStation && outcome.exitConfirmed) {
    strengths.push({
      en: "Evacuated customers upwind and confirmed the forecourt was clear",
      ar: "أخلى العملاء عكس اتجاه الريح وتأكد من خلو ساحة المحطة",
    });
  }
  if (isGasStation && outcome.powerIsolated) {
    strengths.push({
      en: "Isolated the fuel with the remote emergency stop before fighting",
      ar: "عزل الوقود بزر الإيقاف الطارئ عن بُعد قبل المكافحة",
    });
  }
  if (isGasStation && submission.events.some((e) => e.type === "agent_on_fire" && e.detail === "FOAM_AFFF")) {
    strengths.push({
      en: "Chose AFFF foam — correct blanket for a small Class B fuel fire",
      ar: "اختار رغوة AFFF — الطبقة الصحيحة لحريق وقود صغير فئة B",
    });
  }
  if (isGasStation && submission.events.some((e) => e.type === "agent_on_fire" && e.detail === "DRY_POWDER_ABC")) {
    strengths.push({
      en: "Chose ABC dry powder — correct for a small incipient Class B fuel fire",
      ar: "اختار بودرة ABC — صحيحة لحريق وقود صغير في بدايته فئة B",
    });
  }
  if (!isWarehouse && !isGasStation && !isIndustrial && !isArchive && isPanel && outcome.powerIsolated) {
    const isoDetail = submission.events.find((e) => e.type === "power_isolated")?.detail;
    strengths.push(
      isTransformer
        ? isoDetail === "CONTROL"
          ? {
              en: "Requested isolation from the control room before approaching (control notified)",
              ar: "طلب العزل من غرفة التحكم قبل الاقتراب (تم إبلاغ التحكم)",
            }
          : isoDetail === "TECHNICIAN"
            ? {
                en: "Isolated the transformer at the local switch (technician) before approaching",
                ar: "عزل المحول من مفتاح العزل المحلي (الفني) قبل الاقتراب منه",
              }
            : {
                en: "Isolated the transformer before approaching",
                ar: "عزل المحول قبل الاقتراب منه",
              }
        : {
              en: "Isolated power at the main breaker",
              ar: "عزل التيار من القاطع الرئيسي",
            },
    );
  }
  if (
    isTransformer &&
    outcome.controlNotified &&
    submission.events.some((e) => e.type === "control_notified")
  ) {
    strengths.push({
      en: "Notified the control room as required",
      ar: "أبلغ غرفة التحكم كما هو مطلوب",
    });
  }
  if (!isWarehouse && !isGasStation && !isIndustrial && !isArchive && isPanel && submission.events.some((e) => e.type === "agent_on_fire" && e.detail === "CO2")) {
    strengths.push({
      en: "Chose CO₂ — correct for electrical fires, no residue",
      ar: "اختار CO₂ — الصحيح لحرائق الكهرباء ودون رواسب",
    });
  }
  if (isWarehouse && submission.events.some((e) => e.type === "agent_on_fire" && e.detail === "DRY_POWDER_ABC")) {
    strengths.push({
      en: "Chose ABC dry powder — correct for the small Class A cardboard fire",
      ar: "اختار بودرة ABC — صحيحة لحريق الكرتون الصغير فئة A",
    });
  }
  if (
    isWarehouse &&
    submission.events.some((e) => e.type === "agent_on_fire" && e.detail === "WATER")
  ) {
    strengths.push({
      en: "Used water — correct cooling agent for the small Class A cardboard fire",
      ar: "استخدم الماء — مادة التبريد الصحيحة لحريق الكرتون الصغير فئة A",
    });
  }
  if (isIndustrial && outcome.estopPressed) {
    strengths.push({
      en: "Pressed the emergency stop and stopped the line",
      ar: "ضغط زر الإيقاف الطارئ وأوقف الخط",
    });
  }
  if (isIndustrial && outcome.exitConfirmed) {
    strengths.push({
      en: "Directed every visible worker out to the muster point and prevented re-entry",
      ar: "وجّه جميع العمال الظاهرين لنقطة التجمع ومنع عودتهم",
    });
  }
  if (isIndustrial && outcome.headcountDone && outcome.missingReported) {
    strengths.push({
      en: "Did the muster headcount and reported the missing worker with the last known location",
      ar: "أجرى عدّ الحضور في التجمع وأبلغ عن العامل المفقود وآخر موقع معروف",
    });
  }
  if (isIndustrial && outcome.powerIsolated) {
    strengths.push({
      en: "Isolated the energy (electrical/hydraulic) after the emergency stop",
      ar: "عزل الطاقة (كهرباء/هيدروليك) بعد الإيقاف الطارئ",
    });
  }
  if (isIndustrial && outcome.fireServiceCalled) {
    strengths.push({
      en: "Called the fire service from the radio/report point",
      ar: "اتصل بخدمة الإطفاء من نقطة اللاسلكي/البلاغ",
    });
  }
  if (isIndustrial && submission.events.some((e) => e.type === "agent_on_fire" && (e.detail === "DRY_POWDER_ABC" || e.detail === "FOAM_AFFF"))) {
    strengths.push({
      en: "Chose ABC/BC powder or foam — correct for hydraulic oil after isolation",
      ar: "اختار بودرة ABC/BC أو رغوة — صحيحة للزيت الهيدروليكي بعد العزل",
    });
  }
  if (isArchive && outcome.peopleEvacuated) {
    strengths.push({
      en: "Evacuated all the public — including the wheelchair visitor and the child",
      ar: "أخلى كل الجمهور — بمن فيهم الزائرة على الكرسي المتحرك والطفل",
    });
  }
  if (isArchive && outcome.wheelchairAssisted) {
    strengths.push({
      en: "Assisted the wheelchair visitor to a step-free exit",
      ar: "ساعد الزائرة على الكرسي المتحرك لمخرج بلا درج",
    });
  }
  if (isArchive && outcome.childReunited) {
    strengths.push({
      en: "Found the hidden child and reunited him with his mother",
      ar: "عثر على الطفل المختبئ ولمّه مع أمه",
    });
  }
  if (isArchive && submission.events.some((e) => e.type === "people_directed" && (e.detail ?? "").includes("REROUTE_SIDE"))) {
    strengths.push({
      en: "Rerouted the public to the side exit when smoke cut off the main exit",
      ar: "حوّل الجمهور للمخرج الجانبي عندما قطع الدخان المخرج الرئيسي",
    });
  }
  if (isArchive && submission.events.some((e) => e.type === "clerk_stopped")) {
    strengths.push({
      en: "Stopped the archive clerk going back for documents",
      ar: "منع موظف الأرشيف من الرجوع للوثائق",
    });
  }
  if (isArchive && submission.events.some((e) => e.type === "rooms_swept")) {
    strengths.push({
      en: "Swept the rooms / under the tables for anyone left behind",
      ar: "مسح الغرف وتحت الطاولات بحثًا عن أي شخص متبقٍّ",
    });
  }
  if (isArchive && outcome.doorContained) {
    strengths.push({
      en: "Closed the archive door from outside to contain the fire and smoke",
      ar: "أغلق باب الأرشيف من الخارج لحصر الحريق والدخان",
    });
  }
  if (isArchive && outcome.fireServiceCalled) {
    strengths.push({
      en: "Called the fire service with the fire location and who was out",
      ar: "اتصل بالإطفاء وأبلغ بمكان الحريق ومن خرج",
    });
  }
  if (isArchive && submission.events.some((e) => e.type === "agent_on_fire" && e.detail === "WATER")) {
    strengths.push({
      en: "Used water — correct cooling agent for the Class A paper/wood fire",
      ar: "استخدم الماء — مادة التبريد الصحيحة لحريق الورق والخشب فئة A",
    });
  }
  if (isArchive && submission.events.some((e) => e.type === "agent_on_fire" && e.detail === "DRY_POWDER_ABC")) {
    strengths.push({
      en: "Chose ABC dry powder — correct for a small Class A paper/wood fire",
      ar: "اختار بودرة ABC — صحيحة لحريق ورق وخشب صغير فئة A",
    });
  }
  if (outcome.missionComplete && !outcome.fireOut) {
    strengths.push({
      en: isArchive
        ? "Completed the evacuation objective: everyone out, door contained, fire service called"
        : "Completed the people objective: everyone accounted for and the missing worker reported",
      ar: isArchive
        ? "أكمل هدف الإخلاء: الجميع برا، الباب محصور، والإطفاء مُتصل به"
        : "أكمل هدف الأشخاص: حصر الجميع والإبلاغ عن العامل المفقود",
    });
  }
  const sequenceCodes = new Set(COMPETENCY_BUCKETS[0].deductionCodes);
  if (
    submission.events.some((event) => event.type === "pin_removed") &&
    !outcome.deductions.some((deduction) => sequenceCodes.has(deduction.code))
  ) {
    strengths.push({
      en: "Followed the correct PASS sequence",
      ar: "اتبع ترتيب PASS الصحيح",
    });
  }

  const deductedCodes = new Set(outcome.deductions.map((deduction) => deduction.code));
  const buckets = isArchive
    ? [
        COMPETENCY_BUCKETS[0],
        COMPETENCY_BUCKETS[1],
        {
          ...COMPETENCY_BUCKETS[2],
          deductionCodes: ["TOO_CLOSE", "SMOKE_EXPOSURE"],
        },
        {
          type: "PUBLIC_EVACUATION",
          en: "Evacuating the public (wheelchair, child, clerk, rerouting)",
          ar: "إخلاء الجمهور (الكرسي المتحرك، الطفل، الموظف، تحويل المسار)",
          deductionCodes: [
            "FIGHT_BEFORE_EVACUATION",
            "PEOPLE_NOT_EVACUATED",
            "WHEELCHAIR_NOT_ASSISTED",
            "CHILD_NOT_REUNITED",
            "CLERK_NOT_STOPPED",
            "PERSON_IN_HAZARD",
          ],
        },
        {
          type: "ALARM_CONTAINMENT_CALL",
          en: "Alarm, door containment and calling the fire service",
          ar: "الإنذار وحصر الباب والاتصال بالإطفاء",
          deductionCodes: [
            "ALARM_NOT_RAISED",
            "FIGHT_BEFORE_ALARM",
            "DOOR_NOT_CONTAINED",
            "FIRE_SERVICE_NOT_CALLED",
          ],
        },
        {
          type: "EXTINGUISHER_CHOICE",
          en: "Choosing the correct extinguisher (water/ABC, last)",
          ar: "اختيار الطفاية الصحيحة (ماء/ABC، أخيرًا)",
          deductionCodes: [
            "SWAP_AFTER_PIN",
            "CO2_DEEP_SEATED",
            "WRONG_EXTINGUISHER_WET_CHEMICAL",
          ],
        },
        ...(outcome.withdrawn
          ? [
              {
                type: "WITHDRAWAL_DECISION",
                en: "Safe withdrawal decision",
                ar: "قرار الانسحاب الآمن",
                deductionCodes: ["UNJUSTIFIED_WITHDRAWAL"],
              },
            ]
          : []),
      ]
    : isPanel
    ? [
        COMPETENCY_BUCKETS[0],
        COMPETENCY_BUCKETS[1],
        { ...COMPETENCY_BUCKETS[2], deductionCodes: ["TOO_CLOSE", "ARC_ZONE"] },
        {
          type: "ALARM_AND_ISOLATION",
          en: "Raising the alarm and isolating power",
          ar: "إطلاق الإنذار وعزل التيار",
          deductionCodes: [
            "ALARM_NOT_RAISED",
            "POWER_NOT_ISOLATED",
            "CONTROL_NOT_NOTIFIED",
            "FIGHT_BEFORE_ALARM",
            "FIGHT_BEFORE_EVACUATION",
            "EXIT_NOT_CONFIRMED",
            "ESTOP_NOT_PRESSED",
            "WORKERS_NOT_ACCOUNTED",
            "MISSING_NOT_REPORTED",
            "FIRE_SERVICE_NOT_CALLED",
            "WORKER_IN_HAZARD",
          ],
        },
        {
          type: "EXTINGUISHER_CHOICE",
          en: "Choosing the correct extinguisher",
          ar: "اختيار الطفاية الصحيحة",
          deductionCodes: [
            "WRONG_EXTINGUISHER_WATER",
            "SWAP_AFTER_PIN",
            "SPRAY_BEFORE_ISOLATION",
            "CO2_DEEP_SEATED",
            "WRONG_EXTINGUISHER_WET_CHEMICAL",
            "FIGHTING_FLAMMABLE_LIQUIDS",
            "HANDLING_FLAMMABLES",
          ],
        },
        ...(outcome.withdrawn
          ? [
              {
                type: "WITHDRAWAL_DECISION",
                en: "Safe withdrawal decision",
                ar: "قرار الانسحاب الآمن",
                deductionCodes: ["UNJUSTIFIED_WITHDRAWAL"],
              },
            ]
          : []),
      ]
    : COMPETENCY_BUCKETS;
  const competencies = buckets.map((bucket) => ({
    type: bucket.type,
    en: bucket.en,
    ar: bucket.ar,
    correct: bucket.deductionCodes.some((code) => deductedCodes.has(code as never)) ? 0 : 1,
    total: 1,
  }));

  const criticalErrors = submission.events
    .filter((event) => event.type === "critical_error")
    .map((event) => event.detail ?? "CRITICAL_ERROR");
  if (outcome.criticalFail && criticalErrors.length === 0) {
    criticalErrors.push(
      isPanel &&
        !isWarehouse &&
        !isArchive &&
        submission.events.some((e) => e.type === "agent_on_fire" && e.detail === "WATER")
        ? isIndustrial
          ? "WATER_ON_HYDRAULIC_OIL"
          : isGasStation
          ? "WATER_ON_FUEL"
          : isTransformer
            ? "WATER_ON_LIVE_TRANSFORMER"
            : "WATER_ON_LIVE_PANEL"
        : "CRITICAL_ERROR",
    );
  }

  return {
    outcome,
    attempt: {
      score: outcome.score,
      maxScore: outcome.maxScore,
      scorePercent: outcome.score,
      passed: outcome.passed,
      criticalFail: outcome.criticalFail,
      timedOut: outcome.timedOut,
      durationSec:
        outcome.durationSeconds === null ? null : Math.round(outcome.durationSeconds),
      answers: JSON.stringify({
        sim3d: {
          scenarioCode: options.scenarioCode,
          startClaimedAt: options.startClaimedAt ?? null,
          endedBy: submission.endedBy,
          withdrawnStatus: outcome.withdrawnStatus,
          missionComplete: outcome.missionComplete,
          events: submission.events,
          deductions: outcome.deductions,
          failReasonsEn: outcome.failReasonsEn,
          failReasonsAr: outcome.failReasonsAr,
        },
      }),
    },
    result: {
      scorePercent: outcome.score,
      passed: outcome.passed,
      grade: outcome.passed ? gradeForPercent(outcome.score, SIM3D_PASS_SCORE) : "FAIL",
      criticalFail: outcome.criticalFail,
      criticalErrors: JSON.stringify(criticalErrors),
      competencies: JSON.stringify(competencies),
      strengths: JSON.stringify(strengths),
      weaknesses: JSON.stringify(weaknesses),
    },
  };
}

// ── One-attempt start claim ────────────────────────────────────────────
// The entry card (guide + welcome voice) is free: mounting it claims
// nothing. Pressing «بدء الاختبار / Start test» claims the start
// server-side by writing a marker into the attempt's existing answers
// JSON (no schema change). Refreshing after Start — reopen or second
// tab — finds the marker and gets no fresh scene. A peek (entry mount)
// reports state without claiming. The claim write itself is an atomic
// conditional update in the service; the decision logic here is pure
// and unit-tested.

export interface Sim3dStartClaimMarker {
  scenarioCode: string;
  claimedAt: string;
}

/** The answers-JSON value written by the winning start claim. */
export function buildSim3dStartMarker(scenarioCode: string, claimedAt: Date): string {
  const marker: Sim3dStartClaimMarker = { scenarioCode, claimedAt: claimedAt.toISOString() };
  return JSON.stringify({ sim3dStart: marker });
}

/** Reads the start-claim marker back out of an answers JSON value. */
export function readSim3dStartClaim(
  answers: string | null | undefined,
): Sim3dStartClaimMarker | null {
  if (!answers) return null;
  try {
    const parsed = JSON.parse(answers) as { sim3dStart?: unknown };
    const marker = parsed?.sim3dStart as Partial<Sim3dStartClaimMarker> | undefined;
    if (marker && typeof marker.claimedAt === "string" && typeof marker.scenarioCode === "string") {
      return { scenarioCode: marker.scenarioCode, claimedAt: marker.claimedAt };
    }
  } catch {
    // Legacy answers are a JSON array; anything unparseable is no marker.
  }
  return null;
}

/** Answers values that mean "nothing recorded yet" — claimable. The
 *  service's atomic update matches exactly these values. */
export const SIM3D_UNCLAIMED_ANSWERS: ReadonlyArray<string | null> = [null, "", "[]"];

export type Sim3dStartDecision =
  | { action: "claim" }
  | { action: "already_started" }
  | { action: "already_finished" }
  | { action: "preview" }
  | { action: "reject"; code: string; status: number; message: string };

export function decideSim3dStartClaim(input: {
  status: string;
  isPreview: boolean;
  answers: string | null;
  implemented: boolean;
  deadline: Date | null;
  now: Date;
}): Sim3dStartDecision {
  if (!input.implemented) {
    return {
      action: "reject",
      code: "SIM3D_NOT_IMPLEMENTED",
      status: 409,
      message: "This scenario does not use the 3D simulator",
    };
  }
  // Staff preview: no claim, restart allowed, nothing recorded.
  if (input.isPreview) return { action: "preview" };
  if (input.status === "SUBMITTED" || input.status === "GRADED") {
    return { action: "already_finished" };
  }
  if (input.status !== "IN_PROGRESS") {
    return {
      action: "reject",
      code: "NOT_ACTIVE",
      status: 409,
      message: "Attempt is not in progress",
    };
  }
  // The marker (or any recorded answers) means the scene already ran:
  // refresh / reopen / second tab never gets a fresh scene.
  if (readSim3dStartClaim(input.answers)) return { action: "already_started" };
  if (!SIM3D_UNCLAIMED_ANSWERS.includes(input.answers)) {
    return { action: "already_started" };
  }
  // No deadline check before the claim: the attempt row (and its
  // provisional deadline) is created before the entry card, and
  // reading the guide / listening to the welcome voice must never
  // burn the one attempt. The real mission deadline is set at claim
  // time in the service, so an unclaimed attempt can always start.
  void input.deadline; void input.now;
  return { action: "claim" };
}

/**
 * Cross-channel one-attempt (pure decision; the service queries scope
 * rows to the same scenario + identity across BOTH channels — token
 * links have no publicSessionId, barcode attempts do). A finished
 * graded attempt through either channel blocks a fresh graded attempt
 * through the other. Training runs never count, and training mode
 * itself leaves retries open.
 */
export function finishedAttemptsBlockNewAttempt(
  rows: Array<{
    status?: string;
    publicSessionId?: string | null;
    result?: { grade: string } | null;
  }>,
  options: { training: boolean; limit?: number },
): boolean {
  if (options.training) return false;
  const finished = rows.filter(
    (row) =>
      (row.status === undefined ||
        row.status === "SUBMITTED" ||
        row.status === "GRADED" ||
        row.status === "ABANDONED") &&
      row.result?.grade !== "TRAINING",
  );
  return finished.length >= (options.limit ?? 1);
}
