import { describe, expect, it } from "vitest";
import {
  ADMINISTRATION_FILTER,
  trainerAttribution,
  trainerFilterKey,
  trainerOwnerId,
} from "@/lib/simulations/trainer-attribution";
import { ownsAttempt } from "@/lib/simulations/ownership";

// Admin Yaser + two trainers: each result must name its own trainer, and a
// trainer still cannot see the other trainer's rows.
const users = new Map([
  ["admin-yaser", { id: "admin-yaser", fullName: "ياسر الزهراني", role: "ADMIN" }],
  ["trainer-a", { id: "trainer-a", fullName: "Trainer A", role: "TRAINER" }],
  ["trainer-b", { id: "trainer-b", fullName: "Trainer B", role: "TRAINER" }],
  ["trainee-1", { id: "trainee-1", fullName: "Trainee One", role: "TRAINEE" }],
]);

describe("trainer attribution", () => {
  it("names the trainer who created the test link", () => {
    const attempt = { createdBy: "trainer-a", testLinkCreatedBy: "trainer-a", assignmentAssignedBy: null };
    expect(trainerAttribution(attempt, users)).toEqual({ id: "trainer-a", name: "Trainer A", role: "TRAINER" });
  });

  it("link creator wins over the attempt creator", () => {
    const attempt = { createdBy: "trainee-1", testLinkCreatedBy: "trainer-b", assignmentAssignedBy: null };
    expect(trainerOwnerId(attempt)).toBe("trainer-b");
    expect(trainerAttribution(attempt, users).name).toBe("Trainer B");
  });

  it("falls back to the assignment assigner, then the attempt creator", () => {
    expect(
      trainerAttribution({ createdBy: null, testLinkCreatedBy: null, assignmentAssignedBy: "trainer-b" }, users).name,
    ).toBe("Trainer B");
    expect(
      trainerAttribution({ createdBy: "trainer-a", testLinkCreatedBy: null, assignmentAssignedBy: null }, users).name,
    ).toBe("Trainer A");
  });

  it("admin-created rows show the admin's own name", () => {
    const attempt = { createdBy: "admin-yaser", testLinkCreatedBy: "admin-yaser", assignmentAssignedBy: null };
    expect(trainerAttribution(attempt, users)).toEqual({ id: "admin-yaser", name: "ياسر الزهراني", role: "ADMIN" });
  });

  it("unowned, integration and trainee-created rows belong to the administration", () => {
    for (const attempt of [
      { createdBy: null, testLinkCreatedBy: null, assignmentAssignedBy: null },
      { createdBy: "integration", testLinkCreatedBy: "integration", assignmentAssignedBy: null },
      { createdBy: "trainee-1", testLinkCreatedBy: null, assignmentAssignedBy: null },
    ]) {
      const attribution = trainerAttribution(attempt, users);
      expect(attribution.id).toBeNull();
      expect(attribution.name).toBe("Administration");
      expect(trainerFilterKey(attribution)).toBe(ADMINISTRATION_FILTER);
    }
  });

  it("two trainers' results stay separate and isolated", () => {
    const a = { createdBy: "trainer-a", testLinkCreatedBy: "trainer-a", assignmentAssignedBy: null };
    const b = { createdBy: "trainer-b", testLinkCreatedBy: "trainer-b", assignmentAssignedBy: null };
    expect(trainerFilterKey(trainerAttribution(a, users))).toBe("trainer-a");
    expect(trainerFilterKey(trainerAttribution(b, users))).toBe("trainer-b");
    expect(ownsAttempt(a, { id: "trainer-b", role: "TRAINER" })).toBe(false);
    expect(ownsAttempt(b, { id: "trainer-a", role: "TRAINER" })).toBe(false);
    expect(ownsAttempt(a, { id: "admin-yaser", role: "ADMIN" })).toBe(true);
    expect(ownsAttempt(b, { id: "admin-yaser", role: "ADMIN" })).toBe(true);
  });
});
