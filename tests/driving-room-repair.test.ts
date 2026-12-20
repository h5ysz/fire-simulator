import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { can, ROLE_LABEL } from "@/lib/auth/rbac";
import { ownsAttempt } from "@/lib/simulations/ownership";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("Defensive Driving room repair", () => {
  it("startup detection requires the linked SimulationRoom, not just the scenario", () => {
    const migrate = read("src/lib/db-migrate.ts");
    expect(migrate).toContain('LEFT JOIN "SimulationRoom" r ON r."id" = s."roomId"');
    expect(migrate).toContain(`AND r."code" = 'DEFENSIVE_DRIVING'`);
  });

  it("ensure-stages creates/links the room for an existing scenario and preserves open state", () => {
    const seed = read("prisma/seed.ts");
    expect(seed).toContain("select: { id: true, roomId: true }");
    expect(seed).toContain("const room = await db.simulationRoom.upsert({");
    expect(seed).toContain("where: { code: roomSpec.code }");
    expect(seed).toContain("isOpen: false");
    expect(seed).toContain("// Preserve the admin's open/closed choice and sound setting.");
    expect(seed).toContain("update: {}");
    expect(seed).toContain("...(roomId ? { roomId } : {})");
    expect(seed).toContain("Attempts/results are untouched");
  });

  it("repair also runs at request time, not only from server startup", () => {
    // PR #39 relied on instrumentation alone; on Vercel a swallowed
    // startup failure left the room absent with no retry. Every read
    // path that must show the room now repairs before querying.
    const repair = read("src/lib/simulations/driving-room-repair.ts");
    expect(repair).toContain("export async function ensureDrivingRoom()");
    expect(repair).toContain('where: { code: "DEFENSIVE_DRIVING" }');
    expect(repair).toContain("isOpen: false");
    expect(repair).toContain("update: {}");
    expect(read("src/app/api/admin/rooms/route.ts")).toContain("await ensureDrivingRoom();");
    expect(read("src/lib/simulations/service.ts")).toContain("await ensureDrivingRoom();");
    expect(read("src/app/(app)/simulations/page.tsx")).toContain("await ensureDrivingRoom();");
    expect(read("src/app/api/simulations/catalog/route.ts")).toContain("await ensureDrivingRoom();");
    expect(read("src/instrumentation.ts")).toContain("ensureDrivingRoom");
    // Driving is repaired before other scenarios' stage sync can fail.
    expect(read("prisma/seed.ts")).toContain("orderedSpecs");
  });

  it("admin rooms list and trainee catalogue both read SimulationRoom rows", () => {
    expect(read("src/app/api/admin/rooms/route.ts")).toContain("db.simulationRoom.findMany");
    const service = read("src/lib/simulations/service.ts");
    expect(service).toContain("export async function listPublicRooms()");
    expect(service).toContain("where: { isOpen: true }");
    expect(service).toContain("roomId: room.id");
  });

  it("one ADMIN account is administrator and trainer without breaking isolation", () => {
    expect(ROLE_LABEL.ADMIN).toEqual({ en: "Administrator & trainer", ar: "مدير ومدرب" });
    for (const action of ["create", "edit", "submit", "assign", "view-results"] as const) {
      expect(can("ADMIN", action)).toBe(true);
      expect(can("TRAINER", action)).toBe(true);
    }
    expect(can("ADMIN", "manage-users")).toBe(true);
    expect(can("TRAINER", "manage-users")).toBe(false);

    const dashboard = read("src/app/(app)/dashboard/page.tsx");
    expect(dashboard).toContain('user.role === "ADMIN" || user.role === "TRAINER"');
    expect(dashboard).toContain("<TrainerEntryQr />");
    expect(read("src/app/(app)/simulations/3d-preview/page.tsx")).toContain(
      'user.role !== "ADMIN" && user.role !== "TRAINER"',
    );
    expect(read("src/app/api/simulations/my-entry-qr/route.ts")).toContain(
      'auth.user.role !== "TRAINER" && auth.user.role !== "ADMIN"',
    );

    const attemptOfTrainerB = {
      createdBy: "trainer-b",
      testLinkCreatedBy: "trainer-b",
      assignmentAssignedBy: null,
    };
    expect(ownsAttempt(attemptOfTrainerB, { id: "admin-yaser", role: "ADMIN" })).toBe(true);
    expect(ownsAttempt(attemptOfTrainerB, { id: "trainer-a", role: "TRAINER" })).toBe(false);
  });
});
