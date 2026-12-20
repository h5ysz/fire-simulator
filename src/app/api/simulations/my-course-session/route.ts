import { fail, handle, ok, requireUser } from "@/lib/api/http";
import {
  closeCourseSession, CourseSessionError, getOpenCourseSession, openCourseSession,
} from "@/lib/simulations/course-session";
import { todayInRiyadh } from "@/lib/simulations/group-report";

function guard(error: unknown) {
  if (error instanceof CourseSessionError) return fail(error.message, error.status, error.code);
  throw error;
}

/** My currently open course session (the one my fixed QR routes into). */
export async function GET() {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "TRAINER" && auth.user.role !== "ADMIN") return fail("Trainers only", 403, "FORBIDDEN");
    return ok({ active: await getOpenCourseSession(auth.user.id), today: todayInRiyadh() });
  });
}

/** افتح دورة: open today's sitting (course + morning/evening). */
export async function POST(request: Request) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    try {
      const active = await openCourseSession(auth.user, {
        course: body?.course, period: body?.period, sessionDate: body?.sessionDate,
      });
      return ok({ active, today: todayInRiyadh() });
    } catch (error) { return guard(error); }
  });
}

/** Close my open session; tagged results keep their session. */
export async function PATCH(request: Request) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    try {
      const closed = await closeCourseSession(auth.user, typeof body?.sessionId === "string" ? body.sessionId : null);
      return ok({ active: null, closed, today: todayInRiyadh() });
    } catch (error) { return guard(error); }
  });
}
