import { describe, expect, it } from "vitest";
import { scoreSim3dEvents, type Sim3dEvent } from "@/lib/simulations/sim3d-scoring";
import { buildSim3dResult, validateSim3dSubmission } from "@/lib/simulations/sim3d-submit";
import {
  combineSim3dScores,
  getSim3dQuestions,
  gradeSim3dQuestions,
  publicSim3dQuestions,
  SIM3D_PANEL_QUESTIONS,
  SIM3D_QUESTIONS,
} from "@/lib/simulations/sim3d-questions";

const ev = (type: Sim3dEvent["type"], atSeconds: number, extra: Partial<Sim3dEvent> = {}): Sim3dEvent => ({
  type,
  atSeconds,
  ...extra,
});
const panel = (events: Sim3dEvent[]) =>
  scoreSim3dEvents(events, { scenarioCode: "ELECTRICAL_PANEL_FIRE" });

/** Alarm + isolate + CO2 + PASS, fire out. */
const co2Pass: Sim3dEvent[] = [
  ev("alarm_raised", 4),
  ev("power_isolated", 10),
  ev("extinguisher_chosen", 16, { detail: "CO2" }),
  ev("extinguisher_lifted", 16, { detail: "CO2" }),
  ev("pin_removed", 20),
  ev("hose_grabbed", 22, { pinRemoved: true }),
  ev("squeeze_attempt", 24, { pinRemoved: true, hoseGrabbed: true }),
  ev("agent_on_fire", 25, { detail: "CO2" }),
  ev("fire_out", 48),
];

describe("electrical panel scoring", () => {
  it("CO2 + alarm + isolation passes at 100", () => {
    expect(panel(co2Pass)).toMatchObject({
      score: 100, passed: true, fireOut: true, alarmRaised: true,
      powerIsolated: true, extinguisherType: "CO2",
    });
    expect(panel(co2Pass).deductions).toEqual([]);
  });

  it("ABC dry powder is acceptable (no deduction) and passes", () => {
    const events = co2Pass.map((e) =>
      e.detail === "CO2" ? { ...e, detail: "DRY_POWDER_ABC" } : e,
    );
    expect(panel(events)).toMatchObject({ score: 100, passed: true });
  });

  it("water on a LIVE panel is a critical fail", () => {
    const result = panel([
      ev("alarm_raised", 4),
      ev("extinguisher_chosen", 10, { detail: "WATER" }),
      ev("pin_removed", 14),
      ev("hose_grabbed", 16, { pinRemoved: true }),
      ev("squeeze_attempt", 18, { pinRemoved: true, hoseGrabbed: true }),
      ev("agent_on_fire", 19, { detail: "WATER" }),
      ev("critical_error", 19, { detail: "WATER_ON_LIVE_PANEL" }),
      ev("critical", 19, { detail: "WATER_ON_LIVE_PANEL" }),
    ]);
    expect(result).toMatchObject({ passed: true, criticalFail: true, fireOut: false });
    expect(result.failReasonsEn.join(" ")).toContain("live electrical panel");
    expect(result.failReasonsAr.join(" ")).toContain("حية");
  });

  it("water after isolation is heavily deducted (-20) but not critical", () => {
    const result = panel([
      ev("alarm_raised", 4),
      ev("power_isolated", 10),
      ev("extinguisher_chosen", 16, { detail: "WATER" }),
      ev("pin_removed", 20),
      ev("hose_grabbed", 22, { pinRemoved: true }),
      ev("agent_on_fire", 25, { detail: "WATER" }),
      ev("fire_out", 70),
    ]);
    expect(result.criticalFail).toBe(false);
    expect(result.score).toBe(80);
    expect(result.deductions).toMatchObject([{ code: "WRONG_EXTINGUISHER_WATER", points: -20 }]);
  });

  it("deducts 5 each for no alarm and no isolation when fire is out", () => {
    const events = co2Pass.filter((e) => e.type !== "alarm_raised" && e.type !== "power_isolated");
    const result = panel(events);
    expect(result.score).toBe(90);
    expect(result.deductions.map((d) => d.code)).toEqual(
      expect.arrayContaining(["ALARM_NOT_RAISED", "POWER_NOT_ISOLATED"]),
    );
    expect(result.passed).toBe(true);
  });

  it("swapping before the pin is free; pin pulled on water then swap is -5", () => {
    const free = panel([
      ev("alarm_raised", 3),
      ev("power_isolated", 8),
      ev("extinguisher_chosen", 12, { detail: "WATER" }),
      ev("extinguisher_swapped", 15, { detail: "CO2" }),
      ev("pin_removed", 18),
      ev("hose_grabbed", 20, { pinRemoved: true }),
      ev("agent_on_fire", 22, { detail: "CO2" }),
      ev("fire_out", 45),
    ]);
    expect(free).toMatchObject({ score: 100, passed: true });

    const costly = panel([
      ev("alarm_raised", 3),
      ev("power_isolated", 8),
      ev("extinguisher_chosen", 12, { detail: "WATER" }),
      ev("pin_removed", 14),
      ev("extinguisher_swapped", 17, { detail: "CO2" }),
      ev("pin_removed", 20),
      ev("hose_grabbed", 22, { pinRemoved: true }),
      ev("agent_on_fire", 24, { detail: "CO2" }),
      ev("fire_out", 48),
    ]);
    expect(costly.score).toBe(95);
    expect(costly.deductions).toMatchObject([{ code: "SWAP_AFTER_PIN", points: -5 }]);
  });

  it("arc-zone entries deduct -5 capped -10; sustained stay is critical via event", () => {
    const zoned = panel([
      ...co2Pass.slice(0, 2),
      ev("arc_zone", 12), ev("arc_zone", 20), ev("arc_zone", 30),
      ...co2Pass.slice(2),
    ]);
    expect(zoned.deductions.filter((d) => d.code === "ARC_ZONE")).toHaveLength(2);
    expect(zoned.score).toBe(90);

    const critical = panel([
      ev("arc_zone", 10),
      ev("critical_error", 12, { detail: "ARC_FLASH_ZONE" }),
      ev("critical", 12, { detail: "ARC_FLASH_ZONE" }),
    ]);
    expect(critical).toMatchObject({ passed: true, criticalFail: true });
  });

  it("opening the live panel is critical; after isolation it is not", () => {
    expect(panel([ev("panel_open_attempt", 10), ev("critical", 10)])).toMatchObject({
      passed: true, criticalFail: true,
    });
    const safe = panel([
      ev("alarm_raised", 3), ev("power_isolated", 8),
      ev("panel_open_attempt", 12),
      ...co2Pass.slice(2),
    ]);
    expect(safe.criticalFail).toBe(false);
  });

  it("leaving with empty extinguisher fails: withdrawal is not a solution", () => {
    const result = panel([
      ev("alarm_raised", 4),
      ev("power_isolated", 10),
      ev("extinguisher_chosen", 16, { detail: "CO2" }),
      ev("pin_removed", 20),
      ev("hose_grabbed", 22, { pinRemoved: true }),
      ev("agent_on_fire", 25, { detail: "CO2" }),
      ev("agent_empty", 55),
      ev("withdrawn", 62),
    ]);
    expect(result).toMatchObject({
      passed: false, fireOut: false, withdrawn: true, correctWithdrawal: false, missionComplete: false,
    });
    expect(result.failReasonsEn.join(" ")).toContain("below the pass mark");
  });

  it("leaving after a reasonable attempt still fails", () => {
    const result = panel([
      ev("alarm_raised", 4),
      ev("extinguisher_chosen", 12, { detail: "DRY_POWDER_ABC" }),
      ev("pin_removed", 16),
      ev("hose_grabbed", 18, { pinRemoved: true }),
      ev("agent_on_fire", 30, { detail: "DRY_POWDER_ABC" }),
      ev("withdrawn", 70), // arcing continues, isolation not done (-5)
    ]);
    expect(result).toMatchObject({ passed: false, missionComplete: false });
  });

  it("immediate withdrawal with a full extinguisher fails (gave up)", () => {
    const result = panel([ev("withdrawn", 8)]);
    expect(result).toMatchObject({ passed: false, correctWithdrawal: false });
    expect(result.deductions.map((d) => d.code)).toContain("UNJUSTIFIED_WITHDRAWAL");
    expect(result.score).toBe(0); // unjustified + mission not completed + no action + missed steps
  });

  it("empty then timeout (no withdrawal) deducts -15 and fails", () => {
    const result = panel([
      ev("alarm_raised", 4), ev("power_isolated", 10),
      ev("extinguisher_chosen", 16, { detail: "CO2" }),
      ev("pin_removed", 20), ev("hose_grabbed", 22, { pinRemoved: true }),
      ev("agent_on_fire", 25, { detail: "CO2" }),
      ev("agent_empty", 55), ev("timeout", 180),
    ]);
    expect(result.passed).toBe(false);
    expect(result.deductions.map((d) => d.code)).toEqual(expect.arrayContaining(["EXTINGUISHER_EMPTY", "MISSION_NOT_COMPLETED"]));
  });

  it("empty, swap to a fresh extinguisher, fire out: passes", () => {
    const result = panel([
      ev("alarm_raised", 4), ev("power_isolated", 10),
      ev("extinguisher_chosen", 16, { detail: "CO2" }),
      ev("pin_removed", 20), ev("hose_grabbed", 22, { pinRemoved: true }),
      ev("agent_on_fire", 25, { detail: "CO2" }),
      ev("agent_empty", 55),
      ev("extinguisher_swapped", 65, { detail: "DRY_POWDER_ABC" }),
      ev("pin_removed", 68), ev("hose_grabbed", 70, { pinRemoved: true }),
      ev("agent_on_fire", 73, { detail: "DRY_POWDER_ABC" }),
      ev("fire_out", 95),
    ]);
    expect(result).toMatchObject({ passed: true, score: 100 });
  });

  it("kitchen scoring is untouched by panel rules", () => {
    const kitchen = scoreSim3dEvents(
      [
        ev("extinguisher_lifted", 8), ev("pin_removed", 12),
        ev("hose_grabbed", 14, { pinRemoved: true }), ev("fire_out", 42),
      ],
      { requiresHeatIsolation: true },
    );
    expect(kitchen.score).toBe(95); // only heat isolation
    expect(kitchen.withdrawn).toBe(false);
  });
});

describe("panel submission validation + result mapping", () => {
  const build = (events: Sim3dEvent[], endedBy: string) =>
    buildSim3dResult(validateSim3dSubmission({ events, endedBy }, { scenarioSeconds: 180 }), {
      scenarioCode: "ELECTRICAL_PANEL_FIRE",
      scenarioSeconds: 180,
      requiresHeatIsolation: false,
    });

  it("accepts withdrawn and critical terminals", () => {
    expect(build([...co2Pass.slice(0, 8), ev("agent_empty", 55), ev("withdrawn", 60)], "withdrawn")
      .attempt.passed).toBe(false);
    const critical = build(
      [ev("critical_error", 10, { detail: "ARC_FLASH_ZONE" }), ev("critical", 10, { detail: "ARC_FLASH_ZONE" })],
      "critical",
    );
    expect(critical.attempt).toMatchObject({ passed: true, criticalFail: true });
    expect(JSON.parse(critical.result.criticalErrors)).toEqual(["ARC_FLASH_ZONE"]);
  });

  it("ABC residue is a weakness note; CO2 choice is a strength", () => {
    const abc = build(
      co2Pass.map((e) => (e.detail === "CO2" ? { ...e, detail: "DRY_POWDER_ABC" } : e)),
      "fire_out",
    );
    const weaknesses = JSON.parse(abc.result.weaknesses) as Array<{ en: string }>;
    expect(weaknesses.some((w) => w.en.includes("residue"))).toBe(true);
    const co2 = build(co2Pass, "fire_out");
    const strengths = JSON.parse(co2.result.strengths) as Array<{ en: string }>;
    expect(strengths.some((s) => s.en.includes("CO₂"))).toBe(true);
    expect(strengths.some((s) => s.en.includes("alarm"))).toBe(true);
    const competencies = JSON.parse(co2.result.competencies) as Array<{ type: string; correct: number }>;
    expect(competencies.find((c) => c.type === "EXTINGUISHER_CHOICE")?.correct).toBe(1);
    expect(competencies.find((c) => c.type === "ALARM_AND_ISOLATION")?.correct).toBe(1);
  });

  it("leaving before extinguishing reports fire-not-extinguished weakness", () => {
    const mapping = build(
      [...co2Pass.slice(0, 8), ev("agent_empty", 55), ev("withdrawn", 62)],
      "withdrawn",
    );
    expect(mapping.attempt.passed).toBe(false);
    const weaknesses = JSON.parse(mapping.result.weaknesses) as Array<{ en: string }>;
    expect(weaknesses.some((w) => w.en.includes("not extinguished"))).toBe(true);
  });
});

describe("panel question bank", () => {
  it("has 5 bilingual panel questions; kitchen bank unchanged by default", () => {
    expect(SIM3D_PANEL_QUESTIONS).toHaveLength(5);
    for (const q of SIM3D_PANEL_QUESTIONS) {
      expect(q.textAr.length).toBeGreaterThan(0);
      expect(q.options.length).toBeGreaterThanOrEqual(3);
    }
    // Scenario bank first, approved fire-book questions appended.
    expect(
      publicSim3dQuestions(getSim3dQuestions("ELECTRICAL_PANEL_FIRE"))
        .map((q) => q.id)
        .slice(0, SIM3D_PANEL_QUESTIONS.length),
    ).toEqual(SIM3D_PANEL_QUESTIONS.map((q) => q.id));
    expect(publicSim3dQuestions().map((q) => q.id)).toEqual(SIM3D_QUESTIONS.map((q) => q.id));
    expect(JSON.stringify(publicSim3dQuestions(getSim3dQuestions("ELECTRICAL_PANEL_FIRE")))).not.toContain("correctId");
  });

  it("grades against the panel bank and combines with mission outcome", () => {
    const allRight = Object.fromEntries(SIM3D_PANEL_QUESTIONS.map((q) => [q.id, q.correctId]));
    expect(gradeSim3dQuestions(allRight, SIM3D_PANEL_QUESTIONS)).toMatchObject({
      correct: 5, scorePercent: 100,
    });
    expect(gradeSim3dQuestions(allRight)).toMatchObject({ correct: 0 }); // wrong bank
    expect(
      combineSim3dScores({
        simulatorScore: 90, questionsScorePercent: 80,
        fireOut: false, criticalFail: false, correctWithdrawal: false,
      }),
    ).toEqual({ finalScore: 87, passed: true });
  });
});
