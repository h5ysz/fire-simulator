import { NextResponse } from "next/server";
import { getSessionUser, type SessionUser } from "@/lib/auth/session";
import { can, type Action } from "@/lib/auth/rbac";
import { ServiceError } from "@/lib/simulations/service";

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ success: true, data }, init);
}

export function fail(message: string, status = 400, code = "BAD_REQUEST") {
  return NextResponse.json({ success: false, error: message, code }, { status });
}

export async function currentUser(): Promise<SessionUser | null> {
  return getSessionUser();
}

/** Returns the user or a ready-made 401 response. */
export async function requireUser(): Promise<{ user: SessionUser } | { response: NextResponse }> {
  const user = await getSessionUser();
  if (!user) return { response: fail("Sign in required", 401, "UNAUTHENTICATED") };
  return { user };
}

export async function requireAction(
  action: Action,
): Promise<{ user: SessionUser } | { response: NextResponse }> {
  const result = await requireUser();
  if ("response" in result) return result;
  if (!can(result.user.role, action)) {
    return { response: fail("You do not have permission for this action", 403, "FORBIDDEN") };
  }
  return result;
}

/** Wraps a handler so thrown ServiceErrors become JSON responses. */
export async function handle(fn: () => Promise<NextResponse>): Promise<NextResponse> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof ServiceError) return fail(error.message, error.status, error.code);
    console.error("[api]", error);
    const message = error instanceof Error ? error.message : "Unexpected error";
    return fail(message, 500, "INTERNAL");
  }
}

export function pageParams(url: string) {
  const params = new URL(url).searchParams;
  const page = Math.max(1, Number(params.get("page") ?? 1) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(params.get("pageSize") ?? 50) || 50));
  return { page, pageSize, skip: (page - 1) * pageSize };
}
