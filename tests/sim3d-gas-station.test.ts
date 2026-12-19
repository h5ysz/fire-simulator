import { describe, expect, it } from "vitest";
import {
  scoreSim3dEvents,
  SIM3D_GAS_STATION_DEDUCTION_CODES,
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
  SIM3D_GAS_STATION_QUESTIONS,
} from "@/lib/simulations/sim3d-questions";
import { getSim3dRoom } from "@/components/sim3d/room-config";

const ev = (
  type: Sim3dEvent["type"],
  atSeconds: number,
  extra: Partial<Sim3dEvent> = {},
): Sim3dEvent => ({ type, atSeconds, ...extra });
const gas = (events: Sim3dEvent[]) =>
  scoreSim3dEvents(events, { scenarioCode: "GASOLINE_FIRE" });
const codes = (events: Sim3dEvent[]) => gas(events).deductions.map((d) => d.code);

/**
 * Yaser's sequence (his site content): evacuate customers upwind ->
 * alarm -> remote emergency fuel stop -> foam/ABC -> PASS -> out.
 */
const correctPath = (agent = "FOAM_AFFF"): Sim3dEvent[] => [
  ev("exit_confirmed", 10, { detail: "CUSTOMERS_UPWIND" }),
  ev("alarm_raised", 16),
  ev("power_isolated", 22, { detail: "FUEL_STOP" }),
  ev("extinguisher_chosen", 30, { detail: agent }),
  ev("extinguisher_lifted", 30, { detail: agent }),
  ev("pin_removed", 40),
  ev("hose_grabbed", 43, { pinRemoved: true }),
  ev("squeeze_attempt", 46, { pinRemoved: true, hoseGrabbed: true }),
  ev("agent_on_fire", 47, { detail: agent }),
  ev("fire_out", 75),
];

describe("gas station room config (Yaser's site content)", () => {
  it("is his petrol-pump scenario: foam/ABC correct, water critical, CO2 wrong", () => {
    const room = getSim3dRoom("GASOLINE_FIRE");
    expect(room?.implemented).toBe(true);
    expect(room?.environment).toBe("gas-station");
    expect(room?.roomCode).toBe("GAS_STATION");
    expect(room?.title.ar).toContain("محطة البنزين");
    expect(room?.safeDistanceM).toBe(2.5);
    expect(room?.scenarioSeconds).toBe(240);
    const byType = Object.fromEntries(room!.extinguishers.map((e) => [e.type, e]));
    expect(byType.FOAM_AFFF.correct).toBe(true);
    expect(byType.DRY_POWDER_ABC.correct).toBe(true);
    expect(byType.CO2.correct).toBe(false);
    expect(byType.WATER_JET.correct).toBe(false);
    expect(byType.WATER_JET.criticalIfUsed).toBe(true);
    // His seed details stay in the spec: pump 3, two customers, remote stop.
    expect(room?.learningObjective.ar).toContain("المضخة 3");
    expect(room?.learningObjective.ar).toContain("عميلان");
    expect(room?.learningObjective.en).toContain("remote emergency stop");
  });
});

describe("gas station scoring", () => {
  it("correct path with foam passes at 100", () => {
    expect(gas(correctPath())).toMatchObject({
      score: 100, passed: true, fireOut: true,
      alarmRaised: true, powerIsolated: true, exitConfirmed: true,
      extinguisherType: "FOAM_AFFF",
    });
    expect(gas(correctPath()).deductions).toEqual([]);
  });

  it("correct path with ABC also passes at 100", () => {
    expect(gas(correctPath("DRY_POWDER_ABC"))).toMatchObject({
      score: 100, passed: true, criticalFail: false,
    });
  });

  it("water on fuel is critical before AND after isolation", () => {
    const after = gas(correctPath("WATER"));
    expect(after.criticalFail).toBe(true);
    expect(after.passed).toBe(true);
    expect(after.failReasonsAr.join(" ")).toContain("الماء على بنزين");
    const before = gas([
      ev("agent_on_fire", 20, { detail: "WATER" }),
      ev("critical_error", 20, { detail: "WATER_ON_FUEL" }),
      ev("critical", 20, { detail: "WATER_ON_FUEL" }),
    ]);
    expect(before.criticalFail).toBe(true);
    expect(before.failReasonsEn.join(" ")).toContain("water on burning petrol");
  });

  it("fighting before alarm / evacuation / isolation deducts -10 each", () => {
    const events = correctPath().filter(
      (e) => !["alarm_raised", "exit_confirmed", "power_isolated"].includes(e.type),
    );
    expect(codes(events)).toEqual(expect.arrayContaining([
      "FIGHT_BEFORE_ALARM", "FIGHT_BEFORE_EVACUATION", "SPRAY_BEFORE_ISOLATION",
      "ALARM_NOT_RAISED", "EXIT_NOT_CONFIRMED", "POWER_NOT_ISOLATED",
    ]));
    expect(gas(events).score).toBe(55);
  });

  it("late alarm/evacuation/isolation avoids the -5 rows but keeps -10s", () => {
    const events: Sim3dEvent[] = [
      ev("extinguisher_chosen", 10, { detail: "FOAM_AFFF" }),
      ev("pin_removed", 14),
      ev("hose_grabbed", 16, { pinRemoved: true }),
      ev("agent_on_fire", 20, { detail: "FOAM_AFFF" }),
      ev("exit_confirmed", 30, { detail: "CUSTOMERS_UPWIND" }),
      ev("alarm_raised", 36),
      ev("power_isolated", 42, { detail: "FUEL_STOP" }),
      ev("agent_on_fire", 50, { detail: "FOAM_AFFF" }),
      ev("fire_out", 80),
    ];
    expect(codes(events)).toEqual(expect.arrayContaining([
      "FIGHT_BEFORE_ALARM", "FIGHT_BEFORE_EVACUATION", "SPRAY_BEFORE_ISOLATION",
    ]));
    expect(codes(events)).not.toContain("ALARM_NOT_RAISED");
    expect(codes(events)).not.toContain("EXIT_NOT_CONFIRMED");
    expect(codes(events)).not.toContain("POWER_NOT_ISOLATED");
    expect(gas(events).score).toBe(70);
  });

  it("CO2 on an outdoor petrol pool deducts -10 once", () => {
    const events = [...correctPath("CO2"), ev("agent_on_fire", 60, { detail: "CO2" })];
    // keep monotonic order for realism (scoring sorts anyway)
    expect(codes(events)).toEqual(["CO2_DEEP_SEATED"]);
    expect(gas(events).score).toBe(90);
    expect(gas(events).deductions[0].reasonAr).toContain("بركة بنزين");
  });

  it("PASS out of order deducts and is not blocked", () => {
    const events: Sim3dEvent[] = [
      ev("exit_confirmed", 5, { detail: "CUSTOMERS_UPWIND" }),
      ev("alarm_raised", 10),
      ev("power_isolated", 15, { detail: "FUEL_STOP" }),
      ev("extinguisher_chosen", 20, { detail: "FOAM_AFFF" }),
      ev("hose_grabbed", 25, { pinRemoved: false }),
      ev("squeeze_attempt", 27, { pinRemoved: false, hoseGrabbed: true }),
      ev("pin_removed", 30),
      ev("squeeze_attempt", 32, { pinRemoved: true, hoseGrabbed: false }),
      ev("agent_on_fire", 40, { detail: "FOAM_AFFF" }),
      ev("fire_out", 75),
    ];
    expect(codes(events)).toEqual(expect.arrayContaining([
      "HOSE_BEFORE_PIN", "SQUEEZE_BEFORE_PIN", "SQUEEZE_BEFORE_HOSE",
    ]));
    expect(gas(events).score).toBe(70);
  });

  it.each([
    ["WATER_ON_FUEL", "بنزين"],
    ["VEHICLE_STARTED_OR_MOVED", "مركبة"],
    ["POOL_ZONE_STAYED", "بركة الوقود"],
    ["STAYED_FIGHTING_POOL", "بركة بنزين"],
  ])("critical error %s is critical (-20) with bilingual reason; pass by score", (detail, arFragment) => {
    const result = gas([
      ev("alarm_raised", 5),
      ev("critical_error", 20, { detail }),
      ev("critical", 20, { detail }),
    ]);
    expect(result.criticalFail).toBe(true);
    expect(result.passed).toBe(true);
    expect(result.failReasonsAr.join(" ")).toContain(arFragment);
    expect(result.failReasonsEn.join(" ")).not.toContain("Critical safety error");
  });

  it("spraying on after the pool spreads is facing the fire: no deduction", () => {
    const base: Sim3dEvent[] = [
      ev("exit_confirmed", 10, { detail: "CUSTOMERS_UPWIND" }),
      ev("alarm_raised", 16),
      ev("power_isolated", 22, { detail: "FUEL_STOP" }),
      ev("flammables_threatened", 55, { detail: "POOL_SPREADING" }),
      ev("flammables_involved", 85, { detail: "POOL_TWO_METRES" }),
      ev("agent_on_fire", 90, { detail: "FOAM_AFFF" }),
      ev("withdrawn", 100),
    ];
    expect(codes(base)).not.toContain("FIGHTING_FLAMMABLE_LIQUIDS");
    expect(gas(base).passed).toBe(false); // left before extinguishing
    const stayed = gas([...base.slice(0, -1), ev("agent_on_fire", 95, { detail: "FOAM_AFFF" }), ev("fire_out", 105)]);
    expect(stayed.criticalFail).toBe(false);
    expect(stayed.passed).toBe(true);
  });

  it("leaving after alarm/isolation/people still fails: must extinguish", () => {
    const events: Sim3dEvent[] = [
      ev("exit_confirmed", 10, { detail: "CUSTOMERS_UPWIND" }),
      ev("alarm_raised", 16),
      ev("power_isolated", 22, { detail: "FUEL_STOP" }),
      ev("withdrawn", 45),
    ];
    expect(gas(events)).toMatchObject({
      passed: false, withdrawn: true, correctWithdrawal: false, missionComplete: false, fireOut: false,
    });
  });

  it("leaving when the pool is spreading still fails: must extinguish", () => {
    const events: Sim3dEvent[] = [
      ev("exit_confirmed", 10, { detail: "CUSTOMERS_UPWIND" }),
      ev("alarm_raised", 16),
      ev("power_isolated", 22, { detail: "FUEL_STOP" }),
      ev("flammables_threatened", 55, { detail: "POOL_SPREADING" }),
      ev("flammables_involved", 85, { detail: "POOL_TWO_METRES" }),
      ev("withdrawn", 95),
    ];
    expect(gas(events)).toMatchObject({ passed: false, missionComplete: false });
  });

  it("early withdrawal without people/alarm/isolation fails", () => {
    const result = gas([ev("withdrawn", 12)]);
    expect(result.passed).toBe(false);
    expect(result.correctWithdrawal).toBe(false);
    expect(codes([ev("withdrawn", 12)])).toEqual(expect.arrayContaining([
      "ALARM_NOT_RAISED", "EXIT_NOT_CONFIRMED", "POWER_NOT_ISOLATED", "UNJUSTIFIED_WITHDRAWAL",
    ]));
  });

  it("pool/downwind zone entry deducts, capped", () => {
    const events = [
      ...correctPath().slice(0, -1),
      ev("arc_zone", 60),
      ev("arc_zone", 66),
      ev("arc_zone", 72),
      ev("fire_out", 80),
    ];
    const zone = gas(events).deductions.filter((d) => d.code === "ARC_ZONE");
    expect(zone.reduce((sum, d) => sum + d.points, 0)).toBe(-10);
    expect(zone[0].reasonAr).toContain("بركة الوقود");
  });

  it("rubric lists exactly the codes gas scoring can emit, bilingual", () => {
    expect(SIM3D_GAS_STATION_RUBRIC.map((r) => r.code)).toEqual(SIM3D_GAS_STATION_DEDUCTION_CODES);
    for (const row of SIM3D_GAS_STATION_RUBRIC) {
      expect(row.reasonAr.length).toBeGreaterThan(3);
      expect(row.reasonEn.length).toBeGreaterThan(3);
      expect(row.points).toBeLessThan(0);
    }
    // Other rooms' rubrics unchanged by the gas rows.
    for (const rubric of [SIM3D_RUBRIC, SIM3D_PANEL_RUBRIC, SIM3D_TRANSFORMER_RUBRIC, SIM3D_WAREHOUSE_RUBRIC]) {
      expect(rubric.map((r) => r.code)).not.toContain("FIGHT_BEFORE_EVACUATION");
    }
  });
});

describe("gas station submit mapping (server re-scores)", () => {
  it("validates and maps a correct foam run", () => {
    const submission = validateSim3dSubmission(
      { events: correctPath(), endedBy: "fire_out" },
      { scenarioSeconds: 180 },
    );
    const mapped = buildSim3dResult(submission, {
      scenarioCode: "GASOLINE_FIRE",
      scenarioSeconds: 180,
      requiresHeatIsolation: false,
    });
    expect(mapped.outcome).toMatchObject({ score: 100, passed: true });
    expect(mapped.attempt.scorePercent).toBe(100);
    expect(mapped.result.passed).toBe(true);
    const strengths = JSON.parse(mapped.result.strengths) as Array<{ en: string; ar: string }>;
    expect(strengths.some((s) => s.en.includes("upwind"))).toBe(true);
    expect(strengths.some((s) => s.en.includes("emergency stop"))).toBe(true);
    expect(strengths.some((s) => s.en.includes("AFFF foam"))).toBe(true);
    const competencies = JSON.parse(mapped.result.competencies) as Array<{ correct: number }>;
    expect(competencies.every((c) => c.correct === 1)).toBe(true);
  });

  it("maps water-on-fuel as a critical fail with the gas code", () => {
    const events: Sim3dEvent[] = [
      ev("alarm_raised", 5),
      ev("agent_on_fire", 20, { detail: "WATER" }),
      ev("critical", 20, { detail: "WATER_ON_FUEL" }),
    ];
    const submission = validateSim3dSubmission(
      { events, endedBy: "critical" },
      { scenarioSeconds: 180 },
    );
    const mapped = buildSim3dResult(submission, {
      scenarioCode: "GASOLINE_FIRE",
      scenarioSeconds: 180,
      requiresHeatIsolation: false,
    });
    expect(mapped.outcome.criticalFail).toBe(true);
    expect(mapped.result.passed).toBe(true);
    expect(JSON.parse(mapped.result.criticalErrors)).toContain("WATER_ON_FUEL");
  });
});

describe("gas station post-room questions", () => {
  it("bank is bilingual, from his content, and grades", () => {
    expect(getSim3dQuestions("GASOLINE_FIRE").slice(0, SIM3D_GAS_STATION_QUESTIONS.length)).toEqual(SIM3D_GAS_STATION_QUESTIONS.map((q) => ({ ...q, points: 5, group: `room:${q.id}` })));
    expect(SIM3D_GAS_STATION_QUESTIONS.length).toBeGreaterThanOrEqual(5);
    for (const q of SIM3D_GAS_STATION_QUESTIONS) {
      expect(q.textAr.length).toBeGreaterThan(3);
      expect(q.textEn.length).toBeGreaterThan(3);
      expect(q.options.length).toBeGreaterThanOrEqual(3);
      for (const o of q.options) {
        expect(o.ar.length).toBeGreaterThan(1);
        expect(o.en.length).toBeGreaterThan(1);
      }
      expect(q.options.some((o) => o.id === q.correctId)).toBe(true);
    }
    const pub = publicSim3dQuestions(SIM3D_GAS_STATION_QUESTIONS);
    expect(JSON.stringify(pub)).not.toContain("correctId");
    const allCorrect = Object.fromEntries(
      SIM3D_GAS_STATION_QUESTIONS.map((q) => [q.id, q.correctId]),
    );
    expect(gradeSim3dQuestions(allCorrect, SIM3D_GAS_STATION_QUESTIONS).scorePercent).toBe(100);
    expect(gradeSim3dQuestions({}, SIM3D_GAS_STATION_QUESTIONS).scorePercent).toBe(0);
  });
});
