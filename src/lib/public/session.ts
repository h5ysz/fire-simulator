import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { ServiceError } from "@/lib/simulations/service";
import { cleanPublicSession, type PublicSessionInput } from "./validation";

/**
 * Public trainee session — deliberately NOT a user account.
 * The random token lives only in an httpOnly cookie. No personal data is ever
 * placed in a URL or a query string.
 */
export const PUBLIC_COOKIE = "fs_public";
const MAX_AGE_SEC = 8 * 60 * 60;

export type { PublicSessionInput } from "./validation";

export type PublicSession = {
  id: string;
  token: string;
  traineeName: string;
  nationalId: string;
  companyName: string | null;
  city: string | null;
  email: string | null;
  courseName: string | null;
  examNo: string | null;
  trainerId: string | null;
  course: string | null;
  courseSessionId: string | null;
  expiresAt: Date | null;
};

export function publicCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SEC,
  };
}

export async function createPublicSession(
  input: PublicSessionInput,
  trainerId: string | null = null,
  course: string | null = null,
  courseSessionId: string | null = null,
): Promise<PublicSession> {
  const data = cleanPublicSession(input);
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + MAX_AGE_SEC * 1000);
  const row = await db.publicTraineeSession.create({
    data: { ...data, token, expiresAt, trainerId, course, courseSessionId },
  });
  const store = await cookies();
  store.set(PUBLIC_COOKIE, token, publicCookieOptions());
  return row;
}

export async function getPublicSession(): Promise<PublicSession | null> {
  const store = await cookies();
  const token = store.get(PUBLIC_COOKIE)?.value;
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;

  const row = await db.publicTraineeSession.findUnique({ where: { token } });
  if (!row || (row.expiresAt && row.expiresAt.getTime() < Date.now())) return null;

  // Refresh the activity stamp at most once a minute.
  if (Date.now() - row.lastSeenAt.getTime() > 60_000) {
    await db.publicTraineeSession.update({ where: { id: row.id }, data: { lastSeenAt: new Date() } });
  }
  return row;
}

export async function requirePublicSession(): Promise<PublicSession> {
  const session = await getPublicSession();
  if (!session) throw new ServiceError("Register your details first", "SESSION_REQUIRED", 401);
  return session;
}

export async function clearPublicSession(): Promise<void> {
  const store = await cookies();
  store.delete(PUBLIC_COOKIE);
}
