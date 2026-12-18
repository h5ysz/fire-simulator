import { db } from "@/lib/db";
import { fail, handle, ok, requireUser } from "@/lib/api/http";
import { isAdmin } from "@/lib/simulations/ownership";

export async function GET() {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role === "TRAINEE") return fail("Staff only", 403, "FORBIDDEN");

    // Admin sees every trainee; a trainer only trainees tied to their own
    // assignments or attempts — never another trainer's class list.
    let scope: { id: { in: string[] } } | Record<string, never> = {};
    if (!isAdmin(auth.user)) {
      const [assignments, attempts] = await Promise.all([
        db.simulationAssignment.findMany({
          where: { assignedBy: auth.user.id },
          select: { traineeId: true },
        }),
        db.simulationAttempt.findMany({
          where: { createdBy: auth.user.id, traineeId: { not: null } },
          select: { traineeId: true },
        }),
      ]);
      const ids = [
        ...new Set(
          [...assignments, ...attempts]
            .map((row) => row.traineeId)
            .filter((id): id is string => Boolean(id)),
        ),
      ];
      scope = { id: { in: ids } };
    }

    const trainees = await db.trainee.findMany({
      where: { isActive: true, ...scope },
      select: {
        id: true, employeeId: true, fullName: true, fullNameAr: true, email: true,
        company: { select: { id: true, name: true, nameAr: true } },
      },
      orderBy: { fullName: "asc" },
      take: 300,
    });
    return ok(trainees);
  });
}
