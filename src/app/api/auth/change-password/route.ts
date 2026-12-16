import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth/session";
import { hashPassword, verifyPassword } from "@/lib/auth/password";

const schema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8),
});

export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) return NextResponse.json({ success: false, error: "UNAUTHORIZED" }, { status: 401 });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: "INVALID_PASSWORD_REQUEST" }, { status: 422 });
  }

  const user = await db.user.findUnique({
    where: { id: session.id },
    select: { id: true, passwordHash: true, isActive: true },
  });
  if (!user?.isActive) return NextResponse.json({ success: false, error: "UNAUTHORIZED" }, { status: 401 });

  const valid = await verifyPassword(parsed.data.currentPassword, user.passwordHash);
  if (!valid) {
    return NextResponse.json({ success: false, error: "INCORRECT_CURRENT_PASSWORD" }, { status: 400 });
  }

  if (parsed.data.currentPassword === parsed.data.newPassword) {
    return NextResponse.json({ success: false, error: "PASSWORD_MUST_CHANGE" }, { status: 400 });
  }

  await db.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(parsed.data.newPassword) },
  });

  await db.passwordResetToken.updateMany({
    where: { userId: user.id, usedAt: null },
    data: { usedAt: new Date() },
  });

  await db.auditLog.create({
    data: {
      userId: user.id,
      userName: session.fullName,
      action: "UPDATE",
      entity: "USER",
      entityId: user.id,
      entityRef: session.email,
      description: `Account owner changed their password`,
      reason: "User initiated password change",
    },
  });

  return NextResponse.json({ success: true, message: "Password changed successfully." });
}
