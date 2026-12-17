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
  | "critical_error" // scenario-defined, immediate fail (see room config)
  | "extinguisher_empty"
  | "fire_out"
  | "timeout"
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
  | "EXTINGUISHER_EMPTY";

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
  EXTINGUISHER_EMPTY: {
    points: -15,
    cap: -15,
    reasonAr: "نفاد الطفاية قبل إطفاء الحريق",
    reasonEn: "Extinguisher ran empty before the fire was out",
  },
};

/** Rubric rows for the «طريقة احتساب الدرجات» listing in the UI. */
export const SIM3D_RUBRIC: Array<{
  code: DeductionCode;
  points: number;
  cap: number;
  reasonAr: string;
  reasonEn: string;
}> = (Object.keys(RULES) as DeductionCode[]).map((code) => ({ code, ...RULES[code] }));

export function scoreSim3dEvents(
  events: Sim3dEvent[],
  options: { passScore?: number; scenarioSeconds?: number; requiresHeatIsolation?: boolean } = {},
): Sim3dScoreOutcome {
  const passScore = options.passScore ?? SIM3D_PASS_SCORE;
  const scenarioSeconds = options.scenarioSeconds ?? SIM3D_SCENARIO_SECONDS;
  const ordered = [...events].sort((a, b) => a.atSeconds - b.atSeconds);

  const deductions: Sim3dDeduction[] = [];
  const deductedByCode = new Map<DeductionCode, number>();
  const deduct = (code: DeductionCode, atSeconds: number) => {
    const rule = RULES[code];
    const already = deductedByCode.get(code) ?? 0;
    if (already <= rule.cap) return; // category cap reached
    const points = Math.max(rule.points, rule.cap - already);
    deductedByCode.set(code, already + points);
    deductions.push({ code, points, atSeconds, reasonAr: rule.reasonAr, reasonEn: rule.reasonEn });
  };

  let pinRemoved = false;
  let hoseGrabbed = false;
  let fireOut = false;
  let timedOut = false;
  let criticalFail = false;
  let emptyBeforeOut = false;
  let heatIsolated = false;
  let durationSeconds: number | null = null;
  const failReasonsAr: string[] = [];
  const failReasonsEn: string[] = [];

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
      case "critical_error":
        if (!criticalFail) {
          criticalFail = true;
          failReasonsAr.push(event.detail ?? "خطأ حرج يهدد السلامة");
          failReasonsEn.push("Critical safety error");
        }
        break;
      case "extinguisher_empty":
        if (!fireOut) {
          emptyBeforeOut = true;
          deduct("EXTINGUISHER_EMPTY", event.atSeconds);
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
      case "ended_early":
        durationSeconds = durationSeconds ?? event.atSeconds;
        break;
      case "extinguisher_lifted":
        break;
    }
  }

  if (options.requiresHeatIsolation && fireOut && !heatIsolated) {
    deduct("HEAT_NOT_ISOLATED", durationSeconds ?? scenarioSeconds);
  }
  if (emptyBeforeOut) {
    failReasonsAr.push("نفدت الطفاية والحريق ما زال مشتعلًا");
    failReasonsEn.push("The extinguisher ran empty with the fire still burning");
  }
  if (timedOut) {
    failReasonsAr.push("لم يُطفأ الحريق خلال وقت السيناريو (03:00)");
    failReasonsEn.push("The fire was not extinguished within the scenario time (03:00)");
  }
  if (!fireOut && !timedOut && !emptyBeforeOut && !criticalFail) {
    failReasonsAr.push("انتهى التدريب والحريق ما زال مشتعلًا");
    failReasonsEn.push("Training ended with the fire still burning");
  }

  const totalDeducted = deductions.reduce((sum, d) => sum + d.points, 0);
  const score = Math.max(0, Math.min(100, 100 + totalDeducted));
  if (fireOut && score < passScore) {
    failReasonsAr.push(`الدرجة ${score} أقل من درجة النجاح ${passScore}`);
    failReasonsEn.push(`Score ${score} is below the pass mark ${passScore}`);
  }

  const passed = fireOut && !timedOut && !criticalFail && !emptyBeforeOut && score >= passScore;
  return {
    score,
    maxScore: 100,
    passed,
    fireOut,
    timedOut,
    criticalFail,
    failReasonsAr,
    failReasonsEn,
    deductions,
    durationSeconds,
  };
}
