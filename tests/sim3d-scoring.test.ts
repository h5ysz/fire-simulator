import { describe, expect, it } from "vitest";
import { scoreSim3dEvents, type Sim3dEvent } from "@/lib/simulations/sim3d-scoring";

const ev = (type: Sim3dEvent["type"], atSeconds: number, extra: Partial<Sim3dEvent> = {}): Sim3dEvent => ({
  type,
  atSeconds,
  ...extra,
});

const perfectRun: Sim3dEvent[] = [
  ev("extinguisher_lifted", 8),
  ev("pin_removed", 12),
  ev("hose_grabbed", 14, { pinRemoved: true }),
  ev("squeeze_attempt", 16, { pinRemoved: true, hoseGrabbed: true }),
  ev("fire_out", 42),
];

describe("scoreSim3dEvents", () => {
  it("awards 100 and passes a correct PASS sequence", () => {
    const result = scoreSim3dEvents(perfectRun);
    expect(result).toMatchObject({ score: 100, passed: true, fireOut: true, durationSeconds: 42 });
    expect(result.deductions).toEqual([]);
  });

  it("deducts 10 for grabbing the hose before removing the pin", () => {
    const result = scoreSim3dEvents([
      ev("extinguisher_lifted", 8),
      ev("hose_grabbed", 10, { pinRemoved: false }),
      ev("pin_removed", 12),
      ev("squeeze_attempt", 14, { pinRemoved: true, hoseGrabbed: true }),
      ev("fire_out", 40),
    ]);
    expect(result.score).toBe(90);
    expect(result.passed).toBe(true);
    expect(result.deductions).toMatchObject([{ code: "HOSE_BEFORE_PIN", points: -10 }]);
  });

  it("deducts 10 for squeezing before the pin and 10 before the hose", () => {
    const result = scoreSim3dEvents([
      ev("squeeze_attempt", 5, { pinRemoved: false, hoseGrabbed: false }),
      ev("pin_removed", 8),
      ev("squeeze_attempt", 10, { pinRemoved: true, hoseGrabbed: false }),
      ev("hose_grabbed", 12, { pinRemoved: true }),
      ev("fire_out", 40),
    ]);
    expect(result.score).toBe(80);
    expect(result.deductions.map((d) => d.code)).toEqual([
      "SQUEEZE_BEFORE_PIN",
      "SQUEEZE_BEFORE_HOSE",
    ]);
  });

  it("does not double-deduct repeated sequence errors", () => {
    const result = scoreSim3dEvents([
      ev("hose_grabbed", 5, { pinRemoved: false }),
      ev("hose_grabbed", 6, { pinRemoved: false }),
      ev("pin_removed", 8),
      ev("fire_out", 40),
    ]);
    expect(result.score).toBe(90);
    expect(result.deductions).toHaveLength(1);
  });

  it("caps aim-top at -15, too-close at -10 and waste at -10", () => {
    const events: Sim3dEvent[] = [ev("pin_removed", 1), ev("hose_grabbed", 2, { pinRemoved: true })];
    for (let i = 0; i < 6; i += 1) events.push(ev("aim_top", 10 + i));
    for (let i = 0; i < 5; i += 1) events.push(ev("too_close", 20 + i));
    for (let i = 0; i < 5; i += 1) events.push(ev("waste_agent", 30 + i));
    events.push(ev("no_sweep", 40), ev("no_sweep", 41), ev("fire_out", 50));
    const result = scoreSim3dEvents(events);
    // 100 -15 -10 -10 -5 = 60
    expect(result.score).toBe(60);
    expect(result.passed).toBe(false); // below the 70 pass mark despite fire out
    expect(result.deductions.filter((d) => d.code === "AIM_TOP")).toHaveLength(3);
    expect(result.deductions.filter((d) => d.code === "TOO_CLOSE")).toHaveLength(2);
    expect(result.deductions.filter((d) => d.code === "WASTE_AGENT")).toHaveLength(2);
    expect(result.deductions.filter((d) => d.code === "NO_SWEEP")).toHaveLength(1);
  });

  it("fails when the extinguisher empties before the fire is out, even at >=70", () => {
    const result = scoreSim3dEvents([
      ev("pin_removed", 5),
      ev("hose_grabbed", 7, { pinRemoved: true }),
      ev("extinguisher_empty", 60),
    ]);
    expect(result.score).toBe(85);
    expect(result.passed).toBe(true);
    expect(result.deductions).toMatchObject([{ code: "EXTINGUISHER_EMPTY", points: -15 }]);
  });

  it("fails on timeout and on a fire put out after the scenario time", () => {
    expect(scoreSim3dEvents([ev("timeout", 180)])).toMatchObject({
      score: 25,
      passed: false,
      timedOut: true,
      fireOut: false,
    });
    expect(scoreSim3dEvents([ev("fire_out", 181)])).toMatchObject({
      passed: false,
      timedOut: true,
      fireOut: false,
    });
  });

  it("fails immediately on a critical error regardless of score", () => {
    const result = scoreSim3dEvents([
      ...perfectRun.slice(0, 4),
      ev("critical_error", 20, { detail: "استخدام الماء على حريق الزيت" }),
      ev("fire_out", 30),
    ]);
    expect(result).toMatchObject({ score: 80, passed: true, criticalFail: true });
    expect(result.failReasonsAr).toContain("استخدام الماء على حريق الزيت");
  });

  it("fails if training ends with the fire still burning", () => {
    const result = scoreSim3dEvents([ev("pin_removed", 5), ev("ended_early", 30)]);
    expect(result.passed).toBe(false);
    expect(result.fireOut).toBe(false);
  });

  it("passes at exactly 70 with the fire out", () => {
    const result = scoreSim3dEvents([
      ev("hose_grabbed", 5, { pinRemoved: false }), // -10
      ev("pin_removed", 8),
      ev("aim_top", 12), // -5
      ev("aim_top", 16), // -5
      ev("too_close", 20), // -5
      ev("no_sweep", 24), // -5
      ev("fire_out", 45),
    ]);
    expect(result.score).toBe(70);
    expect(result.passed).toBe(true);
  });
});

describe("heat-source isolation (kitchen)", () => {
  it("deducts 5 when the fire is out but the heat source was never isolated", () => {
    const result = scoreSim3dEvents(perfectRun, { requiresHeatIsolation: true });
    expect(result.score).toBe(95);
    expect(result.deductions).toMatchObject([{ code: "HEAT_NOT_ISOLATED", points: -5 }]);
    expect(result.passed).toBe(true);
  });

  it("awards full marks when the heat source is isolated safely", () => {
    const result = scoreSim3dEvents(
      [ev("heat_isolated", 20), ...perfectRun],
      { requiresHeatIsolation: true },
    );
    expect(result.score).toBe(100);
    expect(result.deductions).toEqual([]);
  });

  it("does not apply the deduction to rooms without heat isolation", () => {
    expect(scoreSim3dEvents(perfectRun).score).toBe(100);
  });
});
