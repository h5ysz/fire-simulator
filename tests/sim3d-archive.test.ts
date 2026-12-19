import { describe, expect, it } from "vitest";
import {
  scoreSim3dEvents,
  SIM3D_ARCHIVE_DEDUCTION_CODES,
  SIM3D_ARCHIVE_RUBRIC,
  SIM3D_GAS_STATION_RUBRIC,
  SIM3D_INDUSTRIAL_RUBRIC,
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
  SIM3D_ARCHIVE_QUESTIONS,
} from "@/lib/simulations/sim3d-questions";
import { getSim3dRoom } from "@/components/sim3d/room-config";

const ev = (
  type: Sim3dEvent["type"],
  atSeconds: number,
  extra: Partial<Sim3dEvent> = {},
): Sim3dEvent => ({ type, atSeconds, ...extra });
const arc = (events: Sim3dEvent[]) =>
  scoreSim3dEvents(events, { scenarioCode: "WOODEN_ROOM_FIRE", scenarioSeconds: 240 });
const codes = (events: Sim3dEvent[]) => arc(events).deductions.map((d) => d.code);

/**
 * Evacuation-leader sequence: alarm + shout -> direct the public ->
 * wheelchair assisted / child reunited / clerk stopped -> everyone
 * out -> door contained from outside -> fire service called.
 * The extinguisher is last and optional.
 */
const evacuation = (): Sim3dEvent[] => [
  ev("alarm_raised", 6),
  ev("people_directed", 9, { detail: "SHOUT" }),
  ev("person_hazard", 14, { detail: "CLERK_RETURNING" }),
  ev("clerk_stopped", 18),
  ev("people_directed", 24, { detail: "REROUTE_SIDE" }),
  ev("wheelchair_assisted", 40),
  ev("child_reunited", 55),
  ev("rooms_swept", 70),
  ev("people_evacuated", 85, { detail: "ALL_OUT" }),
  ev("door_contained", 95),
  ev("fire_service_called", 105),
];
const fightLast = (agent = "WATER"): Sim3dEvent[] => [
  ...evacuation(),
  ev("extinguisher_chosen", 112, { detail: agent }),
  ev("extinguisher_lifted", 112, { detail: agent }),
  ev("pin_removed", 118),
  ev("hose_grabbed", 121, { pinRemoved: true }),
  ev("squeeze_attempt", 124, { pinRemoved: true, hoseGrabbed: true }),
  ev("agent_on_fire", 125, { detail: agent }),
  ev("fire_out", 150),
];

describe("archive room config (public hall evacuation)", () => {
  it("is renamed, implemented, 240s, water/ABC correct, CO2/wet wrong, no critical agent", () => {
    const room = getSim3dRoom("WOODEN_ROOM_FIRE");
    expect(room?.implemented).toBe(true);
    expect(room?.environment).toBe("archive-room");
    expect(room?.roomCode).toBe("BUILDING");
    expect(room?.title.ar).toBe("إخلاء قاعة الأرشيف العامة — الممر يمتلئ دخانًا");
    expect(room?.title.en).toBe(
      "Public archive hall evacuation — the corridor fills with smoke",
    );
    expect(room?.safeDistanceM).toBe(2);
    expect(room?.scenarioSeconds).toBe(240);
    const byType = Object.fromEntries(room!.extinguishers.map((e) => [e.type, e]));
    expect(byType.WATER.correct).toBe(true);
    expect(byType.DRY_POWDER_ABC.correct).toBe(true);
    expect(byType.CO2.correct).toBe(false);
    expect(byType.WET_CHEMICAL.correct).toBe(false);
    for (const option of room!.extinguishers) {
      expect(option.criticalIfUsed).toBeFalsy();
    }
    expect(room?.learningObjective.ar).toContain("كرسي متحرك");
    expect(room?.learningObjective.ar).toContain("قائد إخلاء");
    expect(room?.criticalErrors).toHaveLength(7);
  });
});

describe("archive scoring — evacuation first", () => {
  it("correct evacuation passes at 100 without extinguishing (fire still burning)", () => {
    const result = arc([...evacuation(), ev("withdrawn", 115)]);
    expect(result).toMatchObject({
      score: 100, passed: true, fireOut: false,
      withdrawn: true, correctWithdrawal: true,
      alarmRaised: true, fireServiceCalled: true,
      peopleEvacuated: true, wheelchairAssisted: true,
      childReunited: true, doorContained: true,
    });
    expect(result.deductions).toEqual([]);
  });

  it("fire-out pass with water last, and with ABC", () => {
    expect(arc(fightLast("WATER"))).toMatchObject({
      score: 100, passed: true, fireOut: true, criticalFail: false,
      extinguisherType: "WATER",
    });
    expect(arc(fightLast("DRY_POWDER_ABC"))).toMatchObject({
      score: 100, passed: true, fireOut: true, criticalFail: false,
    });
  });

  it("fighting before evacuation and before alarm deducts -10 each", () => {
    const events: Sim3dEvent[] = [
      ev("extinguisher_chosen", 8, { detail: "WATER" }),
      ev("pin_removed", 14),
      ev("hose_grabbed", 17, { pinRemoved: true }),
      ev("agent_on_fire", 20, { detail: "WATER" }),
      ev("agent_on_fire", 30, { detail: "WATER" }),
      ...evacuation().map((e) => ({ ...e, atSeconds: e.atSeconds + 40 })),
      ev("fire_out", 170),
    ];
    expect(codes(events)).toEqual(["FIGHT_BEFORE_EVACUATION", "FIGHT_BEFORE_ALARM"]);
    expect(arc(events).score).toBe(80);
    expect(arc(events).deductions[0].reasonAr).toContain("الأشخاص أولًا");
  });

  it("CO2 and wet chemical each deduct -10 once with archive wording; water never critical", () => {
    const co2 = [...fightLast("CO2"), ev("agent_on_fire", 140, { detail: "CO2" })];
    // agent_on_fire after fire_out in list order is re-sorted by time: 140 < 150.
    expect(codes(co2)).toEqual(["CO2_DEEP_SEATED"]);
    expect(arc(co2).deductions[0].reasonAr).toContain("ماء أو ABC");
    const wet = fightLast("WET_CHEMICAL");
    expect(codes(wet)).toEqual(["WRONG_EXTINGUISHER_WET_CHEMICAL"]);
    expect(arc(wet).score).toBe(90);
    expect(arc(wet).criticalFail).toBe(false);
  });

  it("alarm never raised deducts the archive -10 (not the staff-room -5)", () => {
    const events = [...evacuation().filter((e) => e.type !== "alarm_raised"), ev("withdrawn", 115)];
    const alarm = arc(events).deductions.find((d) => d.code === "ALARM_NOT_RAISED");
    expect(alarm?.points).toBe(-10);
    expect(alarm?.reasonAr).toContain("لا يعرف المبنى");
    // No correct withdrawal without the alarm, but people are out so
    // it is not unjustified either.
    expect(arc(events).correctWithdrawal).toBe(false);
    expect(codes(events)).not.toContain("UNJUSTIFIED_WITHDRAWAL");
    expect(arc(events).passed).toBe(true);
    expect(arc(events).failReasonsAr.join(" ")).toContain("الإنذار لم يُطلق");
  });

  it("fire service never called deducts -5 and blocks the withdrawal pass", () => {
    const events = [
      ...evacuation().filter((e) => e.type !== "fire_service_called"),
      ev("withdrawn", 115),
    ];
    expect(codes(events)).toEqual(["FIRE_SERVICE_NOT_CALLED"]);
    expect(arc(events).score).toBe(95);
    expect(arc(events).passed).toBe(true);
  });

  it("door not contained deducts -10 on withdrawal and timeout, not on fire-out", () => {
    const noDoor = evacuation().filter((e) => e.type !== "door_contained");
    const withdrawn = [...noDoor, ev("withdrawn", 115)];
    expect(codes(withdrawn)).toEqual(["DOOR_NOT_CONTAINED"]);
    expect(arc(withdrawn).passed).toBe(true);
    expect(arc(withdrawn).failReasonsEn.join(" ")).toContain("archive door");
    const timeout = [...noDoor, ev("timeout", 240)];
    expect(codes(timeout)).toContain("DOOR_NOT_CONTAINED");
    expect(arc(timeout).failReasonsEn.join(" ")).toContain("04:00");
    const fireOut = [
      ...noDoor,
      ev("extinguisher_chosen", 112, { detail: "WATER" }),
      ev("pin_removed", 118),
      ev("hose_grabbed", 121, { pinRemoved: true }),
      ev("agent_on_fire", 125, { detail: "WATER" }),
      ev("fire_out", 150),
    ];
    expect(codes(fireOut)).not.toContain("DOOR_NOT_CONTAINED");
    expect(arc(fireOut).passed).toBe(true);
  });

  it("clerk returning and never stopped deducts -10; stopped is free", () => {
    const notStopped = [
      ...evacuation().filter((e) => e.type !== "clerk_stopped"),
      ev("withdrawn", 115),
    ];
    expect(codes(notStopped)).toEqual(["CLERK_NOT_STOPPED"]);
    expect(arc(notStopped).score).toBe(90);
    expect(codes([...evacuation(), ev("withdrawn", 115)])).toEqual([]);
  });

  it("person hazards deduct -5 each capped -10; clerk hazard is not double-counted", () => {
    const events: Sim3dEvent[] = [
      ev("alarm_raised", 6),
      ev("person_hazard", 12, { detail: "FILMING_BLOCKING" }),
      ev("person_hazard", 20, { detail: "LIFT_HEADING" }),
      ev("person_hazard", 28, { detail: "MOTHER_RETURNING" }),
      ...evacuation()
        .filter((e) => e.type !== "alarm_raised")
        .map((e) => ({ ...e, atSeconds: e.atSeconds + 40 })),
      ev("withdrawn", 160),
    ];
    const hazard = arc(events).deductions.filter((d) => d.code === "PERSON_IN_HAZARD");
    expect(hazard.reduce((sum, d) => sum + d.points, 0)).toBe(-10);
    expect(codes(events)).not.toContain("CLERK_NOT_STOPPED");
    expect(arc(events).score).toBe(90);
    expect(arc(events).passed).toBe(true);
  });

  it("smoke exposure deducts -5 each capped -10", () => {
    const events: Sim3dEvent[] = [
      ...evacuation(),
      ev("smoke_exposure", 108),
      ev("smoke_exposure", 110),
      ev("smoke_exposure", 112),
      ev("withdrawn", 115),
    ];
    const smoke = arc(events).deductions.filter((d) => d.code === "SMOKE_EXPOSURE");
    expect(smoke.reduce((sum, d) => sum + d.points, 0)).toBe(-10);
    expect(arc(events).score).toBe(90);
  });

  it("PASS out of order, aim/too-close/waste/no-sweep and swap-after-pin deduct", () => {
    const events: Sim3dEvent[] = [
      ...evacuation(),
      ev("extinguisher_chosen", 112, { detail: "CO2" }),
      ev("hose_grabbed", 116, { pinRemoved: false }),
      ev("squeeze_attempt", 118, { pinRemoved: false, hoseGrabbed: true }),
      ev("pin_removed", 120),
      ev("extinguisher_swapped", 124, { detail: "WATER" }),
      ev("pin_removed", 128),
      ev("squeeze_attempt", 130, { pinRemoved: true, hoseGrabbed: false }),
      ev("hose_grabbed", 132, { pinRemoved: true }),
      ev("aim_top", 136),
      ev("too_close", 138),
      ev("waste_agent", 140),
      ev("no_sweep", 142),
      ev("agent_on_fire", 144, { detail: "WATER" }),
      ev("fire_out", 170),
    ];
    expect(codes(events)).toEqual(
      expect.arrayContaining([
        "HOSE_BEFORE_PIN", "SQUEEZE_BEFORE_PIN", "SQUEEZE_BEFORE_HOSE",
        "SWAP_AFTER_PIN", "AIM_TOP", "TOO_CLOSE", "WASTE_AGENT", "NO_SWEEP",
      ]),
    );
    // -10 x3 (PASS order) -5 x5 (swap/aim/close/waste/sweep) = -55
    expect(arc(events).score).toBe(45);
    expect(arc(events).passed).toBe(false);
  });
});

describe("archive people deductions (no pass gates)", () => {
  it("leaving the wheelchair visitor deducts; 85 still passes by score", () => {
    const events = fightLast().filter((e) => e.type !== "wheelchair_assisted");
    const result = arc(events);
    expect(codes(events)).toContain("WHEELCHAIR_NOT_ASSISTED");
    expect(result.score).toBe(85);
    expect(result.passed).toBe(true);
    expect(result.failReasonsAr.join(" ")).toContain("الكرسي المتحرك");
    expect(result.failReasonsEn.join(" ")).toContain("wheelchair");
  });

  it("leaving the child deducts; score still passes", () => {
    const events = [
      ...evacuation().filter((e) => e.type !== "child_reunited"),
      ev("withdrawn", 115),
    ];
    const result = arc(events);
    expect(codes(events)).toContain("CHILD_NOT_REUNITED");
    expect(result.correctWithdrawal).toBe(true);
    expect(result.passed).toBe(true);
    expect(result.failReasonsEn.join(" ")).toContain("child");
  });

  it("people not all out deducts -15 and fails; partial people_evacuated does not count", () => {
    const events = [
      ...evacuation().filter((e) => e.type !== "people_evacuated"),
      ev("people_evacuated", 90, { detail: "PARTIAL" }),
      ev("withdrawn", 115),
    ];
    const result = arc(events);
    expect(result.peopleEvacuated).toBe(false);
    expect(codes(events)).toContain("PEOPLE_NOT_EVACUATED");
    expect(codes(events)).toContain("UNJUSTIFIED_WITHDRAWAL");
    expect(result.passed).toBe(false);
    expect(result.failReasonsAr.join(" ")).toContain("ليس كل الجمهور برا");
  });

  it("fire out with people still inside never passes", () => {
    const events: Sim3dEvent[] = [
      ev("alarm_raised", 6),
      ev("extinguisher_chosen", 12, { detail: "WATER" }),
      ev("pin_removed", 18),
      ev("hose_grabbed", 21, { pinRemoved: true }),
      ev("agent_on_fire", 25, { detail: "WATER" }),
      ev("fire_out", 60),
    ];
    const result = arc(events);
    expect(result.fireOut).toBe(true);
    expect(result.passed).toBe(false);
    expect(codes(events)).toEqual(
      expect.arrayContaining([
        "FIGHT_BEFORE_EVACUATION",
        "PEOPLE_NOT_EVACUATED",
        "WHEELCHAIR_NOT_ASSISTED",
        "CHILD_NOT_REUNITED",
        "FIRE_SERVICE_NOT_CALLED",
      ]),
    );
  });

  it("withdrawing early with people inside is unjustified (-20) and fails", () => {
    const events = [ev("alarm_raised", 6), ev("withdrawn", 30)];
    const result = arc(events);
    expect(result.correctWithdrawal).toBe(false);
    expect(codes(events)).toContain("UNJUSTIFIED_WITHDRAWAL");
    expect(result.passed).toBe(false);
    expect(result.failReasonsEn.join(" ")).toContain("still inside");
  });

  it("timeout and ended-early apply the ended-without rows", () => {
    const timeout = arc([ev("alarm_raised", 6), ev("timeout", 240)]);
    expect(timeout.passed).toBe(false);
    expect(timeout.timedOut).toBe(true);
    expect(codes([ev("alarm_raised", 6), ev("timeout", 240)])).toEqual(
      expect.arrayContaining([
        "PEOPLE_NOT_EVACUATED", "WHEELCHAIR_NOT_ASSISTED",
        "CHILD_NOT_REUNITED", "DOOR_NOT_CONTAINED", "FIRE_SERVICE_NOT_CALLED",
      ]),
    );
    const early = [ev("alarm_raised", 6), ev("ended_early", 60)];
    expect(codes(early)).toContain("PEOPLE_NOT_EVACUATED");
    expect(codes(early)).not.toContain("DOOR_NOT_CONTAINED");
    expect(arc(early).passed).toBe(false);
  });

  it("empty extinguisher then correct evacuation withdrawal still passes", () => {
    const events: Sim3dEvent[] = [
      ...evacuation(),
      ev("extinguisher_chosen", 112, { detail: "WATER" }),
      ev("pin_removed", 118),
      ev("hose_grabbed", 121, { pinRemoved: true }),
      ev("agent_on_fire", 125, { detail: "WATER" }),
      ev("agent_empty", 150),
      ev("withdrawn", 160),
    ];
    expect(arc(events).correctWithdrawal).toBe(true);
    expect(arc(events).passed).toBe(true);
    expect(codes(events)).not.toContain("EXTINGUISHER_EMPTY");
  });
});

describe("archive critical errors", () => {
  it.each([
    ["LIFT_USED", "المصعد"],
    ["WINDOW_BROKEN", "كسر النوافذ"],
    ["CLOSED_SELF_IN", "على النفس"],
    ["SENT_TO_CUT_EXIT", "قطعه الدخان"],
    ["CLERK_REACHED_DOCUMENTS", "وثائق"],
    ["STAYED_IN_DENSE_SMOKE", "الدخان الكثيف"],
    ["MOTHER_REENTERED", "الأم"],
  ])("critical error %s is critical (-20) with bilingual reason; pass by score", (detail, arFragment) => {
    const result = arc([
      ev("alarm_raised", 6),
      ev("critical_error", 40, { detail }),
      ev("critical", 40, { detail }),
    ]);
    expect(result.criticalFail).toBe(true);
    expect(result.passed).toBe(true);
    expect(result.failReasonsAr.join(" ")).toContain(arFragment);
    expect(result.failReasonsEn.join(" ")).not.toContain("Critical safety error");
  });
});

describe("archive rubric parity + other rooms unchanged", () => {
  it("displayed rubric matches every code scoring can emit, AR/EN complete", () => {
    expect(SIM3D_ARCHIVE_RUBRIC.map((r) => r.code)).toEqual(
      SIM3D_ARCHIVE_DEDUCTION_CODES,
    );
    for (const row of SIM3D_ARCHIVE_RUBRIC) {
      expect(row.reasonAr.length).toBeGreaterThan(3);
      expect(row.reasonEn.length).toBeGreaterThan(3);
      expect(row.points).toBeLessThan(0);
    }
    const byCode = Object.fromEntries(SIM3D_ARCHIVE_RUBRIC.map((r) => [r.code, r]));
    expect(byCode.ALARM_NOT_RAISED.points).toBe(-10);
    expect(byCode.WHEELCHAIR_NOT_ASSISTED.points).toBe(-15);
    expect(byCode.CHILD_NOT_REUNITED.points).toBe(-15);
    expect(byCode.PEOPLE_NOT_EVACUATED.points).toBe(-15);
    expect(byCode.SMOKE_EXPOSURE.cap).toBe(-10);
    expect(byCode.PERSON_IN_HAZARD.cap).toBe(-10);
    // Archive-only rows never leak into other rooms' rubrics.
    for (const rubric of [
      SIM3D_RUBRIC, SIM3D_PANEL_RUBRIC, SIM3D_TRANSFORMER_RUBRIC,
      SIM3D_WAREHOUSE_RUBRIC, SIM3D_GAS_STATION_RUBRIC, SIM3D_INDUSTRIAL_RUBRIC,
    ]) {
      const rubricCodes = rubric.map((r) => r.code);
      expect(rubricCodes).not.toContain("PEOPLE_NOT_EVACUATED");
      expect(rubricCodes).not.toContain("WHEELCHAIR_NOT_ASSISTED");
      expect(rubricCodes).not.toContain("DOOR_NOT_CONTAINED");
      expect(rubricCodes).not.toContain("SMOKE_EXPOSURE");
      expect(rubricCodes).not.toContain("PERSON_IN_HAZARD");
    }
  });

  it("other rooms keep their alarm value and outcome defaults", () => {
    const warehouse = scoreSim3dEvents(
      [ev("withdrawn", 30)],
      { scenarioCode: "WAREHOUSE_FIRE" },
    );
    expect(
      warehouse.deductions.find((d) => d.code === "ALARM_NOT_RAISED")?.points,
    ).toBe(-5);
    expect(warehouse).toMatchObject({
      peopleEvacuated: false, wheelchairAssisted: false,
      childReunited: false, doorContained: false,
    });
    const kitchen = scoreSim3dEvents([ev("fire_out", 60)], {});
    expect(kitchen.passed).toBe(true);
    expect(kitchen.peopleEvacuated).toBe(false);
  });
});

describe("archive questions + submit mapping", () => {
  it("has 7 bilingual questions keyed by scenario, answers hidden publicly", () => {
    expect(SIM3D_ARCHIVE_QUESTIONS).toHaveLength(7);
    expect(getSim3dQuestions("WOODEN_ROOM_FIRE")).toBe(SIM3D_ARCHIVE_QUESTIONS);
    for (const q of SIM3D_ARCHIVE_QUESTIONS) {
      expect(q.textAr.length).toBeGreaterThan(3);
      expect(q.textEn.length).toBeGreaterThan(3);
      expect(q.options.some((o) => o.id === q.correctId)).toBe(true);
      for (const o of q.options) {
        expect(o.ar.length).toBeGreaterThan(1);
        expect(o.en.length).toBeGreaterThan(1);
      }
    }
    const pub = publicSim3dQuestions(SIM3D_ARCHIVE_QUESTIONS);
    expect(JSON.stringify(pub)).not.toContain("correctId");
    const allRight = Object.fromEntries(
      SIM3D_ARCHIVE_QUESTIONS.map((q) => [q.id, q.correctId]),
    );
    expect(gradeSim3dQuestions(allRight, SIM3D_ARCHIVE_QUESTIONS).scorePercent).toBe(100);
  });

  it("server accepts the new archive events and maps the evacuation debrief", () => {
    const submission = validateSim3dSubmission(
      { events: [...evacuation(), ev("withdrawn", 115)], endedBy: "withdrawn" },
      { scenarioSeconds: 240 },
    );
    const mapped = buildSim3dResult(submission, {
      scenarioCode: "WOODEN_ROOM_FIRE",
      scenarioSeconds: 240,
      requiresHeatIsolation: false,
    });
    expect(mapped.outcome.passed).toBe(true);
    expect(mapped.outcome.score).toBe(100);
    expect(mapped.result.strengths).toContain("كل الجمهور");
    expect(mapped.result.strengths).toContain("الكرسي المتحرك");
    expect(mapped.result.strengths).toContain("الطفل");
    expect(mapped.result.strengths).toContain("حصر الحريق");
    expect(mapped.result.strengths).toContain("للمخرج الجانبي");
    expect(mapped.result.weaknesses).not.toContain("لم يتم إطفاء الحريق");
    expect(mapped.attempt.answers).toContain("people_evacuated");
    expect(mapped.result.competencies).toContain("PUBLIC_EVACUATION");
  });

  it("server re-scores a fire-out that left people inside as a fail", () => {
    const events: Sim3dEvent[] = [
      ev("alarm_raised", 6),
      ev("agent_on_fire", 25, { detail: "WATER" }),
      ev("fire_out", 60),
    ];
    const mapped = buildSim3dResult(
      validateSim3dSubmission({ events, endedBy: "fire_out" }, { scenarioSeconds: 240 }),
      { scenarioCode: "WOODEN_ROOM_FIRE", scenarioSeconds: 240, requiresHeatIsolation: false },
    );
    expect(mapped.outcome.passed).toBe(false);
    expect(mapped.result.passed).toBe(false);
    expect(mapped.result.weaknesses).toContain("ليس كل الجمهور برا");
  });

  it("rejects unknown event types in a submitted log", () => {
    expect(() =>
      validateSim3dSubmission(
        { events: [{ type: "teleport", atSeconds: 1 }, ev("withdrawn", 2)], endedBy: "withdrawn" },
        { scenarioSeconds: 240 },
      ),
    ).toThrow();
  });
});
