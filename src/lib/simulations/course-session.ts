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

/** Default sitting period by Asia/Riyadh clock: morning course runs
 *  08:00-14:00, evening 14:00-20:00 — before 14:00 default morning. */
export function defaultSessionPeriod(now = new Date()): SessionPeriod {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", hourCycle: "h23" }).format(now));
  return hour < 14 ? "MORNING" : "EVENING";
}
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
  // Only TODAY's sitting (Asia/Riyadh) routes new registrations: a
  // session left OPEN yesterday must not capture or block today.
  const row = await db.trainerCourseSession.findFirst({
    where: { trainerId, status: "OPEN", sessionDate: todayInRiyadh() },
    orderBy: { openedAt: "desc" }, include: INCLUDE,
  });
  return row ? view(row as Row) : null;
}

/** Open today's sitting. One OPEN session per trainer: close it before the next. */
export async function openCourseSession(
  user: OwnerActor,
  input: { course: unknown; period: unknown; sessionDate?: unknown },
): Promise<CourseSessionView> {
  if (user.role !== "TRAINER" && user.role !== "ADMIN") throw new CourseSessionError("Trainers only / للمدربين فقط", "FORBIDDEN", 403);
  const period = isSessionPeriod(input.period) ? input.period : defaultSessionPeriod();
  if (!isCourseKind(input.course)) {
    throw new CourseSessionError("Choose the course / اختر الدورة", "VALIDATION", 400);
  }
  const sessionDate = typeof input.sessionDate === "string" && input.sessionDate ? input.sessionDate : todayInRiyadh();
  if (!riyadhDayRange(sessionDate) || sessionDate !== todayInRiyadh()) {
    throw new CourseSessionError("A course session can only be opened for today (Asia/Riyadh) / لا يمكن فتح دورة إلا لليوم الحالي بتوقيت الرياض", "VALIDATION", 400);
  }
  await ensureCourseSessionSchema();
  // Serializable-ish guard for concurrent opens from two devices: re-check
  // inside the transaction and close any duplicate that slipped through.
  try {
    const created = await db.$transaction(async (tx) => {
      // A stale OPEN session from a previous day neither routes nor
      // blocks today: close it so the one-open guard/index frees up.
      await tx.trainerCourseSession.updateMany({
        where: { trainerId: user.id, status: "OPEN", sessionDate: { not: sessionDate } },
        data: { status: "CLOSED", closedAt: new Date() },
      });
      const existing = await tx.trainerCourseSession.findFirst({
        where: { trainerId: user.id, status: "OPEN", sessionDate },
      });
      if (existing) throw new CourseSessionError("Close the open course session first / أغلق الدورة المفتوحة أولًا", "SESSION_ALREADY_OPEN", 409);
      return tx.trainerCourseSession.create({
        data: { trainerId: user.id, course: input.course as CourseKind, period, sessionDate, status: "OPEN" },
        include: INCLUDE,
      });
    });
    // Race guard when the partial unique index could not be built
    // (pre-existing duplicates): if a concurrent open slipped in,
    // keep the earliest OPEN row and close ours, reporting the clash
    // instead of leaving two open sessions routing the same QR.
    const openRows = await db.trainerCourseSession.findMany({
      where: { trainerId: user.id, status: "OPEN" }, orderBy: [{ openedAt: "asc" }, { id: "asc" }], select: { id: true },
    });
    if (openRows.length > 1 && openRows[0].id !== created.id) {
      await db.trainerCourseSession.update({
        where: { id: created.id }, data: { status: "CLOSED", closedAt: new Date() },
      }).catch(() => undefined);
      throw new CourseSessionError("Close the open course session first / أغلق الدورة المفتوحة أولًا", "SESSION_ALREADY_OPEN", 409);
    }
    return view(created as Row);
  } catch (error) {
    // Partial unique index: the concurrent open won.
    if (error && typeof error === "object" && "code" in error && (error as { code?: string }).code === "P2002") {
      throw new CourseSessionError("Close the open course session first / أغلق الدورة المفتوحة أولًا", "SESSION_ALREADY_OPEN", 409);
    }
    throw error;
  }
}

export async function closeCourseSession(user: OwnerActor, sessionId?: string | null): Promise<CourseSessionView | null> {
  if (user.role !== "TRAINER" && user.role !== "ADMIN") throw new CourseSessionError("Trainers only / للمدربين فقط", "FORBIDDEN", 403);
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
  filters: { date?: string | null; from?: string | null; to?: string | null; course?: string | null; period?: string | null } = {},
): Promise<CourseSessionView[]> {
  await ensureCourseSessionSchema();
  const rows = await db.trainerCourseSession.findMany({
    where: {
      ...(isAdmin(user) ? {} : { trainerId: user.id }),
      ...(filters.date ? { sessionDate: filters.date } : {}),
      ...(filters.from || filters.to ? { sessionDate: { ...(filters.from ? { gte: filters.from } : {}), ...(filters.to ? { lte: filters.to } : {}) } } : {}),
      ...(isCourseKind(filters.course) ? { course: filters.course } : {}),
      ...(isSessionPeriod(filters.period) ? { period: filters.period } : {}),
    },
    orderBy: [{ sessionDate: "desc" }, { openedAt: "desc" }],
    take: 200,
    include: INCLUDE,
  });
  return rows.map((r) => view(r as Row));
}
