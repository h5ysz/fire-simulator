import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildSim3dResult,
  buildSim3dStartMarker,
  decideSim3dStartClaim,
  finishedAttemptsBlockNewAttempt,
  validateSim3dSubmission,
} from "@/lib/simulations/sim3d-submit";
import { scoreSim3dEvents, type Sim3dEvent } from "@/lib/simulations/sim3d-scoring";
import { resolveSim3dFinalOutcome } from "@/lib/simulations/sim3d-questions";
import { GET as welcomeAudioGET } from "@/app/api/welcome-audio/[name]/route";

const ev = (
  type: Sim3dEvent["type"],
  atSeconds: number,
  extra: Partial<Sim3dEvent> = {},
): Sim3dEvent => ({ type, atSeconds, ...extra });

describe("item 1 — claim on Start, entry free", () => {
  const NOW = new Date("2026-12-29T00:00:00.000Z");
  const decide = (overrides: Partial<Parameters<typeof decideSim3dStartClaim>[0]> = {}) =>
    decideSim3dStartClaim({
      status: "IN_PROGRESS",
      isPreview: false,
      answers: null,
      implemented: true,
      deadline: new Date(NOW.getTime() - 3_600_000),
      now: NOW,
      ...overrides,
    });

  it("unclaimed attempt is claimable however long the entry card was open", () => {
    expect(decide()).toEqual({ action: "claim" });
    expect(decide({ deadline: null })).toEqual({ action: "claim" });
  });

  it("once Start claimed, refresh/reopen gets no fresh scene", () => {
    const marker = buildSim3dStartMarker("KITCHEN_OIL_FIRE", NOW);
    expect(decide({ answers: marker })).toEqual({ action: "already_started" });
  });

  it("runner peeks on mount and claims only from the Start press", () => {
    const runner = readFileSync("src/components/sim3d/sim3d-runner.tsx", "utf8");
    expect(runner).toContain("{ peek: true }");
    expect(runner).toContain("onBeforeStart={preview ? undefined : claim}");
    expect(runner).toContain("gcc-driving-start-request");
    const fire = readFileSync("src/components/sim3d/simulator-3d.tsx", "utf8");
    expect(fire).toContain("await onBeforeStart()");
    const driving = readFileSync("public/driving-simulator.html", "utf8");
    expect(driving).toContain("gcc-driving-start-granted");
    expect(driving).toContain("gcc-driving-start-denied");
  });
});

describe("item 2 — one attempt across token and barcode channels", () => {
  const finishedToken = { status: "GRADED", publicSessionId: null, result: { grade: "PASS" } };
  const finishedBarcode = { status: "GRADED", publicSessionId: "sess-1", result: { grade: "FAIL" } };
  const finishedTraining = { status: "GRADED", publicSessionId: null, result: { grade: "TRAINING" } };

  it("finished token attempt blocks a barcode attempt (same room+identity rows)", () => {
    expect(finishedAttemptsBlockNewAttempt([finishedToken], { training: false })).toBe(true);
  });

  it("finished barcode attempt blocks a token attempt", () => {
    expect(finishedAttemptsBlockNewAttempt([finishedBarcode], { training: false })).toBe(true);
  });

  it("training runs never block, and training mode retries stay open", () => {
    expect(finishedAttemptsBlockNewAttempt([finishedTraining], { training: false })).toBe(false);
    expect(finishedAttemptsBlockNewAttempt([finishedToken], { training: true })).toBe(false);
    expect(finishedAttemptsBlockNewAttempt([], { training: false })).toBe(false);
  });

  it("service queries no longer exclude token attempts from the barcode check", () => {
    const service = readFileSync("src/lib/simulations/service.ts", "utf8");
    expect(service).not.toContain("publicSessionId: { not: null }");
    expect(service).toContain("finishedAttemptsBlockNewAttempt(finishedElsewhere");
    expect(service).toContain("finishedAttemptsBlockNewAttempt(previous");
  });
});

describe("item 3 — late submission cannot pass at low simulator weight", () => {
  const perfectLog = [
    ev("extinguisher_lifted", 8),
    ev("pin_removed", 12),
    ev("hose_grabbed", 14, { pinRemoved: true }),
    ev("heat_isolated", 15),
    ev("squeeze_attempt", 16, { pinRemoved: true, hoseGrabbed: true }),
    ev("fire_out", 42),
  ];

  it("forceTimedOut marks the mission incomplete", () => {
    const submission = validateSim3dSubmission(
      { events: perfectLog, endedBy: "fire_out" },
      { scenarioSeconds: 180 },
    );
    const mapping = buildSim3dResult(submission, {
      scenarioCode: "KITCHEN_OIL_FIRE",
      scenarioSeconds: 180,
      requiresHeatIsolation: true,
      forceTimedOut: true,
    });
    expect(mapping.outcome.missionComplete).toBe(false);
    expect(mapping.outcome.timedOut).toBe(true);
    expect(mapping.outcome.score).toBeLessThanOrEqual(50);
    expect(mapping.attempt.passed).toBe(false);
  });

  it("10% simulator + perfect questions still caps at 69, not passed", () => {
    const final = resolveSim3dFinalOutcome({
      gradingMode: "graded",
      simulatorWeightPercent: 10,
      simulatorScore: 50,
      simulatorPassed: false,
      questionsScorePercent: 100,
      fireOut: true,
      criticalFail: false,
      missionComplete: false,
    });
    expect(final.finalScore).toBe(69);
    expect(final.passed).toBe(false);
  });
});

describe("item 5 — people rooms need the people objective", () => {
  const fightOnly = (agent: string): Sim3dEvent[] => [
    ev("extinguisher_chosen", 10, { detail: agent }),
    ev("extinguisher_lifted", 10, { detail: agent }),
    ev("pin_removed", 16),
    ev("hose_grabbed", 19, { pinRemoved: true }),
    ev("squeeze_attempt", 22, { pinRemoved: true, hoseGrabbed: true }),
    ev("agent_on_fire", 23, { detail: agent }),
    ev("fire_out", 60),
  ];

  it("archive: fire-out alone is not mission complete", () => {
    const out = scoreSim3dEvents(fightOnly("WATER"), {
      scenarioCode: "WOODEN_ROOM_FIRE",
      scenarioSeconds: 300,
    });
    expect(out.fireOut).toBe(true);
    expect(out.missionComplete).toBe(false);
  });

  it("archive: people out + alarm + door contained + reported completes without extinguishing", () => {
    const out = scoreSim3dEvents(
      [
        ev("alarm_raised", 6),
        ev("people_directed", 9, { detail: "SHOUT" }),
        ev("wheelchair_assisted", 40),
        ev("child_reunited", 55),
        ev("rooms_swept", 70),
        ev("people_evacuated", 85, { detail: "ALL_OUT" }),
        ev("door_contained", 95),
        ev("fire_service_called", 105),
        ev("withdrawn", 110),
      ],
      { scenarioCode: "WOODEN_ROOM_FIRE", scenarioSeconds: 300 },
    );
    expect(out.fireOut).toBe(false);
    expect(out.missionComplete).toBe(true);
  });

  it("industrial: fire-out alone is not mission complete", () => {
    const out = scoreSim3dEvents(fightOnly("DRY_POWDER_ABC"), {
      scenarioCode: "INDUSTRIAL_EQUIPMENT_FIRE",
      scenarioSeconds: 300,
    });
    expect(out.fireOut).toBe(true);
    expect(out.missionComplete).toBe(false);
  });

  it("industrial: full people objective completes the mission", () => {
    const out = scoreSim3dEvents(
      [
        ev("estop_pressed", 6, { detail: "LINE_3" }),
        ev("workers_directed", 9, { detail: "SHOUT" }),
        ev("alarm_raised", 15),
        ev("exit_confirmed", 24, { detail: "WORKERS_AT_MUSTER" }),
        ev("power_isolated", 32, { detail: "ENERGY_ISOLATOR" }),
        ev("fire_service_called", 40),
        ev("headcount_done", 48, { detail: "5_OF_6" }),
        ev("missing_reported", 56, { detail: "WORKER_D_LAST_SEEN_HYDRAULIC_UNIT" }),
        ev("withdrawn", 70),
      ],
      { scenarioCode: "INDUSTRIAL_EQUIPMENT_FIRE", scenarioSeconds: 300 },
    );
    expect(out.missionComplete).toBe(true);
  });
});

describe("welcome audio Range support (item 12)", () => {
  it("serves a byte range with 206 and Content-Range", async () => {
    const res = await welcomeAudioGET(
      new Request("http://localhost/api/welcome-audio/welcome-fire-ar", {
        headers: { range: "bytes=0-99" },
      }),
      { params: Promise.resolve({ name: "welcome-fire-ar" }) },
    );
    expect(res.status).toBe(206);
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(res.headers.get("content-range")).toMatch(/^bytes 0-99\/\d+$/);
    expect((await res.arrayBuffer()).byteLength).toBe(100);
  });

  it("full request carries Content-Length; bad range is 416", async () => {
    const full = await welcomeAudioGET(
      new Request("http://localhost/api/welcome-audio/welcome-fire-en"),
      { params: Promise.resolve({ name: "welcome-fire-en" }) },
    );
    expect(full.status).toBe(200);
    expect(Number(full.headers.get("content-length"))).toBeGreaterThan(1000);
    const bad = await welcomeAudioGET(
      new Request("http://localhost/api/welcome-audio/welcome-fire-en", {
        headers: { range: "bytes=999999999-" },
      }),
      { params: Promise.resolve({ name: "welcome-fire-en" }) },
    );
    expect(bad.status).toBe(416);
  });
});

describe("driving items 15/16/17 (executed from the shipped HTML)", () => {
  const html = readFileSync("public/driving-simulator.html", "utf8");

  it("15: pedals are left of steering in DOM and landscape grid", () => {
    const driveRow = html.slice(html.indexOf('id="driveRow"'), html.indexOf('id="entryOverlay"'));
    expect(driveRow.indexOf('id="gasBtn"')).toBeLessThan(driveRow.indexOf('id="leftBtn"'));
    expect(driveRow.indexOf('id="pedalCluster"')).toBeLessThan(driveRow.indexOf('id="steerCluster"'));
    expect(html).toContain("#pedalCluster{grid-column:1;grid-row:1}");
    expect(html).toContain("#steerCluster{grid-column:3;grid-row:1}");
    // RTL columns run right-to-left, so Arabic swaps to stay physical.
    expect(html).toContain('html[dir="rtl"] #pedalCluster{grid-column:3}');
    expect(html).toContain('html[dir="rtl"] #steerCluster{grid-column:1}');
  });

  it("16: arrival handbrake immobilises — canDrive false and speed forced to 0", () => {
    const canDriveLine = html.match(/var canDrive=[^;]+;/)?.[0];
    expect(canDriveLine).toBeTruthy();
    const canDrive = new Function(
      "state",
      `${canDriveLine} return canDrive;`,
    ) as (state: unknown) => boolean;
    const base = { prep: { engine: true, handbrake: true }, parkedSecure: false };
    expect(canDrive(base)).toBe(true);
    expect(canDrive({ ...base, parkedSecure: true })).toBe(false);
    const zeroLine = html.match(/if\(state\.parkedSecure\)\{state\.speed=0;state\.accel=0;[^}]*\}/)?.[0];
    expect(zeroLine).toBeTruthy();
    const state = { parkedSecure: true, speed: 42, accel: 5, cruise: { on: true } };
    new Function("state", zeroLine!)(state);
    expect(state.speed).toBe(0);
    expect(state.accel).toBe(0);
    expect(state.cruise.on).toBe(false);
    // Release path resets the sequence.
    expect(html).toContain("state.parkedSecure=false;sndClick();");
  });

  it("17: drawn bay lines match the arrivalBay scoring range exactly", () => {
    const fn = html.match(/function arrivalBay\(s,x\)\{[^}]+\}/)?.[0];
    expect(fn).toBeTruthy();
    const arrivalBay = new Function(`${fn} return arrivalBay;`)() as (
      s: number,
      x: number,
    ) => boolean;
    expect(arrivalBay(3405, 1.75)).toBe(true);
    expect(arrivalBay(3455, 3.65)).toBe(true);
    expect(arrivalBay(3404.9, 2.7)).toBe(false);
    expect(arrivalBay(3455.1, 2.7)).toBe(false);
    expect(arrivalBay(3430, 1.74)).toBe(false);
    expect(arrivalBay(3430, 3.66)).toBe(false);
    // Drawn geometry uses the same numbers.
    expect(html).toContain("[1.75,3.65].forEach");
    expect(html).toContain("[3405,3455].forEach");
    expect(html).toContain("[[3405,1.75],[3405,3.65],[3455,1.75],[3455,3.65]]");
    expect(html).toContain("PlaneGeometry(1.9,50)");
  });
});
