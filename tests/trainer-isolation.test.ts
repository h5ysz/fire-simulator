import { describe, expect, it } from "vitest";
import {
  assignmentOwnerWhere,
  ownsAttempt,
  ownsTestLink,
  testLinkOwnerWhere,
} from "@/lib/simulations/ownership";
import { serializeScenarioForTrainee } from "@/lib/simulations/scenario";
import { publicSim3dQuestions } from "@/lib/simulations/sim3d-questions";

// Two trainers A/B and the admin (Yaser). Admin sees everyone; each trainer
// only their own trainees — however the attempt was created.
const admin = { id: "admin-yaser", role: "ADMIN" };
const trainerA = { id: "trainer-a", role: "TRAINER" };
const trainerB = { id: "trainer-b", role: "TRAINER" };
const reviewer = { id: "reviewer-1", role: "REVIEWER" };

const attemptByLinkB = { createdBy: "trainer-b", testLinkCreatedBy: "trainer-b", assignmentAssignedBy: null };
const attemptByAssignmentB = { createdBy: null, testLinkCreatedBy: null, assignmentAssignedBy: "trainer-b" };
const attemptPublicPool = { createdBy: null, testLinkCreatedBy: null, assignmentAssignedBy: null };
const attemptIntegration = { createdBy: "integration", testLinkCreatedBy: "integration", assignmentAssignedBy: null };

describe("multi-trainer isolation", () => {
  it("trainer A cannot open trainer B's trainee report, however created", () => {
    expect(ownsAttempt(attemptByLinkB, trainerA)).toBe(false);
    expect(ownsAttempt(attemptByAssignmentB, trainerA)).toBe(false);
  });

  it("trainer B sees their own, admin sees everyone", () => {
    expect(ownsAttempt(attemptByLinkB, trainerB)).toBe(true);
    expect(ownsAttempt(attemptByAssignmentB, trainerB)).toBe(true);
    for (const attempt of [attemptByLinkB, attemptByAssignmentB, attemptPublicPool, attemptIntegration]) {
      expect(ownsAttempt(attempt, admin)).toBe(true);
    }
  });

  it("unowned and integration rows stay in the admin pool, hidden from trainers", () => {
    expect(ownsAttempt(attemptPublicPool, trainerA)).toBe(false);
    expect(ownsAttempt(attemptIntegration, trainerB)).toBe(false);
  });

  it("reviewer is isolated from trainee data by default", () => {
    expect(ownsAttempt(attemptByLinkB, reviewer)).toBe(false);
  });

  it("list scopes filter by owner for trainers, unfiltered for admin", () => {
    expect(assignmentOwnerWhere(trainerA)).toEqual({ assignedBy: "trainer-a" });
    expect(assignmentOwnerWhere(admin)).toEqual({});
    expect(testLinkOwnerWhere(trainerB)).toEqual({ createdBy: "trainer-b" });
    expect(testLinkOwnerWhere(admin)).toEqual({});
  });

  it("trainer creates own link; only owner and admin can cancel it", () => {
    const linkOfA = { createdBy: "trainer-a" };
    expect(ownsTestLink(linkOfA, trainerA)).toBe(true);
    expect(ownsTestLink(linkOfA, trainerB)).toBe(false);
    expect(ownsTestLink(linkOfA, admin)).toBe(true);
    expect(ownsTestLink({ createdBy: "integration" }, trainerA)).toBe(false);
  });

  it("trainee scenario payload leaks no correct answers", () => {
    const payload = serializeScenarioForTrainee({
      id: "s1",
      stages: [
        {
          id: "st1", key: "D1", order: 1, title: "Decide", titleAr: "قرر",
          narrative: "n", narrativeAr: "ن", mediaId: null, isDecision: true,
          timeLimitSec: null, atmosphere: null, nextStageKey: null,
          questions: [
            {
              id: "q1", type: "SINGLE_CHOICE", text: "?", textAr: "؟", points: 10,
              order: 1, explanation: "because", explanationAr: "لأن", isActive: true,
              answers: [
                { id: "a1", text: "Evacuate", textAr: "أخلِ", order: 1, isCorrect: true, scoreDelta: 10, isCritical: false, nextStageKey: null, consequence: null, consequenceAr: null, isUnsafe: false },
                { id: "a2", text: "Stay", textAr: "ابق", order: 2, isCorrect: false, scoreDelta: -10, isCritical: true, nextStageKey: null, consequence: null, consequenceAr: null, isUnsafe: true },
              ],
            },
          ],
        },
      ],
      media: [],
    });
    const json = JSON.stringify(payload);
    expect(json).not.toContain("isCorrect");
    expect(json).not.toContain("scoreDelta");
    expect(json).not.toContain("isCritical");
    expect(json).not.toContain("because");
  });

  it("post-simulator questions payload leaks no correctId", () => {
    expect(JSON.stringify(publicSim3dQuestions())).not.toContain("correctId");
  });
});
