import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { verifyPassword } from "@/lib/auth/password";
import { SESSION_COOKIE, createSessionToken, sessionCookieOptions } from "@/lib/auth/session";

const schema = z.object({
  email: z.string().trim().toLowerCase().min(3),
  password: z.string().min(1),
});

// Small in-memory throttle: 8 failed attempts per identifier / 10 minutes.
// It is intentionally per-instance; the app has no shared cache in this release.
const failures = new Map<string, { count: number; until: number }>();

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: "INVALID_INPUT" }, { status: 400 });
  }

  const { email, password } = parsed.data;
  const now = Date.now();
  const record = failures.get(email);
  if (record && record.until > now && record.count >= 8) {
    return NextResponse.json({ success: false, error: "TOO_MANY_ATTEMPTS" }, { status: 429 });
  }

  const user = await db.user.findUnique({ where: { email } });
  const valid = user && user.isActive ? await verifyPassword(password, user.passwordHash) : false;

  if (!user || !valid) {
    const next = record && record.until > now ? { count: record.count + 1, until: record.until } : { count: 1, until: now + 10 * 60_000 };
    failures.set(email, next);
    return NextResponse.json({ success: false, error: "INVALID_CREDENTIALS" }, { status: 401 });
  }

  failures.delete(email);
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

  const sessionUser = {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    locale: user.locale,
  };

  const response = NextResponse.json({ success: true, data: sessionUser });
  response.cookies.set(SESSION_COOKIE, createSessionToken(sessionUser), sessionCookieOptions());
  return response;
}
