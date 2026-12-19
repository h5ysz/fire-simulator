import { handle, ok } from "@/lib/api/http";
import { clearPublicSession, createPublicSession, getPublicSession } from "@/lib/public/session";
import { resolveTrainerEntryCode } from "@/lib/simulations/trainer-entry";
import { db } from "@/lib/db";

async function trainerName(trainerId: string | null): Promise<string | null> {
  if (!trainerId) return null;
  const user = await db.user.findUnique({ where: { id: trainerId }, select: { fullName: true } });
  return user?.fullName ?? null;
}

export async function GET() {
  return handle(async () => {
    const session = await getPublicSession();
    return ok(
      session
        ? {
            traineeName: session.traineeName,
            nationalId: session.nationalId,
            companyName: session.companyName,
            city: session.city,
            email: session.email,
            courseName: session.courseName,
            examNo: session.examNo,
            trainerId: session.trainerId,
            trainerName: await trainerName(session.trainerId),
            course: session.course,
          }
        : null,
    );
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    // A scanned trainer QR attributes the session to that trainer; the
    // code is validated server-side, an invalid/rotated code attributes
    // to nobody rather than to a spoofed trainer.
    const trainer = await resolveTrainerEntryCode(
      typeof body?.trainerCode === "string" ? body.trainerCode : null,
    );
    const session = await createPublicSession(
      {
        traineeName: String(body?.traineeName ?? ""),
        nationalId: String(body?.nationalId ?? ""),
        companyName: String(body?.companyName ?? ""),
        city: String(body?.city ?? ""),
        email: body?.email ? String(body.email) : null,
        courseName: body?.courseName ? String(body.courseName) : null,
        examNo: body?.examNo ? String(body.examNo) : null,
      },
      trainer?.id ?? null,
      body?.course === "DRIVING" || body?.course === "FIRE" ? body.course : null,
    );
    return ok({
      traineeName: session.traineeName,
      nationalId: session.nationalId,
      companyName: session.companyName,
      city: session.city,
      email: session.email,
      courseName: session.courseName,
      examNo: session.examNo,
      trainerId: session.trainerId,
      trainerName: trainer?.fullName ?? null,
      course: session.course,
    });
  });
}

export async function DELETE() {
  return handle(async () => {
    await clearPublicSession();
    return ok({ cleared: true });
  });
}
