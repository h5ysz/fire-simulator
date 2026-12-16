import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import type { UserRole } from "@prisma/client";

export const SESSION_COOKIE = "fs_session";
const MAX_AGE_SEC = 60 * 60 * 8;

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  locale: string;
}

interface TokenPayload extends SessionUser {
  exp: number;
}

function secret(): string {
  const configured = process.env.AUTH_SECRET?.trim();
  if (configured && configured.length >= 32) return configured;
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET must be configured with at least 32 characters in production");
  }
  return "dev-only-insecure-secret-change-me";
}

function sign(data: string): string {
  return createHmac("sha256", secret()).update(data).digest("base64url");
}

export function createSessionToken(user: SessionUser): string {
  const payload: TokenPayload = { ...user, exp: Math.floor(Date.now() / 1000) + MAX_AGE_SEC };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function verifySessionToken(token: string | undefined | null): SessionUser | null {
  if (!token) return null;
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;
  const expected = sign(body);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as TokenPayload;
    if (!payload.exp || payload.exp * 1000 < Date.now()) return null;
    return {
      id: payload.id,
      email: payload.email,
      fullName: payload.fullName,
      role: payload.role,
      locale: payload.locale,
    };
  } catch {
    return null;
  }
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SEC,
  };
}

/** Reads and validates the session in a server component or route handler. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const session = verifySessionToken(store.get(SESSION_COOKIE)?.value);
  if (!session) return null;
  // Re-check the account so a disabled user loses access immediately.
  const user = await db.user.findUnique({
    where: { id: session.id },
    select: { id: true, email: true, fullName: true, role: true, locale: true, isActive: true },
  });
  if (!user || !user.isActive) return null;
  return { id: user.id, email: user.email, fullName: user.fullName, role: user.role, locale: user.locale };
}
