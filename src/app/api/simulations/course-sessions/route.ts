import { fail, handle, ok, requireUser } from "@/lib/api/http";
import { listCourseSessions } from "@/lib/simulations/course-session";

/** Sessions for report filtering: admin sees all, trainer only their own. */
export async function GET(request: Request) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role === "TRAINEE") return fail("Staff only", 403, "FORBIDDEN");
    const { searchParams } = new URL(request.url);
    return ok(await listCourseSessions(auth.user, {
      date: searchParams.get("date"), from: searchParams.get("from"), to: searchParams.get("to"), course: searchParams.get("course"), period: searchParams.get("period"),
    }));
  });
}
