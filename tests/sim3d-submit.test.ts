import { describe, expect, it } from "vitest";
import {
  buildSim3dResult,
  readSim3dBody,
  validateSim3dSubmission,
  Sim3dValidationError,
} from "@/lib/simulations/sim3d-submit";
import type { Sim3dEvent } from "@/lib/simulations/sim3d-scoring";

const ev = (type: Sim3dEvent["type"], atSeconds: number, extra: Partial<Sim3dEvent> = {}) => ({
  type,
  atSeconds,
  ...extra,
});

const perfectLog = [
  ev("extinguisher_lifted", 8),
  ev("pin_removed", 12),
  ev("hose_grabbed", 14, { pinRemoved: true }),
  ev("heat_isolated", 15),
  ev("squeeze_attempt", 16, { pinRemoved: true, hoseGrabbed: true }),
  ev("fire_out", 42),
];

const validate = (body: unknown) => validateSim3dSubmission(body, { scenarioSeconds: 180 });

describe("validateSim3dSubmission", () => {
  it("accepts a well-formed log and strips unknown fields (no client score)", () => {
    const submission = validate({
      endedBy: "fire_out",
      score: 100,
      passed: true,
      events: perfectLog.map((event) => ({ ...event, score: 999 })),
    });
    expect(submission.endedBy).toBe("fire_out");
    expect(submission.events).toHaveLength(perfectLog.length);
    expect(submission.events[0]).toEqual({ type: "extinguisher_lifted", atSeconds: 8 });
  });

  it("rejects unknown event types", () => {
    expect(() =>
      validate({ endedBy: "fire_out", events: [ev("teleported" as never, 1), ev("fire_out", 2)] }),
    ).toThrow(Sim3dValidationError);
  });

  it("rejects non-monotonic and out-of-window timestamps", () => {
    expect(() =>
      validate({ endedBy: "fire_out", events: [ev("pin_removed", 10), ev("fire_out", 9)] }),
    ).toThrow(/monotonic/);
    expect(() =>
      validate({ endedBy: "fire_out", events: [ev("pin_removed", 10), ev("fire_out", 999)] }),
    ).toThrow(/scenario window/);
    expect(() =>
      validate({ endedBy: "fire_out", events: [ev("pin_removed", -1), ev("fire_out", 9)] }),
    ).toThrow(/scenario window/);
  });

  it("requires exactly one terminal event, last, matching endedBy", () => {
    expect(() => validate({ endedBy: "fire_out", events: [ev("pin_removed", 10)] })).toThrow(
      /terminal/,
    );
    expect(() =>
      validate({ endedBy: "timeout", events: [ev("pin_removed", 10), ev("fire_out", 40)] }),
    ).toThrow(/terminal/);
    expect(() =>
      validate({
        endedBy: "fire_out",
        events: [ev("fire_out", 40), ev("pin_removed", 41)],
      }),
    ).toThrow(/terminal/);
    expect(() => validate({ endedBy: "gave_up", events: perfectLog })).toThrow(/endedBy/);
  });

  it("rejects empty and oversized logs", () => {
    expect(() => validate({ endedBy: "ended_early", events: [] })).toThrow(/empty/);
    const huge = Array.from({ length: 501 }, (_, i) => ev("aim_top", i * 0.1));
    expect(() => validate({ endedBy: "ended_early", events: huge })).toThrow(/exceeds/);
  });

  it("rejects malformed event fields", () => {
    expect(() =>
      validate({
        endedBy: "fire_out",
        events: [ev("hose_grabbed", 10, { pinRemoved: "yes" as never }), ev("fire_out", 40)],
      }),
    ).toThrow(/boolean/);
  });
});

describe("readSim3dBody", () => {
  it("parses JSON and bounds payload size", async () => {
    const ok = new Request("http://localhost/submit", {
      method: "POST",
      body: JSON.stringify({ endedBy: "fire_out", events: perfectLog }),
    });
    await expect(readSim3dBody(ok)).resolves.toMatchObject({ endedBy: "fire_out" });

    const huge = new Request("http://localhost/submit", {
      method: "POST",
      body: "x".repeat(70 * 1024),
    });
    await expect(readSim3dBody(huge)).rejects.toMatchObject({ status: 413 });

    const broken = new Request("http://localhost/submit", { method: "POST", body: "{" });
    await expect(readSim3dBody(broken)).rejects.toMatchObject({ code: "INVALID_JSON" });
  });
});

describe("buildSim3dResult", () => {
  const build = (events: ReturnType<typeof ev>[], endedBy: string, extra = {}) =>
    buildSim3dResult(validate({ events, endedBy }), {
      scenarioCode: "KITCHEN_OIL_FIRE",
      scenarioSeconds: 180,
      requiresHeatIsolation: true,
      ...extra,
    });

  it("maps a perfect run onto attempt/result fields", () => {
    const mapping = build(perfectLog, "fire_out");
    expect(mapping.attempt).toMatchObject({
      score: 100,
      maxScore: 100,
      scorePercent: 100,
      passed: true,
      criticalFail: false,
      timedOut: false,
      durationSec: 42,
    });
    expect(mapping.result).toMatchObject({ scorePercent: 100, passed: true, grade: "EXCELLENT" });
    expect(JSON.parse(mapping.result.weaknesses)).toEqual([]);
    const answers = JSON.parse(mapping.attempt.answers);
    expect(answers.sim3d.events).toHaveLength(perfectLog.length);
    expect(answers.sim3d.endedBy).toBe("fire_out");
  });

  it("maps deductions to bilingual weaknesses and competencies", () => {
    const mapping = build(
      [
        ev("hose_grabbed", 10, { pinRemoved: false }),
        ev("pin_removed", 12),
        ev("squeeze_attempt", 14, { pinRemoved: true, hoseGrabbed: true }),
        ev("aim_top", 20),
        ev("fire_out", 50),
      ],
      "fire_out",
    );
    // -10 hose before pin, -5 aim top, -5 heat not isolated = 80, pass.
    expect(mapping.attempt.score).toBe(80);
    expect(mapping.attempt.passed).toBe(true);
    const weaknesses = JSON.parse(mapping.result.weaknesses) as Array<{ en: string; ar: string }>;
    expect(weaknesses).toHaveLength(3);
    expect(weaknesses[0].en).toContain("(-10)");
    expect(weaknesses[0].ar).toContain("مسمار");
    const competencies = JSON.parse(mapping.result.competencies) as Array<{
      type: string;
      correct: number;
    }>;
    expect(competencies.find((c) => c.type === "SEQUENCE")?.correct).toBe(0);
    expect(competencies.find((c) => c.type === "SAFE_DISTANCE")?.correct).toBe(1);
  });

  it("fails an ended-early run and records the weakness", () => {
    const mapping = build([ev("extinguisher_lifted", 8), ev("ended_early", 30)], "ended_early");
    expect(mapping.attempt.passed).toBe(false);
    expect(mapping.result.grade).toBe("FAIL");
    const weaknesses = JSON.parse(mapping.result.weaknesses) as Array<{ en: string }>;
    expect(weaknesses.some((w) => w.en.includes("not extinguished"))).toBe(true);
  });

  it("records critical errors in the existing string-array format", () => {
    const mapping = build(
      [
        ev("critical_error", 20, { detail: "WATER_ON_OIL" }),
        ev("ended_early", 21),
      ],
      "ended_early",
    );
    expect(mapping.attempt.criticalFail).toBe(true);
    expect(mapping.attempt.passed).toBe(false);
    expect(JSON.parse(mapping.result.criticalErrors)).toEqual(["WATER_ON_OIL"]);
  });

  it("forceTimedOut late submission is recorded and cannot pass", () => {
    const mapping = build(perfectLog, "fire_out", { forceTimedOut: true });
    expect(mapping.attempt.passed).toBe(false);
    expect(mapping.outcome.score).toBeLessThanOrEqual(50);
    expect(mapping.attempt.timedOut).toBe(true);
    expect(mapping.result.grade).not.toBe("EXCELLENT");
  });
});
