import { describe, expect, it } from "vitest";
import {
  ENTRY_CODE_LENGTH,
  generateEntryCode,
  isEntryCodeFormat,
} from "@/lib/simulations/trainer-entry";
import { trainerAttribution } from "@/lib/simulations/trainer-attribution";
import { ownsAttempt } from "@/lib/simulations/ownership";

describe("trainer fixed entry QR", () => {
  it("generates stable-format public codes, distinct per trainer", () => {
    const a = generateEntryCode();
    const b = generateEntryCode();
    expect(a).toHaveLength(ENTRY_CODE_LENGTH);
    expect(isEntryCodeFormat(a)).toBe(true);
    expect(isEntryCodeFormat(b)).toBe(true);
    expect(a).not.toBe(b);
  });

  it("rejects malformed / spoofed codes before any attribution", () => {
    for (const bad of ["", "abc", "trainer-a", "AAAAAAAAAAA", "aaaaaaaaaa", "AAAA-AAAAA", null, undefined]) {
      expect(isEntryCodeFormat(bad as string)).toBe(false);
    }
  });

  it("QR attempt is attributed to its trainer and isolated from the other", () => {
    const users = new Map([
      ["trainer-a", { id: "trainer-a", fullName: "Trainer A", role: "TRAINER" }],
      ["trainer-b", { id: "trainer-b", fullName: "Trainer B", role: "TRAINER" }],
    ]);
    // startPublicRoomAttempt stamps createdBy = session.trainerId.
    const attemptViaQrA = { createdBy: "trainer-a", testLinkCreatedBy: null, assignmentAssignedBy: null };
    expect(trainerAttribution(attemptViaQrA, users).name).toBe("Trainer A");
    expect(ownsAttempt(attemptViaQrA, { id: "trainer-a", role: "TRAINER" })).toBe(true);
    expect(ownsAttempt(attemptViaQrA, { id: "trainer-b", role: "TRAINER" })).toBe(false);
  });

  it("plain /simulate entrants stay in the administration pool", () => {
    const attempt = { createdBy: null, testLinkCreatedBy: null, assignmentAssignedBy: null };
    expect(trainerAttribution(attempt, new Map()).id).toBeNull();
  });
});
