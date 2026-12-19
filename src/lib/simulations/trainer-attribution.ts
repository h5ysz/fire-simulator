// Which trainer a result belongs to, for display to the administrator.
// The owner is whoever issued the test: the test-link creator first, then
// the assignment's assigner, then the attempt creator. Unowned rows (public
// pool, integration) and trainee-created rows belong to the administration.

export interface TrainerAttribution {
  /** Owner user id, or null for the administration pool. */
  id: string | null;
  /** Display name; "Administration" for the pool (UI localises via id null). */
  name: string;
  role: string | null;
}

export interface AttributableAttempt {
  createdBy: string | null;
  testLinkCreatedBy?: string | null;
  assignmentAssignedBy?: string | null;
}

export interface AttributionUser {
  id: string;
  fullName: string;
  role: string;
}

export const ADMINISTRATION_NAME = "Administration";

/** Owner id stamped on the attempt, in issuance order. */
export function trainerOwnerId(attempt: AttributableAttempt): string | null {
  return attempt.testLinkCreatedBy ?? attempt.assignmentAssignedBy ?? attempt.createdBy ?? null;
}

/**
 * Resolve the display attribution. A known staff user (trainer or admin)
 * shows their own name; unknown ids, the integration pool, unowned rows and
 * trainee-created rows fall back to the administration.
 */
export function trainerAttribution(
  attempt: AttributableAttempt,
  usersById: ReadonlyMap<string, AttributionUser>,
): TrainerAttribution {
  const ownerId = trainerOwnerId(attempt);
  const owner = ownerId ? usersById.get(ownerId) : undefined;
  if (!owner || owner.role === "TRAINEE") {
    return { id: null, name: ADMINISTRATION_NAME, role: null };
  }
  return { id: owner.id, name: owner.fullName, role: owner.role };
}

/** Filter key for the administration pool in lists/exports. */
export const ADMINISTRATION_FILTER = "ADMINISTRATION";

export function trainerFilterKey(attribution: TrainerAttribution): string {
  return attribution.id ?? ADMINISTRATION_FILTER;
}
