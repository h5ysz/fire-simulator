import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { sendPasswordResetEmail } from "@/lib/email/resend";

const schema = z.object({ email: z.string().trim().toLowerCase().email() });

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: "INVALID_EMAIL" }, { status: 422 });
  }

  const ttlMinutes = Math.max(5, Math.min(180, Number(process.env.PASSWORD_RESET_TOKEN_TTL_MINUTES ?? 60) || 60));
  const baseUrl = process.env.APP_URL?.trim().replace(/\/$/, "")
    || process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "")
    || "http://localhost:3100";

  const user = await db.user.findUnique({ where: { email: parsed.data.email } });
  if (user?.isActive) {
    await db.passwordResetToken.deleteMany({
      where: { userId: user.id, OR: [{ usedAt: { not: null } }, { expiresAt: { lt: new Date() } }] },
    });

    const rawToken = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(rawToken).digest("hex");
    await db.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt: new Date(Date.now() + ttlMinutes * 60_000),
      },
    });

    const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
    try {
      await sendPasswordResetEmail({ to: user.email, fullName: user.fullName, resetUrl, expiresMinutes: ttlMinutes });
    } catch (error) {
      console.error("Password reset email delivery failed", error);
    }
  }

  // Deliberately identical whether the account exists or not.
  return NextResponse.json({
    success: true,
    message: "If an active account matches that email, a password reset link has been sent.",
  });
}
