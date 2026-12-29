import { describe, expect, it } from "vitest";
import {
  buildSim3dResult,
  buildSim3dStartMarker,
  decideSim3dStartClaim,
  readSim3dStartClaim,
  validateSim3dSubmission,
} from "@/lib/simulations/sim3d-submit";

const NOW = new Date("2026-12-18T00:00:00.000Z");
const FUTURE = new Date(NOW.getTime() + 300_000);
const PAST = new Date(NOW.getTime() - 1_000);

const decide = (overrides: Partial<Parameters<typeof decideSim3dStartClaim>[0]> = {}) =>
  decideSim3dStartClaim({
    status: "IN_PROGRESS",
    isPreview: false,
    answers: null,
    implemented: true,
    deadline: FUTURE,
    now: NOW,
    ...overrides,
  });

describe("decideSim3dStartClaim", () => {
  it("claims the first mount of a fresh assessment attempt", () => {
    expect(decide()).toEqual({ action: "claim" });
    expect(decide({ answers: "" })).toEqual({ action: "claim" });
    expect(decide({ answers: "[]" })).toEqual({ action: "claim" });
    expect(decide({ deadline: null })).toEqual({ action: "claim" });
  });

  it("refuses a fresh scene after the start was claimed (refresh/reopen/second tab)", () => {
    const marker = buildSim3dStartMarker("KITCHEN_OIL_FIRE", NOW);
    expect(decide({ answers: marker })).toEqual({ action: "already_started" });
  });

  it("treats any recorded answers as already started", () => {
    expect(decide({ answers: JSON.stringify([{ stageKey: "s1" }]) })).toEqual({
      action: "already_started",
    });
    expect(decide({ answers: "not json" })).toEqual({ action: "already_started" });
  });

  it("reports finished attempts instead of claiming", () => {
    expect(decide({ status: "SUBMITTED" })).toEqual({ action: "already_finished" });
    expect(decide({ status: "GRADED" })).toEqual({ action: "already_finished" });
  });

  it("never claims preview attempts (restart allowed, nothing recorded)", () => {
    expect(decide({ isPreview: true })).toEqual({ action: "preview" });
    const marker = buildSim3dStartMarker("KITCHEN_OIL_FIRE", NOW);
    expect(decide({ isPreview: true, answers: marker })).toEqual({ action: "preview" });
  });

  it("entry is free: an unstarted attempt never expires before Start", () => {
    // The attempt row + provisional deadline exist before the entry
    // card; reading the guide / welcome voice must not burn it. The
    // real mission deadline is set at the Start claim.
    expect(decide({ deadline: PAST })).toEqual({ action: "claim" });
    expect(decide({ deadline: new Date(NOW.getTime() - 86_400_000) })).toEqual({
      action: "claim",
    });
  });

  it("rejects non-3D scenarios and inactive attempts", () => {
    expect(decide({ implemented: false })).toMatchObject({
      action: "reject",
      code: "SIM3D_NOT_IMPLEMENTED",
    });
    expect(decide({ status: "ASSIGNED" })).toMatchObject({
      action: "reject",
      code: "NOT_ACTIVE",
    });
    expect(decide({ status: "ABANDONED" })).toMatchObject({ action: "reject" });
  });
});

describe("concurrent distinct trainees", () => {
  it("two different fresh attempts both claim — no cross-contamination", () => {
    // The decision is a pure function of the attempt's own row; the
    // service scopes the atomic update by attempt id, so trainee A's
    // marker can never block or consume trainee B's start.
    const attemptA = { answers: null as string | null };
    const attemptB = { answers: null as string | null };
    expect(decide({ answers: attemptA.answers })).toEqual({ action: "claim" });
    expect(decide({ answers: attemptB.answers })).toEqual({ action: "claim" });

    attemptA.answers = buildSim3dStartMarker("KITCHEN_OIL_FIRE", NOW);
    expect(decide({ answers: attemptA.answers })).toEqual({ action: "already_started" });
    expect(decide({ answers: attemptB.answers })).toEqual({ action: "claim" });

    attemptB.answers = buildSim3dStartMarker("KITCHEN_OIL_FIRE", NOW);
    expect(decide({ answers: attemptB.answers })).toEqual({ action: "already_started" });
  });
});

describe("start-claim marker", () => {
  it("round-trips through the answers JSON", () => {
    const marker = buildSim3dStartMarker("KITCHEN_OIL_FIRE", NOW);
    expect(readSim3dStartClaim(marker)).toEqual({
      scenarioCode: "KITCHEN_OIL_FIRE",
      claimedAt: NOW.toISOString(),
    });
  });

  it("reads legacy/empty answers as no claim", () => {
    expect(readSim3dStartClaim(null)).toBeNull();
    expect(readSim3dStartClaim("[]")).toBeNull();
    expect(readSim3dStartClaim(JSON.stringify([{ stageKey: "s1" }]))).toBeNull();
    expect(readSim3dStartClaim("garbage")).toBeNull();
  });
});

describe("already-started close-out submission", () => {
  it("the minimal ended_early log validates and fails (fire not out)", () => {
    const submission = validateSim3dSubmission(
      { events: [{ type: "ended_early", atSeconds: 0 }], endedBy: "ended_early" },
      { scenarioSeconds: 180 },
    );
    const mapping = buildSim3dResult(submission, {
      scenarioCode: "KITCHEN_OIL_FIRE",
      scenarioSeconds: 180,
      requiresHeatIsolation: true,
      startClaimedAt: NOW.toISOString(),
    });
    expect(mapping.attempt.passed).toBe(false);
    expect(mapping.result.passed).toBe(false);
    expect(mapping.result.grade).toBe("FAIL");
    const stored = JSON.parse(mapping.attempt.answers) as {
      sim3d: { startClaimedAt: string; endedBy: string };
    };
    expect(stored.sim3d.startClaimedAt).toBe(NOW.toISOString());
    expect(stored.sim3d.endedBy).toBe("ended_early");
  });
});
