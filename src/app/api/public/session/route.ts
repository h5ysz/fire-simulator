import { handle, ok } from "@/lib/api/http";
import { clearPublicSession, createPublicSession, getPublicSession } from "@/lib/public/session";

export async function GET() {
  return handle(async () => {
    const session = await getPublicSession();
    return ok(
      session
        ? {
            traineeName: session.traineeName,
            nationalId: session.nationalId,
            companyName: session.companyName,
            courseName: session.courseName,
            examNo: session.examNo,
          }
        : null,
    );
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const session = await createPublicSession({
      traineeName: String(body?.traineeName ?? ""),
      nationalId: String(body?.nationalId ?? ""),
      companyName: String(body?.companyName ?? ""),
      courseName: body?.courseName ? String(body.courseName) : null,
      examNo: body?.examNo ? String(body.examNo) : null,
    });
    return ok({
      traineeName: session.traineeName,
      nationalId: session.nationalId,
      companyName: session.companyName,
      courseName: session.courseName,
      examNo: session.examNo,
    });
  });
}

export async function DELETE() {
  return handle(async () => {
    await clearPublicSession();
    return ok({ cleared: true });
  });
}
