import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveSim3dFinalOutcome } from "@/lib/simulations/sim3d-questions";
import { companySheetXml } from "@/lib/simulations/company-export";
import { normalizeDigits } from "@/lib/utils";
import { normalizeNationalId } from "@/lib/simulations/links";
import { defaultSessionPeriod } from "@/lib/simulations/course-session";
import { buildTrainerAnalytics } from "@/lib/simulations/trainer-analytics";
import {
  SIM3D_ARCHIVE_RUBRIC,
  SIM3D_GAS_STATION_RUBRIC,
  SIM3D_INDUSTRIAL_RUBRIC,
  SIM3D_PANEL_RUBRIC,
  SIM3D_RUBRIC,
  SIM3D_TRANSFORMER_RUBRIC,
  SIM3D_WAREHOUSE_RUBRIC,
} from "@/lib/simulations/sim3d-scoring";
import { SIM3D_ROOMS } from "@/components/sim3d/room-config";

const drivingHtml = readFileSync("public/driving-simulator.html", "utf8");
const simulatorTsx = readFileSync("src/components/sim3d/simulator-3d.tsx", "utf8");

describe("H1: withdrawn/incomplete + questions never stores a pass", () => {
  for (const weight of [0, 70, 100]) {
    it(`withdrawn with perfect questions at weight ${weight}`, () => {
      const out = resolveSim3dFinalOutcome({
        gradingMode: "graded",
        simulatorWeightPercent: weight,
        simulatorScore: 100,
        simulatorPassed: true,
        questionsScorePercent: 100,
        fireOut: false,
        criticalFail: false,
        missionComplete: false,
        withdrawnStatus: true,
      });
      expect(out.passed).toBe(false);
      expect(out.finalScore).toBeLessThanOrEqual(69);
    });
    it(`mission-incomplete (idle) with perfect questions at weight ${weight}`, () => {
      const out = resolveSim3dFinalOutcome({
        gradingMode: "graded",
        simulatorWeightPercent: weight,
        simulatorScore: 0,
        simulatorPassed: false,
        questionsScorePercent: 100,
        fireOut: false,
        criticalFail: false,
        missionComplete: false,
        withdrawnStatus: false,
      });
      expect(out.passed).toBe(false);
      expect(out.finalScore).toBeLessThanOrEqual(69);
    });
  }
  it("completed mission still passes on the combined score alone", () => {
    const out = resolveSim3dFinalOutcome({
      gradingMode: "graded",
      simulatorWeightPercent: 70,
      simulatorScore: 80,
      simulatorPassed: true,
      questionsScorePercent: 90,
      fireOut: true,
      criticalFail: true,
      missionComplete: true,
      withdrawnStatus: false,
    });
    expect(out.finalScore).toBe(83);
    expect(out.passed).toBe(true);
  });
});

describe("Excel export shows Asia/Riyadh wall time", () => {
  it("serial is UTC+3, not UTC", () => {
    // 2026-12-20T09:00:00Z is 12:00 in Riyadh.
    const xml = companySheetXml([[new Date("2026-12-20T09:00:00Z")]]);
    const serial = Number(/<v>([\d.]+)<\/v>/.exec(xml)?.[1]);
    const excelEpoch = Date.UTC(1899, 11, 30);
    const shown = new Date(excelEpoch + serial * 86_400_000);
    expect(shown.getUTCHours()).toBe(12);
    expect(shown.getUTCDate()).toBe(20);
  });
});

describe("Arabic-Indic digits normalize to the same identity", () => {
  it("normalizeDigits converts both Arabic digit blocks", () => {
    expect(normalizeDigits("١٠٩٨٧٦٥٤٣٢")).toBe("1098765432");
    expect(normalizeDigits("۱۰۹۸")).toBe("1098");
  });
  it("normalizeNationalId accepts Arabic-Indic input", () => {
    expect(normalizeNationalId("١٠٩٨٧٦٥٤٣٢")).toBe("1098765432");
  });
});

describe("course session default period by Riyadh time", () => {
  it("morning before 14:00 Riyadh, evening from 14:00", () => {
    expect(defaultSessionPeriod(new Date("2026-12-20T05:00:00Z"))).toBe("MORNING"); // 08:00 Riyadh
    expect(defaultSessionPeriod(new Date("2026-12-20T10:59:00Z"))).toBe("MORNING"); // 13:59
    expect(defaultSessionPeriod(new Date("2026-12-20T11:00:00Z"))).toBe("EVENING"); // 14:00
    expect(defaultSessionPeriod(new Date("2026-12-20T17:00:00Z"))).toBe("EVENING"); // 20:00
  });
});

describe("analytics counts reconcile (training separate)", () => {
  it("summary.attempts is graded only, training reported apart", () => {
    const base = {
      scenarioCode: "KITCHEN_OIL_FIRE",
      scenarioTitle: "Kitchen",
      scenarioTitleAr: "المطبخ",
      trainerId: null,
      trainerName: "Administration",
      withdrawn: false,
      answers: null,
    };
    const out = buildTrainerAnalytics([
      { ...base, scorePercent: 90, passed: true, grade: "A" },
      { ...base, scorePercent: 50, passed: false, grade: "FAIL" },
      { ...base, scorePercent: null, passed: false, grade: "TRAINING" },
    ]);
    expect(out.summary.attempts).toBe(2);
    expect(out.summary.gradedAttempts).toBe(2);
    expect(out.summary.trainingAttempts).toBe(1);
    expect(out.summary.passRate).toBe(50);
  });
});

describe("fire rubric consistency", () => {
  const fireRubrics = [
    SIM3D_RUBRIC, SIM3D_PANEL_RUBRIC, SIM3D_TRANSFORMER_RUBRIC,
    SIM3D_WAREHOUSE_RUBRIC, SIM3D_GAS_STATION_RUBRIC,
    SIM3D_INDUSTRIAL_RUBRIC, SIM3D_ARCHIVE_RUBRIC,
  ];
  it("no driving/late rows in any fire room", () => {
    for (const rubric of fireRubrics) {
      const codes = rubric.map((r) => r.code);
      expect(codes).not.toContain("DRIVING_DEDUCTION");
      expect(codes).not.toContain("LATE_SUBMISSION");
    }
  });
  it("every fire room lists the early-end deduction it can emit", () => {
    for (const rubric of fireRubrics) {
      expect(rubric.map((r) => r.code)).toContain("ENDED_EARLY");
    }
  });
});

describe("entry guide only lists actions the room actually has", () => {
  it("kitchen has no alarm step (no alarm button in the kitchen)", () => {
    const kitchen = SIM3D_ROOMS.find((r) => r.scenarioCode === "KITCHEN_OIL_FIRE");
    const text = kitchen!.entryGuide.procedures.map((s) => s.en).join(" ");
    expect(text).not.toMatch(/raise the alarm/i);
  });
  it("warehouse has no call-the-fire-team step (no call button)", () => {
    const warehouse = SIM3D_ROOMS.find((r) => r.scenarioCode === "WAREHOUSE_FIRE");
    const text = warehouse!.entryGuide.procedures.map((s) => s.en).join(" ");
    expect(text).not.toMatch(/call the fire/i);
    // Moving flammables before flames reach them is the scored action.
    expect(text).toMatch(/before flames reach/i);
  });
});

describe("fire HUD audit fixes are present", () => {
  it("spray button is pinned in a reserved zone beside the landscape dock", () => {
    // Dock reserves 128px at the right edge; spray is fixed in that zone
    // so it never overlaps the action button scrolling beneath it.
    expect(simulatorTsx).toContain("right-[128px] bottom-2 flex touch-pan-x");
    expect(simulatorTsx).toContain("fixed bottom-3 right-2 z-[16] h-[48px] w-[112px]");
    expect(simulatorTsx).not.toContain("[&>button:last-child]:sticky");
  });
  it("start message is not line-clamped and clears the mother callout in landscape", () => {
    expect(simulatorTsx).not.toContain("line-clamp-2");
    expect(simulatorTsx).not.toContain("line-clamp-3");
    expect(simulatorTsx).toContain("[@media_(max-height:500px)]:right-2 [@media_(max-height:500px)]:top-[52px] [@media_(max-height:500px)]:max-w-[34vw]");
  });
  it("archive/industrial status bar stays on one line in landscape", () => {
    expect(simulatorTsx).toContain("[@media_(max-height:500px)]:max-w-[62vw] [@media_(max-height:500px)]:whitespace-nowrap");
  });
  it("joystick hint portrait offset is not overridden by a min-height variant", () => {
    expect(simulatorTsx).not.toContain("[@media_(min-height:501px)]:bottom-[18px]");
  });
  it("portrait start yaw faces the fire in panel/warehouse/archive", () => {
    expect(simulatorTsx).toContain("PORTRAIT_START_YAW");
    expect(simulatorTsx).toContain("panel: -0.45");
    expect(simulatorTsx).toContain("warehouse: -0.3");
    expect(simulatorTsx).toContain("archive: -0.05");
  });
  it("extinguisher bar facing angle is tight", () => {
    expect(simulatorTsx).toContain("> 0.72");
  });
});

describe("driving: holding the correct steer never throws the car off road", () => {
  const match = /function steerLateral\([^)]*\)\{[\s\S]*?\n\}/.exec(drivingHtml);
  const steerLateral = new Function(
    `${match![0]}; return steerLateral;`,
  )() as (x: number, steer: number, speed: number, inTurn: boolean, steeringIn: boolean, turnDir: number) => number;

  function simulateTurn(speed: number, steerInput: number, turnDir: number) {
    // Turn window s in [turn-30, turn+40]; progress rate as in step().
    let x = 1.8;
    let progress = 0;
    let s = -30;
    const dt = 1 / 60;
    const steeringIn = steerInput === turnDir;
    for (let i = 0; i < 60 * 30 && s < 40; i += 1) {
      const lat = steerLateral(x, steerInput, speed, true, steeringIn, turnDir);
      x = Math.max(-6.3, Math.min(6.3, x + lat * dt));
      if (steeringIn && speed > 3) {
        progress = Math.min(1, progress + dt * 0.62 * Math.min(1, speed / 22));
      }
      const cap = progress < 1 ? 4 + progress * 30 : Infinity;
      s = Math.min(s + (speed / 3.6) * dt, cap);
      if (progress >= 1 && s >= 40) break;
    }
    return { x, progress };
  }

  for (const speed of [15, 25, 40, 60]) {
    it(`right turn at ${speed} km/h holding right steer stays on road`, () => {
      const { x, progress } = simulateTurn(speed, 1, 1);
      expect(progress).toBe(1);
      expect(Math.abs(x)).toBeLessThan(4.2); // off-road deducts above 4.7
    });
    it(`left turn at ${speed} km/h holding left steer stays on road`, () => {
      const { x, progress } = simulateTurn(speed, -1, -1);
      expect(progress).toBe(1);
      expect(Math.abs(x)).toBeLessThan(4.2);
    });
  }
  it("no steer still drifts to the shoulder (turn is not auto-driven)", () => {
    const { x, progress } = simulateTurn(40, 0, 1);
    expect(progress).toBe(0);
    expect(x).toBeLessThan(-2);
  });
});

describe("driving audit fixes are present", () => {
  it("no automatic creep before the move-off decision", () => {
    expect(drivingHtml).not.toContain("automatic creep");
  });
  it("arrival requires stopped inside the parking bay", () => {
    expect(drivingHtml).toContain("function inParkingBay()");
    // absolute speed: signed reverse speed must not count as stopped
    expect(drivingHtml).toContain("Math.abs(state.speed)>=0.5");
  });
  it("site language/weight/training params are read, no fixed 70/30", () => {
    expect(drivingHtml).toContain('SITE_PARAMS.get("lang")');
    expect(drivingHtml).toContain('SITE_PARAMS.get("weight")');
    expect(drivingHtml).toContain('SITE_PARAMS.get("training")');
    expect(drivingHtml).not.toContain("× 70%");
  });
  it("low-speed contact helper + roundabout/worker collisions exist", () => {
    expect(drivingHtml).toContain("function collisionOrBump(");
    expect(drivingHtml).toContain('"round"');
    expect(drivingHtml).toContain('"worker"+wi');
    expect(drivingHtml).toContain('"bus"');
  });
  it("pedals/steer capture their pointer", () => {
    expect(drivingHtml).toContain("el.setPointerCapture(e.pointerId)");
  });
  it("responsive HUD from the in-chat bundle is merged", () => {
    expect(drivingHtml).toContain("syncHudVars");
    expect(drivingHtml).toContain("--controls-h");
    expect(drivingHtml).toContain("briefBox");
    // Site bridge + three.js path restored after the merge.
    expect(drivingHtml).toContain("gcc-driving-finish");
    expect(drivingHtml).toContain("/driving/three.min.js");
  });
});
