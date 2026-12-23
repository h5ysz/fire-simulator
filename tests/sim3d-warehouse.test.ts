import { describe, expect, it } from "vitest";
import {
  scoreSim3dEvents,
  SIM3D_PANEL_RUBRIC,
  SIM3D_RUBRIC,
  SIM3D_TRANSFORMER_RUBRIC,
  SIM3D_WAREHOUSE_DEDUCTION_CODES,
  SIM3D_WAREHOUSE_RUBRIC,
  type DeductionCode,
  type Sim3dEvent,
} from "@/lib/simulations/sim3d-scoring";
import { buildSim3dResult, validateSim3dSubmission } from "@/lib/simulations/sim3d-submit";
import {
  getSim3dQuestions,
  gradeSim3dQuestions,
  publicSim3dQuestions,
  SIM3D_WAREHOUSE_QUESTIONS,
} from "@/lib/simulations/sim3d-questions";
import { getSim3dRoom } from "@/components/sim3d/room-config";

const ev = (
  type: Sim3dEvent["type"],
  atSeconds: number,
  extra: Partial<Sim3dEvent> = {},
): Sim3dEvent => ({ type, atSeconds, ...extra });
const wh = (events: Sim3dEvent[]) =>
  scoreSim3dEvents(events, { scenarioCode: "WAREHOUSE_FIRE" });
const codes = (events: Sim3dEvent[]) => wh(events).deductions.map((d) => d.code);

/** Yaser's sequence: alarm -> confirm exits -> water/ABC -> PASS -> out. */
const correctPath = (agent = "DRY_POWDER_ABC"): Sim3dEvent[] => [
  ev("alarm_raised", 8),
  ev("exit_confirmed", 18),
  ev("extinguisher_chosen", 25, { detail: agent }),
  ev("extinguisher_lifted", 25, { detail: agent }),
  ev("pin_removed", 35),
  ev("hose_grabbed", 38, { pinRemoved: true }),
  ev("squeeze_attempt", 41, { pinRemoved: true, hoseGrabbed: true }),
  ev("agent_on_fire", 42, { detail: agent }),
  ev("fire_out", 70),
];

describe("warehouse room config (Yaser's site content)", () => {
  it("is his cardboard scenario: water/ABC correct, CO2 and wet chemical wrong", () => {
    const room = getSim3dRoom("WAREHOUSE_FIRE");
    expect(room?.implemented).toBe(true);
    expect(room?.environment).toBe("warehouse");
    expect(room?.title.ar).toContain("حريق كرتون في مستودع تخزين");
    expect(room?.safeDistanceM).toBe(2);
    expect(room?.scenarioSeconds).toBe(240);
    const byType = Object.fromEntries(room!.extinguishers.map((e) => [e.type, e]));
    expect(byType.WATER.correct).toBe(true);
    expect(byType.DRY_POWDER_ABC.correct).toBe(true);
    expect(byType.CO2.correct).toBe(false);
    expect(byType.WET_CHEMICAL.correct).toBe(false);
    expect(byType.WATER.criticalIfUsed).toBeUndefined();
    expect(JSON.stringify(room)).not.toMatch(/charger|شاحن/);
  });
});

describe("warehouse scoring", () => {
  it("correct path with ABC passes at 100", () => {
    expect(wh(correctPath())).toMatchObject({
      score: 100, passed: true, fireOut: true,
      alarmRaised: true, exitConfirmed: true,
      extinguisherType: "DRY_POWDER_ABC",
    });
    expect(wh(correctPath()).deductions).toEqual([]);
  });

  it("water is correct with no isolation step at all", () => {
    expect(wh(correctPath("WATER"))).toMatchObject({
      score: 100, passed: true, criticalFail: false,
    });
    expect(wh(correctPath("WATER")).deductions).toEqual([]);
  });

  it("fighting before the alarm deducts -10; never alarming -5 more", () => {
    const noAlarm = correctPath().filter((e) => e.type !== "alarm_raised");
    expect(codes(noAlarm)).toEqual(
      expect.arrayContaining(["FIGHT_BEFORE_ALARM", "ALARM_NOT_RAISED"]),
    );
    expect(wh(noAlarm).score).toBe(85);
    const lateAlarm = [
      ...correctPath().filter((e) => e.type !== "alarm_raised"),
      ev("alarm_raised", 55),
    ];
    expect(codes(lateAlarm)).toContain("FIGHT_BEFORE_ALARM");
    expect(codes(lateAlarm)).not.toContain("ALARM_NOT_RAISED");
    expect(wh(lateAlarm).score).toBe(90);
  });

  it("not confirming the exit route deducts -5", () => {
    const events = correctPath().filter((e) => e.type !== "exit_confirmed");
    expect(codes(events)).toEqual(["EXIT_NOT_CONFIRMED"]);
    expect(wh(events).score).toBe(95);
    expect(wh(events).exitConfirmed).toBe(false);
  });

  it("CO2 on deep-seated cardboard deducts -10 once", () => {
    const events = [...correctPath("CO2"), ev("agent_on_fire", 55, { detail: "CO2" })];
    expect(codes(events)).toEqual(["CO2_DEEP_SEATED"]);
    expect(wh(events).score).toBe(90);
  });

  it("wet chemical (Class K) deducts -10 once", () => {
    expect(codes(correctPath("WET_CHEMICAL"))).toEqual(["WRONG_EXTINGUISHER_WET_CHEMICAL"]);
    expect(wh(correctPath("WET_CHEMICAL")).score).toBe(90);
  });

  it("PASS out of order deducts and is not blocked", () => {
    const events: Sim3dEvent[] = [
      ev("alarm_raised", 5),
      ev("exit_confirmed", 12),
      ev("extinguisher_chosen", 20, { detail: "WATER" }),
      ev("hose_grabbed", 25, { pinRemoved: false }),
      ev("squeeze_attempt", 27, { pinRemoved: false, hoseGrabbed: true }),
      ev("pin_removed", 30),
      ev("squeeze_attempt", 32, { pinRemoved: true, hoseGrabbed: false }),
      ev("agent_on_fire", 40, { detail: "WATER" }),
      ev("fire_out", 75),
    ];
    expect(codes(events)).toEqual(
      expect.arrayContaining(["HOSE_BEFORE_PIN", "SQUEEZE_BEFORE_PIN", "SQUEEZE_BEFORE_HOSE"]),
    );
    expect(wh(events).score).toBe(70);
  });

  it.each([
    ["FORKLIFT_INTO_SMOKE", "رافعة"],
    ["RAISING_ROLLER_SHUTTER", "الرولر"],
    ["MOVING_BURNING_STOCK", "تحريك"],
    ["SMOKE_ZONE_STAYED", "دخان"],
    ["STAYED_FIGHTING_FLAMMABLES", "قابلة للاشتعال"],
  ])("critical error %s is critical (-20) with bilingual reason; pass by score", (detail, arFragment) => {
    const result = wh([ev("alarm_raised", 5), ev("critical_error", 20, { detail })]);
    expect(result.criticalFail).toBe(true);
    expect(result.passed).toBe(true);
    expect(result.failReasonsAr.join(" ")).toContain(arFragment);
    expect(result.failReasonsEn.join(" ")).not.toContain("Critical safety error");
  });

  it("moving burning cardboard by hand (panel_open_attempt) is critical", () => {
    const result = wh([ev("alarm_raised", 5), ev("panel_open_attempt", 20)]);
    expect(result.criticalFail).toBe(true);
    expect(result.failReasonsEn.join(" ")).toMatch(/burning/i);
  });

  it("dense-smoke zone entry deducts, capped -10", () => {
    const events = [
      ...correctPath(),
      ev("arc_zone", 45), ev("arc_zone", 50), ev("arc_zone", 55),
    ];
    const arc = wh(events).deductions.filter((d) => d.code === "ARC_ZONE");
    expect(arc.reduce((sum, d) => sum + d.points, 0)).toBe(-10);
    expect(wh(events).score).toBe(90);
  });

  it("swap after pulling the pin deducts -5", () => {
    const events: Sim3dEvent[] = [
      ev("alarm_raised", 5),
      ev("exit_confirmed", 12),
      ev("extinguisher_chosen", 20, { detail: "CO2" }),
      ev("pin_removed", 28),
      ev("extinguisher_swapped", 35, { detail: "WATER" }),
      ev("pin_removed", 45),
      ev("hose_grabbed", 48, { pinRemoved: true }),
      ev("squeeze_attempt", 50, { pinRemoved: true, hoseGrabbed: true }),
      ev("agent_on_fire", 52, { detail: "WATER" }),
      ev("fire_out", 80),
    ];
    expect(codes(events)).toEqual(["SWAP_AFTER_PIN"]);
    expect(wh(events).score).toBe(95);
  });

  it("leaving after alarm/exit fails: withdrawal is not a solution", () => {
    const result = wh([
      ev("alarm_raised", 8), ev("exit_confirmed", 18), ev("withdrawn", 35),
    ]);
    expect(result).toMatchObject({ correctWithdrawal: false, missionComplete: false, passed: false });
  });

  it("leaving with empty extinguisher fails: swap and extinguish", () => {
    const events: Sim3dEvent[] = [
      ev("alarm_raised", 8), ev("exit_confirmed", 18),
      ev("extinguisher_chosen", 25, { detail: "WATER" }),
      ev("agent_on_fire", 40, { detail: "WATER" }),
      ev("agent_empty", 65), ev("withdrawn", 75),
    ];
    const result = wh(events);
    expect(result.missionComplete).toBe(false);
    expect(result.passed).toBe(false);
    expect(codes(events)).toContain("EXTINGUISHER_EMPTY");
  });

  it("leaving after serious attempt/prolonged still fails", () => {
    expect(wh([
      ev("alarm_raised", 8), ev("exit_confirmed", 18),
      ev("agent_on_fire", 30, { detail: "DRY_POWDER_ABC" }), ev("withdrawn", 45),
    ]).missionComplete).toBe(false);
    expect(wh([
      ev("alarm_raised", 8), ev("exit_confirmed", 18), ev("withdrawn", 95),
    ]).missionComplete).toBe(false);
  });

  it("early withdrawal without alarm/exit/attempt fails", () => {
    const result = wh([ev("withdrawn", 12)]);
    expect(result.passed).toBe(false);
    expect(result.correctWithdrawal).toBe(false);
    expect(result.deductions.map((d) => d.code)).toEqual(
      expect.arrayContaining(["ALARM_NOT_RAISED", "EXIT_NOT_CONFIRMED", "UNJUSTIFIED_WITHDRAWAL"]),
    );
  });

  it("flammables threatened/involved: leaving fails, fighting on is facing it", () => {
    const threatened = wh([
      ev("alarm_raised", 8), ev("exit_confirmed", 18),
      ev("flammables_threatened", 72), ev("withdrawn", 80),
    ]);
    expect(threatened).toMatchObject({ missionComplete: false, passed: false });
    const foughtOn = wh([
      ev("alarm_raised", 8), ev("exit_confirmed", 18),
      ev("flammables_threatened", 72), ev("flammables_involved", 102),
      ev("agent_on_fire", 110, { detail: "WATER" }), ev("withdrawn", 120),
    ]);
    expect(foughtOn.deductions.map((d) => d.code)).not.toContain("FIGHTING_FLAMMABLE_LIQUIDS");
    expect(foughtOn.passed).toBe(false); // left before extinguishing
  });

  it("handling flammables before flames reach them deducts -15, not critical", () => {
    const result = wh([
      ev("alarm_raised", 8), ev("exit_confirmed", 18),
      ev("flammables_handled", 30), ev("withdrawn", 40),
    ]);
    expect(result.criticalFail).toBe(false);
    expect(result.deductions.map((d) => d.code)).toContain("HANDLING_FLAMMABLES");
    expect(result.deductions.map((d) => d.code)).toContain("MISSION_NOT_COMPLETED");
  });

  it("handling flammables after flames reach them is critical", () => {
    const result = wh([
      ev("alarm_raised", 8), ev("flammables_involved", 102),
      ev("flammables_handled", 110),
    ]);
    expect(result.criticalFail).toBe(true);
    expect(result.failReasonsAr.join(" ")).toContain("قابلة للاشتعال");
  });

  it("spraying after involved is facing the fire: no deduction, not critical", () => {
    const stayed = wh([
      ev("alarm_raised", 8), ev("exit_confirmed", 18),
      ev("flammables_involved", 102),
      ev("agent_on_fire", 105, { detail: "WATER" }),
      ev("agent_on_fire", 112, { detail: "WATER" }),
    ]);
    expect(stayed.criticalFail).toBe(false);
    expect(stayed.deductions.map((d) => d.code)).not.toContain("FIGHTING_FLAMMABLE_LIQUIDS");
  });

  it("timeout and empty without withdrawal fail", () => {
    expect(wh([ev("alarm_raised", 8), ev("timeout", 240)]).passed).toBe(false);
    const empty = wh([
      ev("alarm_raised", 8), ev("exit_confirmed", 18),
      ev("agent_on_fire", 40, { detail: "CO2" }),
      ev("agent_empty", 60), ev("timeout", 180),
    ]);
    expect(empty.passed).toBe(false);
    expect(empty.deductions.map((d) => d.code)).toContain("EXTINGUISHER_EMPTY");
  });
});

describe("warehouse rubric completeness", () => {
  it("displayed rubric AR/EN lists every emittable deduction code exactly", () => {
    expect(SIM3D_WAREHOUSE_RUBRIC.map((r) => r.code)).toEqual(
      SIM3D_WAREHOUSE_DEDUCTION_CODES,
    );
    for (const row of SIM3D_WAREHOUSE_RUBRIC) {
      expect(row.reasonAr.length).toBeGreaterThan(3);
      expect(row.reasonEn.length).toBeGreaterThan(3);
      expect(row.points).toBeLessThan(0);
    }
  });

  it("every rubric code is actually emittable by warehouse scoring", () => {
    const scenarios: Sim3dEvent[][] = [
      correctPath(),
      correctPath().filter((e) => e.type !== "alarm_raised"),
      correctPath().filter((e) => e.type !== "exit_confirmed"),
      correctPath("CO2"),
      correctPath("WET_CHEMICAL"),
      [ev("hose_grabbed", 5, { pinRemoved: false }),
       ev("squeeze_attempt", 6, { pinRemoved: false, hoseGrabbed: false }),
       ev("squeeze_attempt", 7, { pinRemoved: true, hoseGrabbed: false })],
      [ev("aim_top", 10), ev("too_close", 11), ev("waste_agent", 12), ev("no_sweep", 13)],
      [ev("alarm_raised", 5), ev("extinguisher_chosen", 10, { detail: "CO2" }),
       ev("pin_removed", 15), ev("extinguisher_swapped", 20, { detail: "WATER" })],
      [ev("arc_zone", 10)],
      [ev("alarm_raised", 5), ev("flammables_involved", 100),
       ev("agent_on_fire", 110, { detail: "WATER" }), ev("withdrawn", 120)],
      [ev("alarm_raised", 5), ev("flammables_handled", 20), ev("withdrawn", 40)],
      [ev("withdrawn", 10)],
      [ev("ended_early", 10)],
      [ev("alarm_raised", 5), ev("agent_on_fire", 20, { detail: "WATER" }),
       ev("agent_empty", 30), ev("timeout", 180)],
    ];
    const emitted = new Set<DeductionCode>();
    for (const scenario of scenarios) {
      for (const d of wh(scenario).deductions) emitted.add(d.code);
    }
    expect([...emitted].sort()).toEqual([...SIM3D_WAREHOUSE_DEDUCTION_CODES].sort());
  });

  it("warehouse codes do not leak into kitchen/panel/transformer rubrics", () => {
    for (const rubric of [SIM3D_RUBRIC, SIM3D_PANEL_RUBRIC, SIM3D_TRANSFORMER_RUBRIC]) {
      const listed = rubric.map((r) => r.code);
      expect(listed).not.toContain("EXIT_NOT_CONFIRMED");
      expect(listed).not.toContain("WRONG_EXTINGUISHER_WET_CHEMICAL");
      expect(listed).not.toContain("CO2_DEEP_SEATED");
      expect(listed).not.toContain("FIGHT_BEFORE_ALARM");
      expect(listed).not.toContain("FIGHTING_FLAMMABLE_LIQUIDS");
      expect(listed).not.toContain("HANDLING_FLAMMABLES");
    }
  });
});

describe("warehouse server result + questions", () => {
  const build = (events: Sim3dEvent[], endedBy: string) =>
    buildSim3dResult(
      validateSim3dSubmission({ events, endedBy }, { scenarioSeconds: 180 }),
      { scenarioCode: "WAREHOUSE_FIRE", scenarioSeconds: 180, requiresHeatIsolation: false },
    );

  it("server re-scores, strengths name exit confirmation and correct agent", () => {
    const mapped = build(correctPath("WATER"), "fire_out");
    expect(mapped.attempt.score).toBe(100);
    expect(mapped.attempt.passed).toBe(true);
    expect(mapped.outcome.exitConfirmed).toBe(true);
    const strengths = (JSON.parse(mapped.result.strengths) as Array<{ en: string }>)
      .map((x) => x.en).join(" ");
    expect(strengths).toMatch(/exit/i);
    expect(strengths).toMatch(/water/i);
    expect(JSON.stringify(mapped)).not.toMatch(/charger|شاحن/);
  });

  it("critical forklift/shutter map to critical errors on the server", () => {
    for (const detail of ["FORKLIFT_INTO_SMOKE", "RAISING_ROLLER_SHUTTER", "STAYED_FIGHTING_FLAMMABLES"]) {
      const mapped = build(
        [ev("alarm_raised", 5), ev("critical_error", 20, { detail }), ev("critical", 20, { detail })],
        "critical",
      );
      expect(mapped.attempt.criticalFail).toBe(true);
      expect(mapped.result.criticalErrors).toContain(detail);
    }
  });

  it("exit_confirmed is an accepted event type; unknown types rejected", () => {
    expect(
      validateSim3dSubmission(
        { events: [ev("exit_confirmed", 10), ev("withdrawn", 40)], endedBy: "withdrawn" },
        { scenarioSeconds: 180 },
      ).events,
    ).toHaveLength(2);
    expect(() =>
      validateSim3dSubmission(
        { events: [{ type: "teleport", atSeconds: 1 }, ev("withdrawn", 5)], endedBy: "withdrawn" },
        { scenarioSeconds: 180 },
      ),
    ).toThrow();
  });

  it("question bank is bilingual, hides correctId, grades 100%", () => {
    expect(SIM3D_WAREHOUSE_QUESTIONS.length).toBeGreaterThanOrEqual(5);
    expect(getSim3dQuestions("WAREHOUSE_FIRE").slice(0, SIM3D_WAREHOUSE_QUESTIONS.length)).toEqual(SIM3D_WAREHOUSE_QUESTIONS.map((q) => ({ ...q, points: 5, group: `room:${q.id}` })));
    const pub = publicSim3dQuestions(SIM3D_WAREHOUSE_QUESTIONS);
    expect(JSON.stringify(pub)).not.toContain("correctId");
    for (const q of SIM3D_WAREHOUSE_QUESTIONS) {
      expect(q.textAr.length).toBeGreaterThan(3);
      expect(q.textEn.length).toBeGreaterThan(3);
      expect(q.options.some((o) => o.id === q.correctId)).toBe(true);
    }
    const answers = Object.fromEntries(
      SIM3D_WAREHOUSE_QUESTIONS.map((q) => [q.id, q.correctId]),
    );
    const graded = gradeSim3dQuestions(answers, SIM3D_WAREHOUSE_QUESTIONS);
    expect(graded.correct).toBe(SIM3D_WAREHOUSE_QUESTIONS.length);
    expect(JSON.stringify(SIM3D_WAREHOUSE_QUESTIONS)).not.toMatch(/charger|شاحن/);
  });
});
