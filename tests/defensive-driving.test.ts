import { describe, expect, it } from "vitest";
import { scoreSim3dEvents, type Sim3dEvent } from "@/lib/simulations/sim3d-scoring";
import { validateSim3dSubmission } from "@/lib/simulations/sim3d-submit";
import { getSim3dQuestions } from "@/lib/simulations/sim3d-questions";

const deduct = (pts: number, ar: string, en: string, atSeconds: number): Sim3dEvent => ({
  type: "driving_deduction",
  atSeconds,
  detail: `${pts}|${ar}|${en}`,
});

const journeyEvidence = (atSeconds: number): Sim3dEvent[] => [
  { type: "driving_checkpoint", atSeconds, detail: "moved_off" },
  { type: "driving_checkpoint", atSeconds, detail: "distance:3520" },
  { type: "driving_checkpoint", atSeconds, detail: "parked_secure" },
];

describe("defensive driving scoring (SAF18 journey)", () => {
  it("clean arrival scores 100 and completes the mission", () => {
    const outcome = scoreSim3dEvents(
      [...journeyEvidence(300), { type: "mission_complete", atSeconds: 300 }],
      { scenarioCode: "DEFENSIVE_DRIVING", scenarioSeconds: 420 },
    );
    expect(outcome.score).toBe(100);
    expect(outcome.missionComplete).toBe(true);
    expect(outcome.withdrawnStatus).toBe(false);
  });

  it("bare crafted arrival without journey evidence cannot score 100", () => {
    const outcome = scoreSim3dEvents(
      [{ type: "mission_complete", atSeconds: 300 }],
      { scenarioCode: "DEFENSIVE_DRIVING", scenarioSeconds: 420 },
    );
    expect(outcome.missionComplete).toBe(false);
    expect(outcome.score).toBeLessThanOrEqual(50);
  });

  it("deductions subtract with bilingual reasons (no seatbelt -20)", () => {
    const outcome = scoreSim3dEvents(
      [
        deduct(20, "تحركت دون حزام الأمان", "Moved off without the seatbelt", 30),
        ...journeyEvidence(320),
        { type: "mission_complete", atSeconds: 320 },
      ],
      { scenarioCode: "DEFENSIVE_DRIVING", scenarioSeconds: 420 },
    );
    expect(outcome.score).toBe(80);
    expect(outcome.deductions[0].reasonAr).toContain("حزام");
    expect(outcome.deductions[0].reasonEn).toContain("seatbelt");
  });

  it("idle / withdrawn can never pass: mission-not-completed floor applies", () => {
    const idle = scoreSim3dEvents(
      [{ type: "timeout", atSeconds: 420 }],
      { scenarioCode: "DEFENSIVE_DRIVING", scenarioSeconds: 420 },
    );
    expect(idle.score).toBeLessThanOrEqual(50);
    expect(idle.missionComplete).toBe(false);

    const withdrawn = scoreSim3dEvents(
      [deduct(50, "انسحبت قبل إكمال الرحلة", "Withdrew before completing", 60),
       { type: "withdrawn", atSeconds: 60 }],
      { scenarioCode: "DEFENSIVE_DRIVING", scenarioSeconds: 420 },
    );
    expect(withdrawn.withdrawnStatus).toBe(true);
    expect(withdrawn.score).toBeLessThanOrEqual(50);
  });

  it("accident ends the mission below pass", () => {
    const outcome = scoreSim3dEvents(
      [
        deduct(20, "صدمت مشاة", "Hit a pedestrian", 120),
        deduct(50, "انتهت المهمة بالحادث", "Mission ended in the accident", 120),
        { type: "critical", atSeconds: 120 },
      ],
      { scenarioCode: "DEFENSIVE_DRIVING", scenarioSeconds: 420 },
    );
    expect(outcome.criticalFail).toBe(true);
    expect(outcome.score).toBe(30);
  });

  it("submission validation accepts the driving log and rejects spoofed points", () => {
    const ok = validateSim3dSubmission(
      {
        endedBy: "mission_complete",
        events: [
          { type: "driving_deduction", atSeconds: 10, detail: "5|إشارة|Indicator" },
          ...journeyEvidence(300),
          { type: "mission_complete", atSeconds: 300 },
        ],
      },
      { scenarioSeconds: 420 },
    );
    expect(ok.endedBy).toBe("mission_complete");
    const capped = scoreSim3dEvents(
      [deduct(999, "خصم", "Deduction", 10), ...journeyEvidence(300), { type: "mission_complete", atSeconds: 300 }],
      { scenarioCode: "DEFENSIVE_DRIVING", scenarioSeconds: 420 },
    );
    expect(capped.score).toBe(40); // per-deduction cap 60
  });

  it("SAF18 question bank is bilingual with valid answers", () => {
    const bank = getSim3dQuestions("DEFENSIVE_DRIVING");
    expect(bank.length).toBe(50);
    for (const q of bank) {
      expect(q.textAr.length).toBeGreaterThan(5);
      expect(q.textEn.length).toBeGreaterThan(5);
      expect(q.options.some((o) => o.id === q.correctId)).toBe(true);
      for (const o of q.options) {
        expect(o.ar.length).toBeGreaterThan(0);
        expect(o.en.length).toBeGreaterThan(0);
      }
    }
    expect(bank.some((q) => q.id === "driving-mspsl")).toBe(true);
    expect(bank.some((q) => q.id === "driving-accident")).toBe(true);
  });
});
