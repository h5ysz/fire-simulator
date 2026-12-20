// GCC LAB Fire Simulator — tokenised test links
// =====================================================================
// An administrator picks a published scenario and enters the trainee data,
// then the system mints an unguessable token. The token is the only credential
// used by the public route; no personal data travels in the URL and no trainee
// account is ever created.

import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { nextRefNumber } from "@/lib/api/ref-number";
import { ServiceError, startLinkedAttempt } from "./service";
import { ownsTestLink, testLinkOwnerWhere, type OwnerActor } from "./ownership";
import { loadSimulatorDefaults } from "./settings";
import { getSim3dRoom } from "@/components/sim3d/room-config";
import { normalizeDigits } from "@/lib/utils";

const TOKEN_PATTERN = /^[a-f0-9]{64}$/;
const INTEGRATION_KEY = "integration.apiKey";

export interface TestLinkInput {
  scenarioId: string;
  traineeName: string;
  nationalId: string;
  companyName?: string | null;
  city?: string | null;
  email?: string | null;
  courseName?: string | null;
  mode?: "TRAINING" | "ASSESSMENT";
  expiresAt?: string | Date | null;
}

export interface TestLinkActor {
  id: string;
  fullName: string;
  role?: string;
}

function cleanText(value: unknown, max: number): string {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

/** Strips spaces and dashes; Saudi IDs and residency numbers are numeric. */
export function normalizeNationalId(value: unknown): string {
  const digits = normalizeDigits(String(value ?? "")).replace(/[\s-]/g, "");
  if (!/^\d{4,20}$/.test(digits)) {
    throw new ServiceError(
      "Enter a valid national ID or residency number (digits only).",
      "INVALID_NATIONAL_ID",
      400,
    );
  }
  return digits;
}

export function newToken(): string {
  return randomBytes(32).toString("hex");
}

export async function createTestLink(input: TestLinkInput, actor: TestLinkActor) {
  if (!input?.scenarioId) throw new ServiceError("Choose a scenario", "SCENARIO_REQUIRED", 400);

  const traineeName = cleanText(input.traineeName, 120);
  if (traineeName.length < 2) {
    throw new ServiceError("Enter the trainee's full name", "NAME_REQUIRED", 400);
  }
  const nationalId = normalizeNationalId(input.nationalId);
  const companyName = cleanText(input.companyName, 160) || null;
  const city = cleanText(input.city, 120) || null;
  const email = cleanText(input.email, 254).toLowerCase() || null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ServiceError("Enter a valid email address", "INVALID_EMAIL", 400);
  const courseName = cleanText(input.courseName, 160) || null;

  const scenario = await db.fireScenario.findFirst({
    where: { id: input.scenarioId, deletedAt: null },
    select: { id: true, version: true, status: true, isActive: true },
  });
  if (!scenario) throw new ServiceError("Scenario not found", "NOT_FOUND", 404);
  if (scenario.status !== "PUBLISHED" || !scenario.isActive) {
    throw new ServiceError("Publish the scenario before creating a test link", "NOT_PUBLISHED", 409);
  }

  let expiresAt: Date | null = null;
  if (input.expiresAt) {
    const parsed = new Date(input.expiresAt);
    if (Number.isNaN(parsed.getTime())) {
      throw new ServiceError("Invalid expiry date", "INVALID_EXPIRY", 400);
    }
    if (parsed.getTime() <= Date.now()) {
      throw new ServiceError("Expiry date must be in the future", "INVALID_EXPIRY", 400);
    }
    expiresAt = parsed;
  }

  const refNumber = await nextRefNumber("TEST_LINK");

  const link = await db.simulationTestLink.create({
    data: {
      refNumber,
      token: newToken(),
      scenarioId: scenario.id,
      scenarioVersion: scenario.version,
      traineeName,
      nationalId,
      companyName,
      city,
      email,
      courseName,
      mode: input.mode === "TRAINING" ? "TRAINING" : "ASSESSMENT",
      expiresAt,
      createdBy: actor.id,
    },
  });

  await db.auditLog.create({
    data: {
      userId: actor.id,
      userName: actor.fullName,
      action: "CREATE",
      entity: "TEST_LINK",
      entityId: link.id,
      entityRef: link.refNumber,
      description: `Created test link ${link.refNumber} for ${traineeName}`,
      descriptionAr: `أنشأ رابط اختبار ${link.refNumber} للمتدرب ${traineeName}`,
    },
  });

  return link;
}

export function linkPath(token: string): string {
  return `/t/${token}`;
}

/** Effective status accounts for an elapsed expiry without a cron job. */
export function effectiveStatus(link: { status: string; expiresAt: Date | null }): string {
  if (link.status === "REVOKED") return "REVOKED";
  if (link.status === "COMPLETED") return "COMPLETED";
  if (link.expiresAt && link.expiresAt.getTime() <= Date.now()) return "EXPIRED";
  return link.status;
}

const PUBLIC_SCENARIO_SELECT = {
  id: true,
  refNumber: true,
  code: true,
  title: true,
  titleAr: true,
  description: true,
  descriptionAr: true,
  category: true,
  fireClass: true,
  difficulty: true,
  durationMinutes: true,
  passScore: true,
  scene: true,
  coverImageUrl: true,
  sceneVideoUrl: true,
} as const;

const LINK_INCLUDE = {
  scenario: { select: PUBLIC_SCENARIO_SELECT },
  attempt: {
    select: {
      id: true,
      refNumber: true,
      status: true,
      scorePercent: true,
      passed: true,
      criticalFail: true,
      timedOut: true,
      submittedAt: true,
      answers: true,
    },
  },
} as const;

function assertToken(token: string) {
  if (!TOKEN_PATTERN.test(token)) {
    throw new ServiceError("This test link is not valid", "INVALID_LINK", 404);
  }
}

async function findLinkByToken(token: string) {
  assertToken(token);
  const link = await db.simulationTestLink.findUnique({
    where: { token },
    include: LINK_INCLUDE,
  });
  if (!link) throw new ServiceError("This test link is not valid", "INVALID_LINK", 404);
  return link;
}

/** Landing-page payload: scenario, trainee confirmation data, safe status. */
export async function getPublicLinkView(token: string) {
  const link = await findLinkByToken(token);
  const status = effectiveStatus(link);
  const defaults = await loadSimulatorDefaults();
  return {
    refNumber: link.refNumber,
    status,
    gradingMode: defaults.gradingMode,
    expiresAt: link.expiresAt,
    traineeName: link.traineeName,
    nationalId: link.nationalId,
    companyName: link.companyName,
    courseName: link.courseName,
    mode: link.mode,
    scenario: link.scenario,
    attempt: link.attempt,
  };
}

/**
 * Every public action except reading the finished report goes through here:
 * a revoked or expired link blocks state reads, answers and submission.
 */
export async function authorizePublicLink(token: string) {
  const link = await findLinkByToken(token);
  const status = effectiveStatus(link);
  if (status === "REVOKED") {
    throw new ServiceError("This test link has been revoked", "LINK_REVOKED", 410);
  }
  if (status === "EXPIRED") {
    throw new ServiceError("This test link has expired", "LINK_EXPIRED", 410);
  }
  return link;
}

/** Starts the attempt (or resumes the open one) for a valid link. */
export async function startPublicAttempt(token: string) {
  const link = await authorizePublicLink(token);
  if (link.status === "COMPLETED") {
    // Training mode (3D rooms): retry is open on the same link.
    // Graded mode stays strictly one attempt per link.
    const defaults = await loadSimulatorDefaults();
    const trainingRetry =
      defaults.gradingMode === "training" &&
      Boolean(getSim3dRoom(link.scenario.code)?.implemented);
    if (!trainingRetry) {
      throw new ServiceError("This test is already completed", "LINK_COMPLETED", 409);
    }
  }
  return startLinkedAttempt({
    id: link.id,
    scenarioId: link.scenarioId,
    traineeName: link.traineeName,
    nationalId: link.nationalId,
    companyName: link.companyName,
    courseName: link.courseName,
    mode: link.mode,
    createdBy: link.createdBy,
  });
}

export interface TestLinkListQuery {
  q?: string;
  status?: string;
  scenarioId?: string;
  take?: number;
}

export async function listTestLinks(query: TestLinkListQuery = {}, actor?: OwnerActor) {
  const take = Math.min(200, Math.max(1, query.take ?? 100));
  const where = {
    // Trainers list only their own links (token included); admin sees all.
    ...(actor ? testLinkOwnerWhere(actor) : {}),
    ...(query.status && query.status !== "ALL" ? { status: query.status as never } : {}),
    ...(query.scenarioId ? { scenarioId: query.scenarioId } : {}),
    ...(query.q
      ? {
          OR: [
            { traineeName: { contains: query.q } },
            { nationalId: { contains: query.q } },
            { refNumber: { contains: query.q } },
          ],
        }
      : {}),
  };
  const rows = await db.simulationTestLink.findMany({
    where,
    include: LINK_INCLUDE,
    orderBy: { createdAt: "desc" },
    take,
  });
  return rows.map((row) => ({ ...row, effectiveStatus: effectiveStatus(row) }));
}

export async function revokeTestLink(id: string, actor: TestLinkActor) {
  const link = await db.simulationTestLink.findUnique({ where: { id } });
  if (!link) throw new ServiceError("Test link not found", "NOT_FOUND", 404);
  if (!ownsTestLink(link, { id: actor.id, role: actor.role ?? "ADMIN" })) {
    throw new ServiceError("You cannot access this test link", "FORBIDDEN", 403);
  }
  if (!ownsTestLink(link, { id: actor.id, role: actor.role ?? "ADMIN" })) {
    throw new ServiceError("You cannot access this test link", "FORBIDDEN", 403);
  }
  if (link.status === "REVOKED") return link;
  const updated = await db.simulationTestLink.update({
    where: { id },
    data: { status: "REVOKED" },
  });
  await db.auditLog.create({
    data: {
      userId: actor.id,
      userName: actor.fullName,
      action: "UPDATE",
      entity: "TEST_LINK",
      entityId: link.id,
      entityRef: link.refNumber,
      description: `Revoked test link ${link.refNumber}`,
      descriptionAr: `ألغى رابط الاختبار ${link.refNumber}`,
    },
  });
  return updated;
}

export async function deleteTestLink(id: string, actor: TestLinkActor) {
  const link = await db.simulationTestLink.findUnique({ where: { id } });
  if (!link) throw new ServiceError("Test link not found", "NOT_FOUND", 404);
  if (actor.role !== "ADMIN" && link.createdBy !== actor.id) {
    throw new ServiceError("Test link not found", "NOT_FOUND", 404);
  }
  if (link.attemptId) {
    throw new ServiceError(
      "This link has an attempt. Revoke it instead of deleting it.",
      "LINK_HAS_ATTEMPT",
      409,
    );
  }
  await db.simulationTestLink.delete({ where: { id } });
  await db.auditLog.create({
    data: {
      userId: actor.id,
      userName: actor.fullName,
      action: "DELETE",
      entity: "TEST_LINK",
      entityId: link.id,
      entityRef: link.refNumber,
      description: `Deleted unused test link ${link.refNumber}`,
      descriptionAr: `حذف رابط اختبار غير مستخدم ${link.refNumber}`,
    },
  });
}

// ── External integration key ────────────────────────────────────────────────

export async function getIntegrationKey(): Promise<string> {
  const row = await db.systemSetting.findUnique({ where: { key: INTEGRATION_KEY } });
  if (row?.value) return row.value;
  return rotateIntegrationKey(null);
}

export async function rotateIntegrationKey(userId: string | null): Promise<string> {
  const value = randomBytes(24).toString("hex");
  await db.systemSetting.upsert({
    where: { key: INTEGRATION_KEY },
    create: { key: INTEGRATION_KEY, value, updatedBy: userId },
    update: { value, updatedBy: userId },
  });
  return value;
}

export async function verifyIntegrationKey(candidate: string | null): Promise<boolean> {
  if (!candidate) return false;
  const row = await db.systemSetting.findUnique({ where: { key: INTEGRATION_KEY } });
  if (!row?.value) return false;
  // Constant-time comparison keeps timing attacks impractical.
  const a = Buffer.from(candidate);
  const b = Buffer.from(row.value);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= a[index] ^ b[index];
  return diff === 0;
}

/** Finds a published scenario by code or reference (integration convenience). */
export async function resolveScenarioRef(value: string) {
  const scenario = await db.fireScenario.findFirst({
    where: {
      deletedAt: null,
      status: "PUBLISHED",
      isActive: true,
      OR: [{ code: value }, { refNumber: value }, { id: value }],
    },
    select: { id: true },
  });
  return scenario?.id ?? null;
}
