import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { effectivePeriod, isCourseKind, isSessionPeriod, rowMatchesPeriod } from "@/lib/simulations/course-session";
import { clusterGroupRows } from "@/lib/simulations/group-report";

const read = (path: string) => readFileSync(path, "utf8");

describe("trainer course session (افتح دورة)", () => {
  it("validates course and period choices", () => {
    expect(isCourseKind("FIRE")).toBe(true);
    expect(isCourseKind("DRIVING")).toBe(true);
    expect(isCourseKind("ALL")).toBe(false);
    expect(isSessionPeriod("MORNING")).toBe(true);
    expect(isSessionPeriod("EVENING")).toBe(true);
    expect(isSessionPeriod("NOON")).toBe(false);
  });

  it("tagged rows keep their exact period even outside the usual windows", () => {
    // Evening sitting finishing 20:20 Riyadh is still evening, not outside.
    const tagged = { courseSession: { period: "EVENING" }, submittedAt: "2026-12-20T17:20:00Z" };
    expect(effectivePeriod(tagged)).toBe("EVENING");
    expect(rowMatchesPeriod(tagged, "EVENING")).toBe(true);
    expect(rowMatchesPeriod(tagged, "MORNING")).toBe(false);
    // Morning sitting finishing after 14:00 stays morning.
    expect(effectivePeriod({ courseSession: { period: "MORNING" }, submittedAt: "2026-12-20T11:30:00Z" })).toBe("MORNING");
  });

  it("old untagged rows fall back to course time windows", () => {
    expect(effectivePeriod({ courseSession: null, submittedAt: "2026-12-20T09:00:00Z" })).toBe("MORNING"); // 12:00
    expect(effectivePeriod({ courseSession: null, submittedAt: "2026-12-20T16:00:00Z" })).toBe("EVENING"); // 19:00
    expect(effectivePeriod({ courseSession: null, submittedAt: "2026-12-20T17:20:00Z" })).toBe("OUTSIDE");
  });

  it("group report separates exact sittings, not only time windows", () => {
    const morning = { id: "s1", course: "FIRE", period: "MORNING", sessionDate: "2026-12-20", trainerName: "Trainer A" };
    const evening = { id: "s2", course: "FIRE", period: "EVENING", sessionDate: "2026-12-20", trainerName: "Trainer A" };
    const clusters = clusterGroupRows([
      { id: "b", submittedAt: "2026-12-20T16:05:00Z", courseSession: evening },
      { id: "a", submittedAt: "2026-12-20T09:10:00Z", courseSession: morning },
      { id: "old", submittedAt: "2026-12-20T09:20:00Z", courseSession: null },
    ]);
    expect(clusters.map((c) => c.session?.id ?? null)).toEqual(["s1", null, "s2"]);
    expect(clusters.map((c) => c.kind)).toEqual(["MORNING", "MORNING", "EVENING"]);
  });

  it("one fixed QR routes into the open session and tags registration + attempt", () => {
    const qr = read("src/components/trainer-entry-qr.tsx");
    expect(qr).toContain("افتح دورة");
    expect(qr).toContain("إقفال الدورة");
    expect(qr).toContain("/api/simulations/my-course-session");
    const sessionRoute = read("src/app/api/public/session/route.ts");
    expect(sessionRoute).toContain("getOpenCourseSession(trainer.id)");
    expect(sessionRoute).toContain("openSession?.id ?? null");
    const service = read("src/lib/simulations/service.ts");
    expect(service).toContain("courseSessionId,");
    const lib = read("src/lib/simulations/course-session.ts");
    expect(lib).toContain("SESSION_ALREADY_OPEN"); // one active per trainer
    expect(lib).toContain("isAdmin(user) ? {} : { trainerId: user.id }"); // isolation
  });

  it("migration is additive and on-request, old rows untouched", () => {
    const migrate = read("src/lib/db-migrate.ts");
    expect(migrate).toContain("CREATE TABLE IF NOT EXISTS \"TrainerCourseSession\"");
    expect(migrate).toContain("ensureCourseSessionSchema");
    expect(migrate).not.toContain("DROP TABLE");
    const schema = read("prisma/schema.prisma");
    expect(schema).toContain("model TrainerCourseSession");
    expect(schema).toContain("courseSessionId String?");
  });

  it("group report filters by exact session/date/course/period", () => {
    const page = read("src/app/(app)/results/group/page.tsx");
    expect(page).toContain("جلسة الدورة");
    expect(page).toContain("/api/simulations/course-sessions");
    expect(page).toContain('query.set("sessionId", sessionId)');
    const results = read("src/app/api/simulations/results/route.ts");
    expect(results).toContain("courseSessionId: sessionId");
    expect(results).toContain("rowMatchesPeriod");
  });
});
