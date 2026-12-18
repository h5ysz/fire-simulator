// Multi-trainer isolation: one owner scope used everywhere trainee data is
// listed, exported or opened. The administrator sees everyone; a trainer
// (and, by default, a reviewer) sees only rows stamped with their own id —
// directly on the attempt, on its test link, or on its assignment. Rows with
// no owner (public /simulate) or owner "integration" therefore fall into the
// administrator pool and are hidden from trainers. No data is moved or lost.

import type { Prisma } from "@prisma/client";

export interface OwnerActor {
  id: string;
  role: string;
}

export function isAdmin(user: OwnerActor): boolean {
  return user.role === "ADMIN";
}

/** Pure attempt-ownership check (unit-testable without a database). */
export function ownsAttempt(
  attempt: {
    createdBy: string | null;
    testLinkCreatedBy?: string | null;
    assignmentAssignedBy?: string | null;
  },
  user: OwnerActor,
): boolean {
  if (isAdmin(user)) return true;
  if (user.role === "TRAINEE") return attempt.createdBy === user.id;
  return (
    attempt.createdBy === user.id ||
    attempt.testLinkCreatedBy === user.id ||
    attempt.assignmentAssignedBy === user.id
  );
}

export function assignmentOwnerWhere(
  user: OwnerActor,
): Prisma.SimulationAssignmentWhereInput {
  return isAdmin(user) ? {} : { assignedBy: user.id };
}

export function testLinkOwnerWhere(
  user: OwnerActor,
): Prisma.SimulationTestLinkWhereInput {
  return isAdmin(user) ? {} : { createdBy: user.id };
}

export function ownsTestLink(
  link: { createdBy: string | null },
  user: OwnerActor,
): boolean {
  return isAdmin(user) || link.createdBy === user.id;
}
