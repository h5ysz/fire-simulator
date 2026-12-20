import { db } from "@/lib/db";
import { ensureCourseSessionSchema } from "@/lib/db-migrate";
import { groupPeriodKindFor, riyadhDayRange, todayInRiyadh, type GroupPeriodKind } from "./group-report";
import { isAdmin, type OwnerActor } from "./ownership";

export type CourseKind = "FIRE" | "DRIVING";
export type SessionPeriod = "MORNING" | "EVENING";

export interface CourseSessionView {
  id: string;
  trainerId: string;
  trainerName: string;
  course: CourseKind;
  period: SessionPeriod;
  sessionDate: string;
  status: "OPEN" | "CLOSED";
  openedAt: string;
  closedAt: string | null;
  traineeCount: number;
}

export class CourseSessionError extends Error {
  constructor(message: string, public code: string, public status: number) { super(message); }
}

export function isCourseKind(v: unknown): v is CourseKind { return v === "FIRE" || v === "DRIVING"; }
export function isSessionPeriod(v: unknown): v is SessionPeriod { return v === "MORNING" || v === "EVENING"; }

/** Exact period for a tagged row; old untagged rows fall back to course windows. */
export function effectivePeriod(row: {
  courseSession?: { period?: string | null } | null;
  submittedAt?: string | Date | null;
  startedAt?: string | Date | null;
}): GroupPeriodKind {
  const tagged = row.courseSession?.period;
  if (tagged === "MORNING" || tagged === "EVENING") return tagged;
  return groupPeriodKindFor(row.submittedAt ?? row.startedAt ?? null);
}

export function rowMatchesPeriod(row: Parameters<typeof effectivePeriod>[0], period: string | null | undefined): boolean {
  if (!period || period === "ALL") return true;
  return effectivePeriod(row) === period;
}

type Row = {
  id: string; trainerId: string; course: string; period: string; sessionDate: string;
  status: string; openedAt: Date; closedAt: Date | null;
  trainer: { fullName: string }; _count: { attempts: number };
};
const view = (r: Row): CourseSessionView => ({
  id: r.id, trainerId: r.trainerId, trainerName: r.trainer.fullName,
  course: r.course as CourseKind, period: r.period as SessionPeriod,
  sessionDate: r.sessionDate, status: r.status as "OPEN" | "CLOSED",
  openedAt: r.openedAt.toISOString(), closedAt: r.closedAt?.toISOString() ?? null,
  traineeCount: r._count.attempts,
});
const INCLUDE = { trainer: { select: { fullName: true } }, _count: { select: { attempts: true } } } as const;

export async function getOpenCourseSession(trainerId: string): Promise<CourseSessionView | null> {
  await ensureCourseSessionSchema();
  const row = await db.trainerCourseSession.findFirst({
    where: { trainerId, status: "OPEN" }, orderBy: { openedAt: "desc" }, include: INCLUDE,
  });
  return row ? view(row as Row) : null;
}

/** Open today's sitting. One OPEN session per trainer: close it before the next. */
export async function openCourseSession(
  user: OwnerActor,
  input: { course: unknown; period: unknown; sessionDate?: unknown },
): Promise<CourseSessionView> {
  if (user.role !== "TRAINER" && user.role !== "ADMIN") throw new CourseSessionError("Trainers only", "FORBIDDEN", 403);
  if (!isCourseKind(input.course) || !isSessionPeriod(input.period)) {
    throw new CourseSessionError("Choose the course and period", "VALIDATION", 400);
  }
  const sessionDate = typeof input.sessionDate === "string" && input.sessionDate ? input.sessionDate : todayInRiyadh();
  if (!riyadhDayRange(sessionDate)) throw new CourseSessionError("Invalid session date", "VALIDATION", 400);
  await ensureCourseSessionSchema();
  // Serializable-ish guard for concurrent opens from two devices: re-check
  // inside the transaction and close any duplicate that slipped through.
  const created = await db.$transaction(async (tx) => {
    const existing = await tx.trainerCourseSession.findFirst({ where: { trainerId: user.id, status: "OPEN" } });
    if (existing) throw new CourseSessionError("Close the open course session first", "SESSION_ALREADY_OPEN", 409);
    return tx.trainerCourseSession.create({
      data: { trainerId: user.id, course: input.course as CourseKind, period: input.period as SessionPeriod, sessionDate, status: "OPEN" },
      include: INCLUDE,
    });
  });
  return view(created as Row);
}

export async function closeCourseSession(user: OwnerActor, sessionId?: string | null): Promise<CourseSessionView | null> {
  if (user.role !== "TRAINER" && user.role !== "ADMIN") throw new CourseSessionError("Trainers only", "FORBIDDEN", 403);
  await ensureCourseSessionSchema();
  const open = await db.trainerCourseSession.findFirst({
    where: { trainerId: user.id, status: "OPEN", ...(sessionId ? { id: sessionId } : {}) },
    orderBy: { openedAt: "desc" },
  });
  if (!open) return null;
  const closed = await db.trainerCourseSession.update({
    where: { id: open.id }, data: { status: "CLOSED", closedAt: new Date() }, include: INCLUDE,
  });
  return view(closed as Row);
}

/** Sessions visible for report filtering: admin all, trainer only their own. */
export async function listCourseSessions(
  user: OwnerActor,
  filters: { date?: string | null; course?: string | null; period?: string | null } = {},
): Promise<CourseSessionView[]> {
  await ensureCourseSessionSchema();
  const rows = await db.trainerCourseSession.findMany({
    where: {
      ...(isAdmin(user) ? {} : { trainerId: user.id }),
      ...(filters.date ? { sessionDate: filters.date } : {}),
      ...(isCourseKind(filters.course) ? { course: filters.course } : {}),
      ...(isSessionPeriod(filters.period) ? { period: filters.period } : {}),
    },
    orderBy: [{ sessionDate: "desc" }, { openedAt: "desc" }],
    take: 200,
    include: INCLUDE,
  });
  return rows.map((r) => view(r as Row));
}
