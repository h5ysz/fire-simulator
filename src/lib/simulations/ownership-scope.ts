// Database-backed owner scope for attempt lists (see ownership.ts).
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { isAdmin, type OwnerActor } from "./ownership";

/** Prisma filter for attempts visible to this staff user ({} for admin). */
export async function attemptOwnerWhere(
  user: OwnerActor,
): Promise<Prisma.SimulationAttemptWhereInput> {
  if (isAdmin(user)) return {};
  const assignments = await db.simulationAssignment.findMany({
    where: { assignedBy: user.id },
    select: { id: true },
  });
  return {
    OR: [
      { createdBy: user.id },
      { testLink: { is: { createdBy: user.id } } },
      ...(assignments.length
        ? [{ assignmentId: { in: assignments.map((row) => row.id) } }]
        : []),
    ],
  };
}
