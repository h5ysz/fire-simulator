import { describe, expect, it } from "vitest";
import { getSim3dRoom } from "@/components/sim3d/room-config";
import {
  scoreSim3dEvents,
  sim3dObjectiveReady,
  type Sim3dEvent,
} from "@/lib/simulations/sim3d-scoring";

const ev = (type: Sim3dEvent["type"], atSeconds: number, extra: Partial<Sim3dEvent> = {}): Sim3dEvent => ({ type, atSeconds, ...extra });

describe("mission durations (Yaser: simple rooms 3:00, complex rooms longer)", () => {
  it("kitchen/panel 3:00, transformer/warehouse/gas 4:00, industrial/archive 5:00", () => {
    expect(getSim3dRoom("KITCHEN_OIL_FIRE")?.scenarioSeconds).toBe(180);
    expect(getSim3dRoom("ELECTRICAL_PANEL_FIRE")?.scenarioSeconds).toBe(180);
    expect(getSim3dRoom("ELECTRICAL_TRANSFORMER_FIRE")?.scenarioSeconds).toBe(240);
    expect(getSim3dRoom("WAREHOUSE_FIRE")?.scenarioSeconds).toBe(240);
    expect(getSim3dRoom("GASOLINE_FIRE")?.scenarioSeconds).toBe(240);
    expect(getSim3dRoom("INDUSTRIAL_EQUIPMENT_FIRE")?.scenarioSeconds).toBe(300);
    expect(getSim3dRoom("WOODEN_ROOM_FIRE")?.scenarioSeconds).toBe(300);
  });

  it("idle trainee: timeout is mission-not-completed -50 plus no-action -25, score below pass", () => {
    const idle = scoreSim3dEvents([ev("timeout", 180)], { scenarioCode: "KITCHEN_OIL_FIRE", scenarioSeconds: 180 });
    expect(idle).toMatchObject({ score: 25, passed: false, timedOut: true, missionComplete: false });
    expect(idle.deductions.map((d) => d.code)).toContain("MISSION_NOT_COMPLETED");
  });

  it("critical error deducts -20 but does not override a >=70 score", () => {
    const r = scoreSim3dEvents([
      ev("alarm_raised", 5), ev("power_isolated", 10),
      ev("critical_error", 20, { detail: "PANEL_OPENED_LIVE" }),
      ev("fire_out", 60),
    ], { scenarioCode: "ELECTRICAL_PANEL_FIRE", scenarioSeconds: 180 });
    expect(r).toMatchObject({ score: 80, passed: true, criticalFail: true, missionComplete: true });
  });

  it("objective button readiness: archive needs full evacuation sequence", () => {
    const partial = [ev("alarm_raised", 5), ev("people_evacuated", 60, { detail: "ALL_OUT" })];
    expect(sim3dObjectiveReady(partial, { scenarioCode: "WOODEN_ROOM_FIRE", scenarioSeconds: 300, elapsedSeconds: 70 })).toBe(false);
    const full = [...partial, ev("door_contained", 70), ev("fire_service_called", 80)];
    expect(sim3dObjectiveReady(full, { scenarioCode: "WOODEN_ROOM_FIRE", scenarioSeconds: 300, elapsedSeconds: 90 })).toBe(true);
  });

  it("objective button readiness: industrial needs headcount + missing report", () => {
    const base = [
      ev("estop_pressed", 5), ev("exit_confirmed", 20), ev("alarm_raised", 25),
      ev("power_isolated", 35), ev("fire_service_called", 45),
    ];
    expect(sim3dObjectiveReady(base, { scenarioCode: "INDUSTRIAL_EQUIPMENT_FIRE", scenarioSeconds: 300, elapsedSeconds: 60 })).toBe(false);
    const full = [...base, ev("headcount_done", 55), ev("missing_reported", 65)];
    expect(sim3dObjectiveReady(full, { scenarioCode: "INDUSTRIAL_EQUIPMENT_FIRE", scenarioSeconds: 300, elapsedSeconds: 70 })).toBe(true);
  });

  it("objective button readiness: early unjustified withdrawal is not ready", () => {
    expect(sim3dObjectiveReady([ev("alarm_raised", 5)], { scenarioCode: "WAREHOUSE_FIRE", scenarioSeconds: 240, elapsedSeconds: 20 })).toBe(false);
    const threatened = [ev("alarm_raised", 5), ev("flammables_involved", 100)];
    // Withdrawal is not a solution: fire rooms complete only by extinguishing.
    expect(sim3dObjectiveReady(threatened, { scenarioCode: "WAREHOUSE_FIRE", scenarioSeconds: 240, elapsedSeconds: 110 })).toBe(false);
  });
});

describe("idle / early-exit cannot pass in any room", () => {
  const rooms: Array<[string, number]> = [
    ["KITCHEN_OIL_FIRE", 180], ["ELECTRICAL_PANEL_FIRE", 180],
    ["ELECTRICAL_TRANSFORMER_FIRE", 240], ["WAREHOUSE_FIRE", 240],
    ["GASOLINE_FIRE", 240], ["INDUSTRIAL_EQUIPMENT_FIRE", 300],
    ["WOODEN_ROOM_FIRE", 300],
  ];
  it("idle full duration: simulator <=30, perfect questions at 70/30 cannot rescue", () => {
    for (const [code, secs] of rooms) {
      const r = scoreSim3dEvents([ev("timeout", secs)], {
        scenarioCode: code, scenarioSeconds: secs,
        requiresHeatIsolation: code === "KITCHEN_OIL_FIRE",
      });
      expect(r.score, code).toBeLessThanOrEqual(30);
      expect(r.passed, code).toBe(false);
      expect(r.score * 0.7 + 100 * 0.3, code).toBeLessThan(70);
      expect(r.deductions.map((d) => d.code), code).toContain("MISSION_NOT_COMPLETED");
      expect(r.deductions.map((d) => d.code), code).toContain("NO_MISSION_ACTION");
    }
  });
  it("immediate exit doing nothing fails hard", () => {
    for (const [code, secs] of rooms.slice(1)) {
      const r = scoreSim3dEvents([ev("withdrawn", 5)], { scenarioCode: code, scenarioSeconds: secs });
      expect(r.score, code).toBeLessThanOrEqual(30);
      expect(r.passed, code).toBe(false);
    }
  });
  it("partial attempt, fire not out at timeout, cannot pass even with perfect questions", () => {
    const r = scoreSim3dEvents([
      ev("alarm_raised", 5), ev("power_isolated", 15),
      ev("extinguisher_chosen", 25, { detail: "CO2" }),
      ev("agent_on_fire", 40, { detail: "CO2" }), ev("timeout", 180),
    ], { scenarioCode: "ELECTRICAL_PANEL_FIRE", scenarioSeconds: 180 });
    expect(r.score).toBe(50);
    expect(r.score * 0.7 + 30).toBeLessThan(70);
  });
});

import { readWithdrawnStatus, resultStatusFor } from "@/lib/simulations/grading";
describe("withdrawn status «منسحب / Withdrawn»", () => {
  it("early exit is withdrawn, distinct from fail, below pass", () => {
    const out = scoreSim3dEvents([ev("withdrawn", 10)], { scenarioCode: "ELECTRICAL_PANEL_FIRE", scenarioSeconds: 180 });
    expect(out.withdrawnStatus).toBe(true);
    expect(out.passed).toBe(false);
    expect(out.score).toBeLessThan(70);
    expect(resultStatusFor({ passed: out.passed, withdrawn: out.withdrawnStatus })).toBe("WITHDRAWN");
  });
  it("stored record reads back; mission-complete ending is not withdrawn", () => {
    expect(readWithdrawnStatus(JSON.stringify({ sim3d: { withdrawnStatus: true, endedBy: "withdrawn", missionComplete: false } }))).toBe(true);
    expect(readWithdrawnStatus(JSON.stringify({ sim3d: { withdrawnStatus: false, endedBy: "withdrawn", missionComplete: true } }))).toBe(false);
    expect(readWithdrawnStatus(JSON.stringify({ sim3d: { endedBy: "fire_out" } }))).toBe(false);
  });
});
