import { fail, handle, ok, requireUser } from "@/lib/api/http";
import {
  ensureTrainerEntryCode,
  regenerateTrainerEntryCode,
} from "@/lib/simulations/trainer-entry";

/** The signed-in trainer's own fixed entry QR (admin keeps plain /simulate too). */
export async function GET() {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "TRAINER" && auth.user.role !== "ADMIN") {
      return fail("Trainers only", 403, "FORBIDDEN");
    }
    const code = await ensureTrainerEntryCode(auth.user);
    if (!code) return fail("Could not generate your entry code — try again", 500, "ENTRY_CODE_FAILED");
    return ok({
      code,
      path: code ? `/simulate?trainer=${code}` : "/simulate",
      trainerName: auth.user.fullName,
    });
  });
}

/** Rotate my entry code: the old QR stops attributing new registrations. */
export async function POST() {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "TRAINER" && auth.user.role !== "ADMIN") {
      return fail("Trainers only", 403, "FORBIDDEN");
    }
    const code = await regenerateTrainerEntryCode(auth.user);
    if (!code) return fail("Could not regenerate your entry code — old code unchanged", 500, "ENTRY_CODE_FAILED");
    return ok({
      code,
      path: code ? `/simulate?trainer=${code}` : "/simulate",
      trainerName: auth.user.fullName,
    });
  });
}
