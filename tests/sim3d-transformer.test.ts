import { describe, expect, it } from "vitest";
import {
  scoreSim3dEvents,
  SIM3D_PANEL_RUBRIC,
  SIM3D_RUBRIC,
  SIM3D_TRANSFORMER_RUBRIC,
  type Sim3dEvent,
} from "@/lib/simulations/sim3d-scoring";
import { buildSim3dResult, validateSim3dSubmission } from "@/lib/simulations/sim3d-submit";
import {
  getSim3dQuestions,
  gradeSim3dQuestions,
  publicSim3dQuestions,
  SIM3D_PANEL_QUESTIONS,
  SIM3D_TRANSFORMER_QUESTIONS,
} from "@/lib/simulations/sim3d-questions";
import { getSim3dRoom } from "@/components/sim3d/room-config";

const ev = (type: Sim3dEvent["type"], atSeconds: number, extra: Partial<Sim3dEvent> = {}): Sim3dEvent => ({
  type,
  atSeconds,
  ...extra,
});
const yard = (events: Sim3dEvent[]) =>
  scoreSim3dEvents(events, { scenarioCode: "ELECTRICAL_TRANSFORMER_FIRE" });

/** Alarm + technician isolate + notify control + CO2 + PASS, fire out. */
const co2Pass: Sim3dEvent[] = [
  ev("alarm_raised", 5),
  ev("power_isolated", 14, { detail: "TECHNICIAN" }),
  ev("control_notified", 18),
  ev("extinguisher_chosen", 22, { detail: "CO2" }),
  ev("extinguisher_lifted", 22, { detail: "CO2" }),
  ev("pin_removed", 27),
  ev("hose_grabbed", 30, { pinRemoved: true }),
  ev("squeeze_attempt", 33, { pinRemoved: true, hoseGrabbed: true }),
  ev("agent_on_fire", 34, { detail: "CO2" }),
  ev("fire_out", 62),
];

describe("transformer yard scoring", () => {
  it("rubric listing shows the mandatory control-notification row (-10, ar/en)", () => {
    const row = SIM3D_TRANSFORMER_RUBRIC.find(
      (r) => r.code === "CONTROL_NOT_NOTIFIED",
    );
    expect(row).toMatchObject({ points: -10, cap: -10 });
    expect(row?.reasonAr).toContain("إبلاغ غرفة التحكم");
    expect(row?.reasonEn).toContain("notify the control room");
    // Kitchen and panel listings stay unchanged (no such step there).
    expect(SIM3D_RUBRIC.some((r) => r.code === "CONTROL_NOT_NOTIFIED")).toBe(false);
    expect(SIM3D_PANEL_RUBRIC.some((r) => r.code === "CONTROL_NOT_NOTIFIED")).toBe(false);
  });

  it("room config is implemented with CO2/ABC correct and water critical", () => {
    const room = getSim3dRoom("ELECTRICAL_TRANSFORMER_FIRE");
    expect(room?.implemented).toBe(true);
    expect(room?.environment).toBe("transformer-yard");
    expect(room?.safeDistanceM).toBe(3);
    expect(room?.scenarioSeconds).toBe(240);
    const byType = Object.fromEntries(room!.extinguishers.map((e) => [e.type, e]));
    expect(byType.CO2.correct).toBe(true);
    expect(byType.DRY_POWDER_ABC.correct).toBe(true);
    expect(byType.WATER.criticalIfUsed).toBe(true);
  });

  it("correct path: alarm + isolation + CO2 passes at 100", () => {
    expect(yard(co2Pass)).toMatchObject({
      score: 100, passed: true, fireOut: true, alarmRaised: true,
      powerIsolated: true, extinguisherType: "CO2",
    });
    expect(yard(co2Pass).deductions).toEqual([]);
  });

  it("ABC dry powder is acceptable (no deduction) and passes", () => {
    const events = co2Pass.map((e) =>
      e.detail === "CO2" ? { ...e, detail: "DRY_POWDER_ABC" } : e,
    );
    expect(yard(events)).toMatchObject({ score: 100, passed: true });
  });

  it("water/foam on a LIVE transformer is a critical fail", () => {
    const result = yard([
      ev("alarm_raised", 5),
      ev("extinguisher_chosen", 14, { detail: "WATER" }),
      ev("pin_removed", 19),
      ev("hose_grabbed", 22, { pinRemoved: true }),
      ev("squeeze_attempt", 25, { pinRemoved: true, hoseGrabbed: true }),
      ev("agent_on_fire", 26, { detail: "WATER" }),
      ev("critical_error", 26, { detail: "WATER_ON_LIVE_TRANSFORMER" }),
      ev("critical", 26, { detail: "WATER_ON_LIVE_TRANSFORMER" }),
    ]);
    expect(result).toMatchObject({ passed: true, criticalFail: true, fireOut: false });
    expect(result.failReasonsEn.join(" ")).toContain("live transformer");
    expect(result.failReasonsAr.join(" ")).toContain("محول حي");
  });

  it("water after isolation spreads the oil pool: -20, not critical", () => {
    const result = yard([
      ev("alarm_raised", 5),
      ev("power_isolated", 14, { detail: "TECHNICIAN" }),
      ev("control_notified", 18),
      ev("extinguisher_chosen", 22, { detail: "WATER" }),
      ev("pin_removed", 27),
      ev("hose_grabbed", 30, { pinRemoved: true }),
      ev("agent_on_fire", 34, { detail: "WATER" }),
      ev("fire_out", 95),
    ]);
    expect(result.criticalFail).toBe(false);
    expect(result.score).toBe(80);
    expect(result.deductions).toMatchObject([{ code: "WRONG_EXTINGUISHER_WATER", points: -20 }]);
    expect(result.deductions[0].reasonEn).toContain("oil pool");
  });

  it("CO2 sprayed before isolation is deducted -10 (cannot go fully out live)", () => {
    const result = yard([
      ev("alarm_raised", 5),
      ev("extinguisher_chosen", 14, { detail: "CO2" }),
      ev("pin_removed", 19),
      ev("hose_grabbed", 22, { pinRemoved: true }),
      ev("control_notified", 24),
      ev("agent_on_fire", 26, { detail: "CO2" }),
      ev("power_isolated", 48, { detail: "CONTROL" }),
      ev("agent_on_fire", 55, { detail: "CO2" }),
      ev("fire_out", 80),
    ]);
    expect(result).toMatchObject({ passed: true, score: 90 });
    expect(result.deductions).toMatchObject([{ code: "SPRAY_BEFORE_ISOLATION", points: -10 }]);
  });

  it("barrier crossings deduct -5 capped -10; sustained stay is critical", () => {
    const zoned = yard([
      ...co2Pass.slice(0, 2),
      ev("arc_zone", 16), ev("arc_zone", 24), ev("arc_zone", 32),
      ...co2Pass.slice(2),
    ]);
    expect(zoned.deductions.filter((d) => d.code === "ARC_ZONE")).toHaveLength(2);
    expect(zoned.deductions[0].reasonEn).toContain("safety barrier");
    expect(zoned.score).toBe(90);

    const critical = yard([
      ev("arc_zone", 12),
      ev("critical_error", 14.5, { detail: "TRANSFORMER_BARRIER_CROSSED" }),
      ev("critical", 14.5, { detail: "TRANSFORMER_BARRIER_CROSSED" }),
    ]);
    expect(critical).toMatchObject({ passed: true, criticalFail: true });
    expect(critical.failReasonsEn.join(" ")).toContain("safety barrier");
  });

  it("touching the live transformer is critical; touching while burning after isolation too", () => {
    expect(yard([ev("panel_open_attempt", 12), ev("critical", 12, { detail: "TRANSFORMER_TOUCHED_LIVE" })]))
      .toMatchObject({ passed: true, criticalFail: true });
    const burning = yard([
      ev("alarm_raised", 5), ev("power_isolated", 14),
      ev("panel_open_attempt", 30, { detail: "BURNING" }),
      ev("critical", 30, { detail: "TRANSFORMER_TOUCHED_LIVE" }),
    ]);
    expect(burning).toMatchObject({ passed: true, criticalFail: true });
    const safe = yard([
      ev("alarm_raised", 5), ev("power_isolated", 14),
      ...co2Pass.slice(2),
      ev("panel_open_attempt", 70),
    ]);
    expect(safe.criticalFail).toBe(false);
  });

  it("out-of-order pin/hose deducts like every room", () => {
    const result = yard([
      ev("alarm_raised", 5),
      ev("power_isolated", 14, { detail: "TECHNICIAN" }),
      ev("control_notified", 18),
      ev("extinguisher_chosen", 22, { detail: "CO2" }),
      ev("hose_grabbed", 26, { pinRemoved: false }),
      ev("squeeze_attempt", 28, { pinRemoved: false, hoseGrabbed: true }),
      ev("pin_removed", 32),
      ev("agent_on_fire", 36, { detail: "CO2" }),
      ev("fire_out", 64),
    ]);
    expect(result.deductions.map((d) => d.code)).toEqual(
      expect.arrayContaining(["HOSE_BEFORE_PIN", "SQUEEZE_BEFORE_PIN"]),
    );
    expect(result.score).toBe(80);
  });

  it("no alarm / no isolation deduct 5 each with transformer wording", () => {
    const events = co2Pass.filter((e) => e.type !== "alarm_raised" && e.type !== "power_isolated");
    // control_notified stays, so only alarm/isolation/spray deduct.
    const result = yard(events);
    // Also sprayed before isolation (-10): total 100-5-5-10.
    expect(result.score).toBe(80);
    expect(result.deductions.map((d) => d.code)).toEqual(
      expect.arrayContaining(["ALARM_NOT_RAISED", "POWER_NOT_ISOLATED", "SPRAY_BEFORE_ISOLATION"]),
    );
    expect(
      result.deductions.find((d) => d.code === "POWER_NOT_ISOLATED")?.reasonEn,
    ).toContain("control room");
  });

  it("leaving with empty extinguisher fails: withdrawal is not a solution", () => {
    const result = yard([
      ev("alarm_raised", 5),
      ev("power_isolated", 14, { detail: "TECHNICIAN" }),
      ev("control_notified", 18),
      ev("extinguisher_chosen", 22, { detail: "CO2" }),
      ev("pin_removed", 27),
      ev("hose_grabbed", 30, { pinRemoved: true }),
      ev("agent_on_fire", 34, { detail: "CO2" }),
      ev("agent_empty", 66),
      ev("withdrawn", 74),
    ]);
    expect(result).toMatchObject({
      passed: false, fireOut: false, withdrawn: true, correctWithdrawal: false, missionComplete: false,
    });
  });

  it("unjustified early withdrawal fails (isolation was reachable)", () => {
    const result = yard([ev("alarm_raised", 5), ev("withdrawn", 12)]);
    expect(result).toMatchObject({ passed: false, correctWithdrawal: false });
    expect(result.deductions.map((d) => d.code)).toContain("UNJUSTIFIED_WITHDRAWAL");
  });

  it("control-room isolation (notification inherent) scores the same as technician + notify", () => {
    const viaControl = co2Pass
      .filter((e) => e.type !== "control_notified")
      .map((e) => (e.type === "power_isolated" ? { ...e, detail: "CONTROL" } : e));
    expect(yard(viaControl)).toMatchObject({ score: 100, passed: true, controlNotified: true });
    expect(yard(viaControl).deductions).toEqual([]);
    // Client emits control_notified at the call, isolation on confirm.
    const callThenConfirm = [
      ev("alarm_raised", 5),
      ev("control_notified", 12),
      ev("power_isolated", 14, { detail: "CONTROL" }),
      ...co2Pass.slice(3),
    ];
    expect(yard(callThenConfirm)).toMatchObject({ score: 100, passed: true });
    // Technician path (co2Pass) is also 100 — identical outcome.
    expect(yard(co2Pass).score).toBe(yard(viaControl).score);
  });

  it("notify before local isolation is also correct (either order, no deduction)", () => {
    const notifyFirst = [
      ev("alarm_raised", 5),
      ev("control_notified", 10),
      ev("power_isolated", 16, { detail: "TECHNICIAN" }),
      ...co2Pass.slice(3),
    ];
    expect(yard(notifyFirst)).toMatchObject({ score: 100, passed: true });
    expect(yard(notifyFirst).deductions).toEqual([]);
  });

  it("using both isolation paths is free (no extra deduction)", () => {
    const both = [
      ev("alarm_raised", 5),
      ev("power_isolated", 14, { detail: "TECHNICIAN" }),
      ev("control_notified", 18),
      ev("power_isolated", 20, { detail: "CONTROL" }),
      ...co2Pass.slice(3),
    ];
    expect(yard(both)).toMatchObject({ score: 100, passed: true });
    const bothReverse = [
      ev("alarm_raised", 5),
      ev("control_notified", 12),
      ev("power_isolated", 14, { detail: "CONTROL" }),
      ev("power_isolated", 20, { detail: "TECHNICIAN" }),
      ...co2Pass.slice(3),
    ];
    expect(yard(bothReverse)).toMatchObject({ score: 100, passed: true });
  });

  it("local isolation without notifying control: -10 once, not critical", () => {
    const noNotify = co2Pass.filter((e) => e.type !== "control_notified");
    const result = yard(noNotify);
    expect(result.criticalFail).toBe(false);
    expect(result.controlNotified).toBe(false);
    expect(result.score).toBe(90);
    // Spraying before notification triggers it; end check must not double-count.
    expect(result.deductions).toMatchObject([{ code: "CONTROL_NOT_NOTIFIED", points: -10 }]);
    expect(result.deductions[0].reasonEn).toContain("mandatory");
    expect(result.deductions[0].reasonAr).toContain("إبلاغ غرفة التحكم");
  });

  it("spray before notification deducts -10 even if notified afterwards", () => {
    const lateNotify = [
      ev("alarm_raised", 5),
      ev("power_isolated", 14, { detail: "TECHNICIAN" }),
      ...co2Pass.slice(3, 7), // choose/lift/pin/hose
      ev("agent_on_fire", 34, { detail: "CO2" }),
      ev("control_notified", 44),
      ev("fire_out", 62),
    ];
    const result = yard(lateNotify);
    expect(result.score).toBe(90);
    expect(result.deductions).toMatchObject([{ code: "CONTROL_NOT_NOTIFIED", points: -10 }]);
  });

  it("missing notification at withdrawal/timeout also deducts -10 once", () => {
    const withdrew = yard([
      ev("alarm_raised", 5),
      ev("power_isolated", 14, { detail: "TECHNICIAN" }),
      ev("extinguisher_chosen", 22, { detail: "CO2" }),
      ev("pin_removed", 27),
      ev("hose_grabbed", 30, { pinRemoved: true }),
      ev("agent_empty", 66),
      ev("withdrawn", 74),
    ]);
    expect(withdrew.deductions.filter((d) => d.code === "CONTROL_NOT_NOTIFIED")).toMatchObject([{ code: "CONTROL_NOT_NOTIFIED", points: -10 }]);
    expect(withdrew.withdrawnStatus).toBe(true);
    expect(withdrew.score).toBeLessThan(70);
  });

  it("water on live transformer stays critical whichever isolation path follows", () => {
    const result = yard([
      ev("alarm_raised", 5),
      ev("control_notified", 10),
      ev("extinguisher_chosen", 14, { detail: "WATER" }),
      ev("pin_removed", 19),
      ev("hose_grabbed", 22, { pinRemoved: true }),
      ev("agent_on_fire", 26, { detail: "WATER" }),
      ev("power_isolated", 40, { detail: "CONTROL" }),
      ev("critical", 40, { detail: "WATER_ON_LIVE_TRANSFORMER" }),
    ]);
    expect(result).toMatchObject({ passed: true, criticalFail: true });
  });

  it("panel scoring is untouched by transformer rules", () => {
    const panelResult = scoreSim3dEvents(
      [
        ev("alarm_raised", 4),
        ev("extinguisher_chosen", 12, { detail: "CO2" }),
        ev("pin_removed", 16),
        ev("hose_grabbed", 18, { pinRemoved: true }),
        ev("agent_on_fire", 22, { detail: "CO2" }),
        ev("fire_out", 48),
      ],
      { scenarioCode: "ELECTRICAL_PANEL_FIRE" },
    );
    // No isolation -5 only; no spray-before-isolation deduction in panel.
    expect(panelResult.score).toBe(95);
    expect(panelResult.deductions.map((d) => d.code)).toEqual(["POWER_NOT_ISOLATED"]);
  });
});

describe("transformer submission mapping + questions", () => {
  const build = (events: Sim3dEvent[], endedBy: string) =>
    buildSim3dResult(validateSim3dSubmission({ events, endedBy }, { scenarioSeconds: 180 }), {
      scenarioCode: "ELECTRICAL_TRANSFORMER_FIRE",
      scenarioSeconds: 180,
      requiresHeatIsolation: false,
    });

  it("maps strengths/weaknesses with transformer wording", () => {
    const abc = build(
      co2Pass.map((e) => (e.detail === "CO2" ? { ...e, detail: "DRY_POWDER_ABC" } : e)),
      "fire_out",
    );
    expect(abc.attempt.passed).toBe(true);
    const weaknesses = JSON.parse(abc.result.weaknesses) as Array<{ en: string }>;
    expect(weaknesses.some((w) => w.en.includes("oil pool"))).toBe(true);
    const co2 = build(co2Pass, "fire_out");
    const strengths = JSON.parse(co2.result.strengths) as Array<{ en: string }>;
    expect(strengths.some((s) => s.en.includes("local switch (technician)"))).toBe(true);
    expect(strengths.some((s) => s.en.includes("Notified the control room"))).toBe(true);
    const competencies = JSON.parse(co2.result.competencies) as Array<{ type: string; correct: number }>;
    expect(competencies.find((c) => c.type === "EXTINGUISHER_CHOICE")?.correct).toBe(1);
    expect(competencies.find((c) => c.type === "ALARM_AND_ISOLATION")?.correct).toBe(1);
  });

  it("accepts withdrawn/critical terminals and records critical codes", () => {
    const critical = build(
      [
        ev("critical_error", 20, { detail: "TRANSFORMER_BARRIER_CROSSED" }),
        ev("critical", 20, { detail: "TRANSFORMER_BARRIER_CROSSED" }),
      ],
      "critical",
    );
    expect(critical.attempt).toMatchObject({ passed: true, criticalFail: true });
    expect(JSON.parse(critical.result.criticalErrors)).toEqual(["TRANSFORMER_BARRIER_CROSSED"]);
  });

  it("has 6 bilingual transformer questions; panel bank unchanged", () => {
    expect(SIM3D_TRANSFORMER_QUESTIONS).toHaveLength(6);
    for (const q of SIM3D_TRANSFORMER_QUESTIONS) {
      expect(q.textAr.length).toBeGreaterThan(0);
      expect(q.textEn.length).toBeGreaterThan(0);
      expect(q.options.length).toBeGreaterThanOrEqual(3);
      for (const o of q.options) {
        expect(o.ar.length).toBeGreaterThan(0);
        expect(o.en.length).toBeGreaterThan(0);
      }
    }
    expect(
      publicSim3dQuestions(getSim3dQuestions("ELECTRICAL_TRANSFORMER_FIRE"))
        .map((q) => q.id)
        .slice(0, SIM3D_TRANSFORMER_QUESTIONS.length),
    ).toEqual(SIM3D_TRANSFORMER_QUESTIONS.map((q) => q.id));
    expect(
      JSON.stringify(publicSim3dQuestions(getSim3dQuestions("ELECTRICAL_TRANSFORMER_FIRE"))),
    ).not.toContain("correctId");
    expect(getSim3dQuestions("ELECTRICAL_PANEL_FIRE").slice(0, SIM3D_PANEL_QUESTIONS.length)).toEqual(SIM3D_PANEL_QUESTIONS.map((q) => ({ ...q, points: 5, group: `room:${q.id}` })));
    const allRight = Object.fromEntries(
      SIM3D_TRANSFORMER_QUESTIONS.map((q) => [q.id, q.correctId]),
    );
    expect(
      gradeSim3dQuestions(allRight, SIM3D_TRANSFORMER_QUESTIONS),
    ).toMatchObject({ correct: 6, scorePercent: 100 });
    const notifyQ = SIM3D_TRANSFORMER_QUESTIONS.find((q) => q.id === "transformer-notify-control");
    expect(notifyQ?.options.find((o) => o.id === notifyQ.correctId)?.en).toContain("mandatory");
  });
});
