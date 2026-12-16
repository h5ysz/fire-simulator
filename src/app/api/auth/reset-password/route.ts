import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";

const schema = z.object({
  token: z.string().min(32),
  password: z.string().min(8),
});

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: "INVALID_RESET_REQUEST" }, { status: 422 });
  }

  const tokenHash = createHash("sha256").update(parsed.data.token).digest("hex");
  const reset = await db.passwordResetToken.findUnique({
    where: { tokenHash },
    include: { user: { select: { id: true, isActive: true } } },
  });

  if (!reset || reset.usedAt || reset.expiresAt < new Date() || !reset.user.isActive) {
    return NextResponse.json({ success: false, error: "INVALID_OR_EXPIRED_TOKEN" }, { status: 400 });
  }

  await db.$transaction([
    db.user.update({
      where: { id: reset.userId },
      data: { passwordHash: await hashPassword(parsed.data.password) },
    }),
    db.passwordResetToken.update({
      where: { id: reset.id },
      data: { usedAt: new Date() },
    }),
  ]);

  await db.passwordResetToken.updateMany({
    where: { userId: reset.userId, usedAt: null },
    data: { usedAt: new Date() },
  });

  return NextResponse.json({ success: true, message: "Password updated successfully." });
}
