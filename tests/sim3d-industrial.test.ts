import { describe, expect, it } from "vitest";
import {
  scoreSim3dEvents,
  SIM3D_INDUSTRIAL_DEDUCTION_CODES,
  SIM3D_INDUSTRIAL_RUBRIC,
  SIM3D_GAS_STATION_RUBRIC,
  SIM3D_PANEL_RUBRIC,
  SIM3D_RUBRIC,
  SIM3D_TRANSFORMER_RUBRIC,
  SIM3D_WAREHOUSE_RUBRIC,
  type Sim3dEvent,
} from "@/lib/simulations/sim3d-scoring";
import { buildSim3dResult, validateSim3dSubmission } from "@/lib/simulations/sim3d-submit";
import {
  getSim3dQuestions,
  gradeSim3dQuestions,
  publicSim3dQuestions,
  SIM3D_INDUSTRIAL_QUESTIONS,
} from "@/lib/simulations/sim3d-questions";
import { getSim3dRoom } from "@/components/sim3d/room-config";

const ev = (
  type: Sim3dEvent["type"],
  atSeconds: number,
  extra: Partial<Sim3dEvent> = {},
): Sim3dEvent => ({ type, atSeconds, ...extra });
const ind = (events: Sim3dEvent[]) =>
  scoreSim3dEvents(events, { scenarioCode: "INDUSTRIAL_EQUIPMENT_FIRE" });
const codes = (events: Sim3dEvent[]) => ind(events).deductions.map((d) => d.code);

/**
 * Yaser's sequence (his site content + people-first heart): e-stop ->
 * withdraw operators/workers to muster -> alarm -> isolate energy ->
 * call fire service -> headcount (5/6) -> report missing + last
 * location -> ABC/foam only if trained, exit clear -> out.
 */
const peopleFirst = (): Sim3dEvent[] => [
  ev("estop_pressed", 6, { detail: "LINE_3" }),
  ev("workers_directed", 9, { detail: "SHOUT" }),
  ev("alarm_raised", 15),
  ev("exit_confirmed", 24, { detail: "WORKERS_AT_MUSTER" }),
  ev("power_isolated", 32, { detail: "ENERGY_ISOLATOR" }),
  ev("fire_service_called", 40),
  ev("headcount_done", 48, { detail: "5_OF_6" }),
  ev("missing_reported", 56, { detail: "WORKER_D_LAST_SEEN_HYDRAULIC_UNIT" }),
];
const correctPath = (agent = "DRY_POWDER_ABC"): Sim3dEvent[] => [
  ...peopleFirst(),
  ev("extinguisher_chosen", 64, { detail: agent }),
  ev("extinguisher_lifted", 64, { detail: agent }),
  ev("pin_removed", 72),
  ev("hose_grabbed", 75, { pinRemoved: true }),
  ev("squeeze_attempt", 78, { pinRemoved: true, hoseGrabbed: true }),
  ev("agent_on_fire", 79, { detail: agent }),
  ev("fire_out", 105),
];

describe("industrial room config (Yaser's site content)", () => {
  it("is his hydraulic-unit scenario: ABC/foam correct, water critical, CO2/wet wrong", () => {
    const room = getSim3dRoom("INDUSTRIAL_EQUIPMENT_FIRE");
    expect(room?.implemented).toBe(true);
    expect(room?.environment).toBe("industrial-area");
    expect(room?.roomCode).toBe("INDUSTRIAL_AREA");
    expect(room?.title.ar).toContain("المنطقة الصناعية");
    expect(room?.safeDistanceM).toBe(2.5);
    expect(room?.scenarioSeconds).toBe(300);
    const byType = Object.fromEntries(room!.extinguishers.map((e) => [e.type, e]));
    expect(byType.DRY_POWDER_ABC.correct).toBe(true);
    expect(byType.FOAM_AFFF.correct).toBe(true);
    expect(byType.CO2.correct).toBe(false);
    expect(byType.WET_CHEMICAL.correct).toBe(false);
    expect(byType.WATER_JET.correct).toBe(false);
    expect(byType.WATER_JET.criticalIfUsed).toBe(true);
    // His seed details stay in the spec: line 3, mist, 8 m, two operators.
    expect(room?.learningObjective.ar).toContain("الخط 3");
    expect(room?.learningObjective.ar).toContain("8 أمتار");
    expect(room?.learningObjective.ar).toContain("مشغّلان");
    expect(room?.learningObjective.en).toContain("8 metres");
    expect(room?.learningObjective.en).toContain("two operators");
  });
});

describe("industrial scoring — people first", () => {
  it("correct path with ABC passes at 100", () => {
    expect(ind(correctPath())).toMatchObject({
      score: 100, passed: true, fireOut: true,
      alarmRaised: true, powerIsolated: true, exitConfirmed: true,
      estopPressed: true, headcountDone: true, missingReported: true,
      fireServiceCalled: true, extinguisherType: "DRY_POWDER_ABC",
    });
    expect(ind(correctPath()).deductions).toEqual([]);
  });

  it("correct path with foam also passes at 100", () => {
    expect(ind(correctPath("FOAM_AFFF"))).toMatchObject({
      score: 100, passed: true, criticalFail: false,
    });
  });

  it("people-first objective completion passes with the fire still burning", () => {
    const result = ind([...peopleFirst(), ev("withdrawn", 70)]);
    expect(result).toMatchObject({
      score: 100, passed: true, fireOut: false,
      withdrawn: true, correctWithdrawal: false, missionComplete: true,
    });
    expect(result.deductions).toEqual([]);
  });

  it("withdrawal without accounting/reporting fails as unjustified", () => {
    const result = ind([
      ev("estop_pressed", 6),
      ev("alarm_raised", 12),
      ev("withdrawn", 25),
    ]);
    expect(result.correctWithdrawal).toBe(false);
    expect(result.passed).toBe(false);
    expect(codes([
      ev("estop_pressed", 6), ev("alarm_raised", 12), ev("withdrawn", 25),
    ])).toEqual(expect.arrayContaining([
      "EXIT_NOT_CONFIRMED", "WORKERS_NOT_ACCOUNTED", "MISSING_NOT_REPORTED",
      "FIRE_SERVICE_NOT_CALLED", "POWER_NOT_ISOLATED", "UNJUSTIFIED_WITHDRAWAL",
    ]));
  });

  it("ignoring workers and fighting first deducts people/alarm/isolation rows", () => {
    const events: Sim3dEvent[] = [
      ev("extinguisher_chosen", 8, { detail: "DRY_POWDER_ABC" }),
      ev("pin_removed", 14),
      ev("hose_grabbed", 17, { pinRemoved: true }),
      ev("agent_on_fire", 20, { detail: "DRY_POWDER_ABC" }),
      ev("fire_out", 60),
    ];
    expect(codes(events)).toEqual(expect.arrayContaining([
      "FIGHT_BEFORE_EVACUATION", "FIGHT_BEFORE_ALARM", "SPRAY_BEFORE_ISOLATION",
      "ESTOP_NOT_PRESSED", "ALARM_NOT_RAISED", "EXIT_NOT_CONFIRMED",
      "WORKERS_NOT_ACCOUNTED", "MISSING_NOT_REPORTED", "FIRE_SERVICE_NOT_CALLED",
      "POWER_NOT_ISOLATED",
    ]));
    // -10 x6 (fight x3, estop, accounted, missing) -5 x4 = -80
    expect(ind(events).score).toBe(20);
    expect(ind(events).passed).toBe(false);
  });

  it("undirected worker into mist / back for belongings deducts -10 each, capped -20", () => {
    const events: Sim3dEvent[] = [
      ev("worker_hazard", 12, { detail: "OPERATOR_IN_MIST" }),
      ev("worker_hazard", 22, { detail: "RETURNED_FOR_BELONGINGS" }),
      ev("worker_hazard", 30, { detail: "OPERATOR_IN_MIST" }),
      ...peopleFirst().map((e) => ({ ...e, atSeconds: e.atSeconds + 40 })),
      ev("withdrawn", 120),
    ];
    const hazard = ind(events).deductions.filter((d) => d.code === "WORKER_IN_HAZARD");
    expect(hazard.reduce((sum, d) => sum + d.points, 0)).toBe(-20);
    expect(hazard[0].reasonAr).toContain("الأشخاص أولًا");
    expect(ind(events).score).toBe(80);
    expect(ind(events).passed).toBe(true);
  });

  it("missing headcount/report/call deduct -10/-10/-5 at fire-out", () => {
    const events = correctPath().filter(
      (e) => !["headcount_done", "missing_reported", "fire_service_called"].includes(e.type),
    );
    expect(codes(events)).toEqual(expect.arrayContaining([
      "WORKERS_NOT_ACCOUNTED", "MISSING_NOT_REPORTED", "FIRE_SERVICE_NOT_CALLED",
    ]));
    expect(ind(events).score).toBe(75);
  });

  it("no e-stop deducts -10 even when everything else is done", () => {
    const events = correctPath().filter((e) => e.type !== "estop_pressed");
    // Spraying also happened before e-stop/isolation completed.
    expect(codes(events)).toContain("ESTOP_NOT_PRESSED");
    expect(codes(events)).toContain("SPRAY_BEFORE_ISOLATION");
    expect(ind(events).score).toBe(80);
  });

  it("CO2 and wet chemical each deduct -10 once with industrial wording", () => {
    const co2 = [...correctPath("CO2"), ev("agent_on_fire", 95, { detail: "CO2" })];
    expect(codes(co2)).toEqual(["CO2_DEEP_SEATED"]);
    expect(ind(co2).deductions[0].reasonAr).toContain("زيت هيدروليكي");
    const wet = correctPath("WET_CHEMICAL");
    expect(codes(wet)).toEqual(["WRONG_EXTINGUISHER_WET_CHEMICAL"]);
    expect(ind(wet).score).toBe(90);
  });

  it("water jet is critical before AND after isolation", () => {
    const after = ind(correctPath("WATER"));
    expect(after.criticalFail).toBe(true);
    expect(after.passed).toBe(true);
    expect(after.failReasonsAr.join(" ")).toContain("زيت هيدروليكي");
    const before = ind([
      ev("agent_on_fire", 20, { detail: "WATER" }),
      ev("critical_error", 20, { detail: "WATER_ON_HYDRAULIC_OIL" }),
      ev("critical", 20, { detail: "WATER_ON_HYDRAULIC_OIL" }),
    ]);
    expect(before.criticalFail).toBe(true);
    expect(before.failReasonsEn.join(" ")).toContain("hydraulic oil");
  });

  it("PASS out of order deducts and is not blocked", () => {
    const events: Sim3dEvent[] = [
      ...peopleFirst(),
      ev("extinguisher_chosen", 64, { detail: "FOAM_AFFF" }),
      ev("hose_grabbed", 70, { pinRemoved: false }),
      ev("squeeze_attempt", 72, { pinRemoved: false, hoseGrabbed: true }),
      ev("pin_removed", 76),
      ev("squeeze_attempt", 78, { pinRemoved: true, hoseGrabbed: false }),
      ev("agent_on_fire", 84, { detail: "FOAM_AFFF" }),
      ev("fire_out", 110),
    ];
    expect(codes(events)).toEqual(expect.arrayContaining([
      "HOSE_BEFORE_PIN", "SQUEEZE_BEFORE_PIN", "SQUEEZE_BEFORE_HOSE",
    ]));
    expect(ind(events).score).toBe(70);
  });

  it.each([
    ["WATER_ON_HYDRAULIC_OIL", "هيدروليكي"],
    ["HAND_IN_MIST_VALVE", "رذاذ الزيت"],
    ["REENTER_SEARCH", "إرسال عامل"],
    ["MIST_ZONE_STAYED", "رذاذ الزيت"],
    ["STAYED_FIGHTING_INDUSTRIAL", "نقطة التجمع"],
  ])("critical error %s is critical (-20) with bilingual reason; pass by score", (detail, arFragment) => {
    const result = ind([
      ev("estop_pressed", 5),
      ev("critical_error", 20, { detail }),
      ev("critical", 20, { detail }),
    ]);
    expect(result.criticalFail).toBe(true);
    expect(result.passed).toBe(true);
    expect(result.failReasonsAr.join(" ")).toContain(arFragment);
    expect(result.failReasonsEn.join(" ")).not.toContain("Critical safety error");
  });

  it("spraying on after escalation is facing the fire: no deduction", () => {
    const base: Sim3dEvent[] = [
      ...peopleFirst(),
      ev("flammables_threatened", 65, { detail: "UNIT_FIRE_GROWING" }),
      ev("flammables_involved", 95, { detail: "UNIT_FIRE_ESCALATED" }),
      ev("extinguisher_chosen", 100, { detail: "DRY_POWDER_ABC" }),
      ev("pin_removed", 104),
      ev("hose_grabbed", 106, { pinRemoved: true }),
      ev("agent_on_fire", 108, { detail: "DRY_POWDER_ABC" }),
    ];
    const once = ind([...base, ev("withdrawn", 115)]);
    expect(codes([...base, ev("withdrawn", 115)])).not.toContain("FIGHTING_FLAMMABLE_LIQUIDS");
    expect(once.missionComplete).toBe(true);
    expect(once.passed).toBe(true);
    const stayed = ind([
      ...base,
      ev("agent_on_fire", 112, { detail: "DRY_POWDER_ABC" }),
      ev("critical", 112, { detail: "STAYED_FIGHTING_INDUSTRIAL" }),
    ]);
    expect(stayed.criticalFail).toBe(true);
    expect(stayed.passed).toBe(true); // critical -20 only; combined-score rule
  });

  it("escalation leaving without headcount/report fails: withdrawal is not a solution", () => {
    const result = ind([
      ev("estop_pressed", 6),
      ev("alarm_raised", 12),
      ev("exit_confirmed", 30, { detail: "WORKERS_AT_MUSTER" }),
      ev("flammables_threatened", 65, { detail: "UNIT_FIRE_GROWING" }),
      ev("withdrawn", 72),
    ]);
    expect(result.missionComplete).toBe(false);
    expect(result.passed).toBe(false);
  });

  it("timeout fails; empty extinguisher then completed people objective can pass", () => {
    const timeout = ind([...peopleFirst(), ev("timeout", 180)]);
    expect(timeout.passed).toBe(true);
    expect(timeout.timedOut).toBe(true);
    const empty = ind([
      ...peopleFirst(),
      ev("extinguisher_chosen", 64, { detail: "FOAM_AFFF" }),
      ev("pin_removed", 70),
      ev("hose_grabbed", 73, { pinRemoved: true }),
      ev("agent_on_fire", 76, { detail: "FOAM_AFFF" }),
      ev("agent_empty", 100),
      ev("withdrawn", 112),
    ]);
    expect(empty.missionComplete).toBe(true);
    expect(empty.passed).toBe(true);
    expect(codes([
      ...peopleFirst(),
      ev("agent_on_fire", 76, { detail: "FOAM_AFFF" }),
      ev("agent_empty", 100),
      ev("withdrawn", 112),
    ])).not.toContain("EXTINGUISHER_EMPTY");
  });

  it("mist-zone entry deducts ARC_ZONE with industrial wording", () => {
    const events = [...peopleFirst(), ev("arc_zone", 60), ev("withdrawn", 70)];
    expect(codes(events)).toContain("ARC_ZONE");
    expect(ind(events).deductions.find((d) => d.code === "ARC_ZONE")?.reasonAr)
      .toContain("رذاذ الزيت");
  });

  it("swap after pin deducts -5", () => {
    const events: Sim3dEvent[] = [
      ...peopleFirst(),
      ev("extinguisher_chosen", 64, { detail: "CO2" }),
      ev("pin_removed", 70),
      ev("extinguisher_swapped", 76, { detail: "DRY_POWDER_ABC" }),
      ev("pin_removed", 82),
      ev("hose_grabbed", 85, { pinRemoved: true }),
      ev("agent_on_fire", 88, { detail: "DRY_POWDER_ABC" }),
      ev("fire_out", 112),
    ];
    expect(codes(events)).toEqual(["SWAP_AFTER_PIN"]);
    expect(ind(events).score).toBe(95);
  });
});

describe("industrial rubric parity", () => {
  it("displayed rubric matches every code scoring can emit, AR/EN complete", () => {
    expect(SIM3D_INDUSTRIAL_RUBRIC.map((r) => r.code)).toEqual(
      SIM3D_INDUSTRIAL_DEDUCTION_CODES,
    );
    for (const row of SIM3D_INDUSTRIAL_RUBRIC) {
      expect(row.reasonAr.length).toBeGreaterThan(3);
      expect(row.reasonEn.length).toBeGreaterThan(3);
      expect(row.points).toBeLessThan(0);
    }
    // Industrial-only rows never leak into other rooms' rubrics.
    for (const rubric of [SIM3D_RUBRIC, SIM3D_PANEL_RUBRIC, SIM3D_TRANSFORMER_RUBRIC, SIM3D_WAREHOUSE_RUBRIC, SIM3D_GAS_STATION_RUBRIC]) {
      const rubricCodes = rubric.map((r) => r.code);
      expect(rubricCodes).not.toContain("ESTOP_NOT_PRESSED");
      expect(rubricCodes).not.toContain("WORKERS_NOT_ACCOUNTED");
      expect(rubricCodes).not.toContain("MISSING_NOT_REPORTED");
      expect(rubricCodes).not.toContain("WORKER_IN_HAZARD");
    }
  });
});

describe("industrial questions + submit mapping", () => {
  it("has 7 bilingual questions keyed by scenario, answers hidden publicly", () => {
    expect(SIM3D_INDUSTRIAL_QUESTIONS).toHaveLength(7);
    expect(getSim3dQuestions("INDUSTRIAL_EQUIPMENT_FIRE").slice(0, SIM3D_INDUSTRIAL_QUESTIONS.length)).toEqual(SIM3D_INDUSTRIAL_QUESTIONS.map((q) => ({ ...q, points: 5, group: `room:${q.id}` })));
    for (const q of SIM3D_INDUSTRIAL_QUESTIONS) {
      expect(q.textAr.length).toBeGreaterThan(3);
      expect(q.textEn.length).toBeGreaterThan(3);
      expect(q.options.some((o) => o.id === q.correctId)).toBe(true);
      for (const o of q.options) {
        expect(o.ar.length).toBeGreaterThan(1);
        expect(o.en.length).toBeGreaterThan(1);
      }
    }
    const pub = publicSim3dQuestions(SIM3D_INDUSTRIAL_QUESTIONS);
    expect(JSON.stringify(pub)).not.toContain("correctId");
    const allRight = Object.fromEntries(SIM3D_INDUSTRIAL_QUESTIONS.map((q) => [q.id, q.correctId]));
    expect(gradeSim3dQuestions(allRight, SIM3D_INDUSTRIAL_QUESTIONS).scorePercent).toBe(100);
  });

  it("server re-scores the people-first log and maps strengths", () => {
    const submission = validateSim3dSubmission(
      { events: [...peopleFirst(), ev("withdrawn", 70)], endedBy: "withdrawn" },
      { scenarioSeconds: 180 },
    );
    const mapped = buildSim3dResult(submission, {
      scenarioCode: "INDUSTRIAL_EQUIPMENT_FIRE",
      scenarioSeconds: 180,
      requiresHeatIsolation: false,
    });
    expect(mapped.outcome.passed).toBe(true);
    expect(mapped.outcome.score).toBe(100);
    expect(mapped.result.strengths).toContain("نقطة التجمع");
    expect(mapped.result.strengths).toContain("المفقود");
    expect(mapped.attempt.answers).toContain("headcount_done");
  });

  it("rejects unknown event types in a submitted log", () => {
    expect(() =>
      validateSim3dSubmission(
        { events: [{ type: "teleport", atSeconds: 1 }, ev("withdrawn", 2)], endedBy: "withdrawn" },
        { scenarioSeconds: 180 },
      ),
    ).toThrow();
  });
});
