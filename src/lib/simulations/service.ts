// GCC LAB Fire Simulator — attempt service
// =====================================================================
// Everything the runner needs, executed server-side only:
//   start → state → decide/advance → finalise → result.
//
// Correct answers, critical flags and branch targets live in the frozen
// snapshot on the attempt row. They are never sent to the client before the
// attempt is finished (and even then only as review material).

import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { nextRefNumber } from "@/lib/api/ref-number";
import { gradeResponses, scoreQuestion, COMPETENCY_BY_TYPE, type Grade } from "./grading";
import { resolveNextStageKey } from "./branching";
import { safeJsonArray, safeJsonObject } from "./scenario";
import {
  buildSim3dResult,
  buildSim3dStartMarker,
  decideSim3dStartClaim,
  finishedAttemptsBlockNewAttempt,
  readSim3dStartClaim,
  SIM3D_UNCLAIMED_ANSWERS,
  validateSim3dSubmission,
  Sim3dValidationError,
} from "./sim3d-submit";
import { getSim3dRoom } from "@/components/sim3d/room-config";
import { isAdmin, ownsAttempt } from "./ownership";
import { trainerAttribution, trainerOwnerId } from "./trainer-attribution";
import { loadSimulatorDefaults } from "./settings";
import { ensureDrivingRoom } from "./driving-room-repair";
import { getOpenCourseSession } from "./course-session";
import { gradeForPercent, passedForFinalScore, gradeForFinalScore, readWithdrawnStatus, resultStatusFor } from "./grading";
import {
  buildPendingQuestionsAnswers,
  getSim3dQuestions,
  gradeSim3dQuestions,
  missingSim3dQuestionAnswers,
  publicSim3dQuestions,
  readPendingQuestions,
  resolveSim3dFinalOutcome,
  selectRandomSim3dQuestions,
  sim3dQuestionsShown,
  sim3dTrainingRetryAllowed,
  type Sim3dGradingMode,
} from "./sim3d-questions";

export class ServiceError extends Error {
  status: number;
  code: string;
  constructor(message: string, code: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export const FULL_INCLUDE = {
  media: { orderBy: { order: "asc" } },
  stages: {
    orderBy: { order: "asc" },
    include: {
      media: true,
      audio: true,
      questions: {
        orderBy: { order: "asc" },
        include: { answers: { orderBy: { order: "asc" }, include: { outcomeMedia: true } } },
      },
    },
  },
} satisfies Prisma.FireScenarioInclude;

export type FullScenario = Prisma.FireScenarioGetPayload<{ include: typeof FULL_INCLUDE }>;

interface SnapshotMedia { url: string; type: string; alt: string | null; altAr: string | null; }

interface SnapshotAnswer {
  id: string;
  text: string;
  textAr: string;
  order: number;
  isCorrect: boolean;
  scoreDelta: number;
  isCritical: boolean;
  isUnsafe: boolean;
  nextStageKey: string | null;
  outcomeMedia: SnapshotMedia | null;
  consequence: string | null;
  consequenceAr: string | null;
}

interface SnapshotQuestion {
  id: string;
  type: string;
  text: string;
  textAr: string;
  points: number;
  order: number;
  explanation: string | null;
  explanationAr: string | null;
  answers: SnapshotAnswer[];
}

interface SnapshotStage {
  id: string;
  key: string;
  order: number;
  title: string;
  titleAr: string;
  narrative: string;
  narrativeAr: string;
  isDecision: boolean;
  atmosphere: string | null;
  nextStageKey: string | null;
  media: SnapshotMedia | null;
  audio: SnapshotMedia | null;
  questions: SnapshotQuestion[];
}

interface Snapshot {
  scenario: {
    id: string;
    refNumber: string;
    code: string;
    title: string;
    titleAr: string;
    description: string | null;
    descriptionAr: string | null;
    scene: string | null;
    coverImageUrl: string | null;
    sceneVideoUrl: string | null;
    category: string;
    difficulty: string;
    passScore: number;
    durationMinutes: number;
    version: number;
  };
  preview: boolean;
  stages: SnapshotStage[];
}

interface StoredDecision {
  stageKey: string;
  questionId: string;
  answerIds: string[];
  correct: boolean;
  score: number;
  maxPoints: number;
  isCritical: boolean;
  at: string;
}

function toSnapshot(scenario: FullScenario, preview: boolean): Snapshot {
  const simRoom = getSim3dRoom(scenario.code);
  return {
    scenario: {
      id: scenario.id,
      refNumber: scenario.refNumber,
      code: scenario.code,
      title: scenario.title,
      titleAr: scenario.titleAr,
      description: scenario.description,
      descriptionAr: scenario.descriptionAr,
      scene: scenario.scene,
      coverImageUrl: scenario.coverImageUrl,
      sceneVideoUrl: scenario.sceneVideoUrl,
      category: scenario.category,
      difficulty: scenario.difficulty,
      // Implemented 3D rooms: binding pass mark is combined 70 and
      // duration is the mission duration, whatever legacy row values say.
      passScore: simRoom?.implemented ? 70 : scenario.passScore,
      durationMinutes: simRoom?.implemented
        ? Math.round(simRoom.scenarioSeconds / 60)
        : scenario.durationMinutes,
      version: scenario.version,
    },
    preview,
    stages: scenario.stages.map((stage) => ({
      id: stage.id,
      key: stage.key,
      order: stage.order,
      title: stage.title,
      titleAr: stage.titleAr,
      narrative: stage.narrative,
      narrativeAr: stage.narrativeAr,
      isDecision: stage.isDecision && stage.questions.some((q) => q.isActive),
      atmosphere: stage.atmosphere,
      nextStageKey: stage.nextStageKey,
      media: stage.media
        ? { url: stage.media.url, type: stage.media.type, alt: stage.media.alt, altAr: stage.media.altAr }
        : null,
      audio: stage.audio
        ? { url: stage.audio.url, type: stage.audio.type, alt: stage.audio.alt, altAr: stage.audio.altAr }
        : null,
      questions: stage.questions
        .filter((q) => q.isActive)
        .map((question) => ({
          id: question.id,
          type: question.type,
          text: question.text,
          textAr: question.textAr,
          points: question.points,
          order: question.order,
          explanation: question.explanation,
          explanationAr: question.explanationAr,
          answers: question.answers.map((answer) => ({
            id: answer.id,
            text: answer.text,
            textAr: answer.textAr,
            order: answer.order,
            isCorrect: answer.isCorrect,
            scoreDelta: answer.scoreDelta,
            isCritical: answer.isCritical,
            isUnsafe: answer.isUnsafe,
            nextStageKey: answer.nextStageKey,
            outcomeMedia: answer.outcomeMedia
              ? { url: answer.outcomeMedia.url, type: answer.outcomeMedia.type, alt: answer.outcomeMedia.alt, altAr: answer.outcomeMedia.altAr }
              : null,
            consequence: answer.consequence,
            consequenceAr: answer.consequenceAr,
          })),
        })),
    })),
  };
}

/**
 * Attempt wall-clock deadline. Implemented 3D rooms run a fixed-length
 * scenario (kitchen: 180s), so their window is the scenario time plus
 * reading/submit grace — not the legacy question-flow durationMinutes.
 * Provisional only: the entry card is free, so the real mission
 * clock (startedAt + deadline) is set when the trainee presses
 * «بدء الاختبار / Start test» and the start is claimed. After that
 * claim the deadline never resets (refresh = already started).
 */
export const SIM3D_DEADLINE_GRACE_SECONDS = 120;

function attemptDeadline(scenario: { code: string; durationMinutes: number }): Date {
  const room = getSim3dRoom(scenario.code);
  if (room?.implemented) {
    return new Date(Date.now() + (room.scenarioSeconds + SIM3D_DEADLINE_GRACE_SECONDS) * 1000);
  }
  return new Date(Date.now() + scenario.durationMinutes * 60_000);
}

/**
 * Global grading context for a scenario. Training mode (no grade,
 * retry open) applies to the implemented 3D rooms; legacy decision
 * scenarios keep their existing graded behaviour untouched.
 */
async function gradingContext(scenarioCode: string) {
  const defaults = await loadSimulatorDefaults();
  const implemented = Boolean(getSim3dRoom(scenarioCode)?.implemented);
  return {
    defaults,
    implemented,
    training: defaults.gradingMode === "training" && implemented,
  };
}

function readSnapshot(attempt: { snapshot: string | null }): Snapshot {
  const snapshot = safeJsonObject<Snapshot | null>(attempt.snapshot, null);
  if (!snapshot || !Array.isArray(snapshot.stages) || snapshot.stages.length === 0) {
    throw new ServiceError("Attempt snapshot is missing or unreadable", "SNAPSHOT_MISSING", 409);
  }
  const simRoom = getSim3dRoom(snapshot.scenario.code);
  if (simRoom?.implemented) {
    snapshot.scenario.passScore = 70;
    snapshot.scenario.durationMinutes = Math.round(simRoom.scenarioSeconds / 60);
  }
  return snapshot;
}

export function stageIndex(snapshot: Snapshot, key: string | null): number {
  if (!key) return -1;
  return snapshot.stages.findIndex((stage) => stage.key === key);
}

export function visibleStage(stage: SnapshotStage | undefined, includeAnswers: boolean) {
  if (!stage) return null;
  return {
    key: stage.key,
    title: stage.title,
    titleAr: stage.titleAr,
    narrative: stage.narrative,
    narrativeAr: stage.narrativeAr,
    isDecision: stage.isDecision,
    atmosphere: stage.atmosphere,
    media: stage.media,
    audio: stage.audio,
    questions: stage.questions.map((question) => ({
      id: question.id,
      type: question.type,
      text: question.text,
      textAr: question.textAr,
      points: question.points,
      answers: question.answers.map((answer) => ({
        id: answer.id,
        text: answer.text,
        textAr: answer.textAr,
        order: answer.order,
        // Only review mode (finished attempt) reveals the flags.
        ...(includeAnswers
          ? {
              isCorrect: answer.isCorrect,
              isCritical: answer.isCritical,
              isUnsafe: answer.isUnsafe,
              consequence: answer.consequence,
              consequenceAr: answer.consequenceAr,
            }
          : {}),
      })),
    })),
  };
}

async function resolveTrainee(user: { id: string; email: string; fullName: string; role: string }) {
  if (user.role !== "TRAINEE") return null;
  const existing = await db.trainee.findFirst({ where: { email: user.email } });
  if (existing) return existing;
  const company = await db.company.findFirst({ where: { isActive: true }, orderBy: { createdAt: "asc" } });
  return db.trainee.create({
    data: {
      employeeId: `EMP-${user.id.slice(0, 6).toUpperCase()}`,
      fullName: user.fullName,
      email: user.email,
      companyId: company?.id ?? null,
    },
  });
}

export async function startAttempt(params: {
  scenarioId: string;
  user: { id: string; email: string; fullName: string; role: string };
  preview?: boolean;
  mode?: "TRAINING" | "ASSESSMENT";
  assignmentId?: string | null;
}) {
  const scenario = await db.fireScenario.findFirst({
    where: { id: params.scenarioId, deletedAt: null },
    include: FULL_INCLUDE,
  });
  if (!scenario) throw new ServiceError("Scenario not found", "NOT_FOUND", 404);

  const preview = Boolean(params.preview);
  const staff = params.user.role !== "TRAINEE";
  if (preview && !staff) throw new ServiceError("Preview is restricted to staff", "FORBIDDEN", 403);
  if (!preview && (scenario.status !== "PUBLISHED" || !scenario.isActive)) {
    throw new ServiceError("This scenario is not published", "NOT_PUBLISHED", 409);
  }

  const trainee = await resolveTrainee(params.user);

  // Bind the attempt to its assignment so it is attributed to the assigning
  // trainer (isolation), never merely to the trainee's name. An explicit
  // assignmentId must belong to this trainee / assigning trainer; otherwise
  // an open assignment for this trainee+scenario is bound automatically.
  let assignmentId: string | null = null;
  if (params.assignmentId) {
    const assignment = await db.simulationAssignment.findUnique({
      where: { id: params.assignmentId },
    });
    const belongs =
      assignment &&
      assignment.scenarioId === scenario.id &&
      (isAdmin(params.user) ||
        assignment.assignedBy === params.user.id ||
        (trainee && assignment.traineeId === trainee.id));
    if (!belongs) {
      throw new ServiceError("Assignment not found", "NOT_FOUND", 404);
    }
    assignmentId = assignment.id;
  } else if (trainee && !preview) {
    const openAssignment = await db.simulationAssignment.findFirst({
      where: {
        scenarioId: scenario.id,
        traineeId: trainee.id,
        status: { in: ["ASSIGNED", "IN_PROGRESS"] },
      },
      orderBy: { createdAt: "desc" },
    });
    assignmentId = openAssignment?.id ?? null;
  }

  // Resume an open attempt instead of burning another try.
  const open = await db.simulationAttempt.findFirst({
    where: {
      scenarioId: scenario.id,
      status: "IN_PROGRESS",
      isPreview: preview,
      ...(trainee ? { traineeId: trainee.id } : { createdBy: params.user.id }),
    },
    orderBy: { createdAt: "desc" },
  });
  if (open) {
    const snapshot = readSnapshot(open);
    return { attempt: open, snapshot, resumed: true };
  }

  // Training mode (3D rooms): retry is open — no attempt limit or
  // cooldown — and finished training runs never count against the
  // graded attempt limit when the mode switches back.
  const grading = preview ? null : await gradingContext(scenario.code);
  let previousCount = 0;
  if (!preview) {
    const previous = await db.simulationAttempt.findMany({
      where: {
        scenarioId: scenario.id,
        isPreview: false,
        ...(trainee ? { traineeId: trainee.id } : { createdBy: params.user.id }),
        status: { in: ["SUBMITTED", "GRADED", "ABANDONED"] },
      },
      orderBy: { submittedAt: "desc" },
      include: { result: { select: { grade: true } } },
    });
    previousCount = previous.length;
    const gradedPrevious = previous.filter((row) => row.result?.grade !== "TRAINING");
    const attemptLimit = grading?.implemented ? 1 : scenario.maxAttempts;
    if (!grading?.training && gradedPrevious.length >= attemptLimit) {
      throw new ServiceError(
        `Attempt limit reached (${attemptLimit})`,
        "ATTEMPT_LIMIT",
        409,
      );
    }
    const last = gradedPrevious[0];
    if (!grading?.training && last?.submittedAt && scenario.retakeCooldownHours > 0) {
      const readyAt = last.submittedAt.getTime() + scenario.retakeCooldownHours * 3_600_000;
      if (Date.now() < readyAt) {
        throw new ServiceError(
          `Retake available after ${new Date(readyAt).toISOString()}`,
          "COOLDOWN",
          409,
        );
      }
    }
  }

  const snapshot = toSnapshot(scenario, preview);
  const firstStage = snapshot.stages[0];
  const deadline = attemptDeadline(scenario);
  const refNumber = await nextRefNumber("SIMULATION_ATTEMPT");

  const attempt = await db.simulationAttempt.create({
    data: {
      refNumber,
      scenarioId: scenario.id,
      scenarioVersion: scenario.version,
      assignmentId,
      traineeId: trainee?.id ?? null,
      companyId: trainee?.companyId ?? null,
      traineeName: trainee?.fullName ?? params.user.fullName,
      employeeId: trainee?.employeeId ?? null,
      companyName: trainee?.companyId
        ? (await db.company.findUnique({ where: { id: trainee.companyId } }))?.name ?? null
        : null,
      courseName: scenario.code === "DEFENSIVE_DRIVING" ? "Defensive Driving" : "Fire safety practical",
      mode: grading?.training ? "TRAINING" : params.mode ?? "ASSESSMENT",
      status: "IN_PROGRESS",
      attemptNumber: grading?.training ? previousCount + 1 : 1,
      maxAttempts: grading?.implemented ? 1 : scenario.maxAttempts,
      currentStageKey: firstStage.key,
      stagePath: JSON.stringify([firstStage.key]),
      snapshot: JSON.stringify(snapshot),
      startedAt: new Date(),
      deadline,
      createdBy: params.user.id,
      isPreview: preview,
    },
  });

  if (assignmentId) {
    await db.simulationAssignment.updateMany({
      where: { id: assignmentId, status: "ASSIGNED" },
      data: { status: "IN_PROGRESS" },
    });
  }

  return { attempt, snapshot, resumed: false };
}

/**
 * Starts (or resumes) the single attempt attached to a tokenised test link.
 * The caller has already validated the token; this function only deals with
 * the attempt lifecycle so the public and admin paths share one engine.
 */
export async function startLinkedAttempt(link: {
  id: string;
  scenarioId: string;
  traineeName: string;
  nationalId: string;
  companyName: string | null;
  city?: string | null;
  email?: string | null;
  courseName: string | null;
  mode: "TRAINING" | "ASSESSMENT";
  createdBy: string | null;
}) {
  const scenario = await db.fireScenario.findFirst({
    where: { id: link.scenarioId, deletedAt: null },
    include: FULL_INCLUDE,
  });
  if (!scenario) throw new ServiceError("Scenario not found", "NOT_FOUND", 404);

  const grading = await gradingContext(scenario.code);

  // The attempt currently attached to the link, if any. In graded
  // mode it is the one and only attempt. In training mode (3D rooms)
  // a finished attempt may be retried: a fresh attempt replaces it
  // on the link, and the finished training record stays in results
  // under its original owner.
  let previousAttempt: { id: string; status: string; attemptNumber: number } | null = null;
  if (link.id) {
    const open = await db.simulationTestLink.findUnique({ where: { id: link.id } });
    if (open?.attemptId) {
      const existing = await db.simulationAttempt.findUnique({ where: { id: open.attemptId } });
      if (existing) {
        const retry = sim3dTrainingRetryAllowed({
          gradingMode: grading.defaults.gradingMode,
          implemented: grading.implemented,
          attemptStatus: existing.status,
        });
        if (!retry) return { attempt: existing, resumed: true };
        previousAttempt = existing;
      }
    }
  }

  // Cross-channel one-attempt (vice versa): a finished barcode
  // (/simulate) attempt for the same room + identity blocks a fresh
  // token attempt. Training runs never count. The attempt already
  // attached to THIS link was returned above, so anything found here
  // came through the other channel (or an older link).
  if (!grading.training && link.nationalId) {
    const finishedElsewhere = await db.simulationAttempt.findMany({
      where: {
        scenarioId: scenario.id,
        isPublic: true,
        isPreview: false,
        nationalId: link.nationalId,
        status: { in: ["SUBMITTED", "GRADED", "ABANDONED"] },
      },
      include: { result: { select: { grade: true } } },
    });
    if (finishedAttemptsBlockNewAttempt(finishedElsewhere, { training: grading.training })) {
      throw new ServiceError("Attempt limit reached (1)", "ATTEMPT_LIMIT", 409);
    }
  }

  const snapshot = toSnapshot(scenario, false);
  const firstStage = snapshot.stages[0];
  const deadline = attemptDeadline(scenario);
  const refNumber = await nextRefNumber("SIMULATION_ATTEMPT");

  const attempt = await db.simulationAttempt.create({
    data: {
      refNumber,
      scenarioId: scenario.id,
      scenarioVersion: scenario.version,
      traineeName: link.traineeName,
      nationalId: link.nationalId,
      companyName: link.companyName,
      city: link.city ?? null,
      email: link.email ?? null,
      courseName: link.courseName ?? "Fire safety practical",
      mode: grading.training ? "TRAINING" : link.mode,
      status: "IN_PROGRESS",
      attemptNumber: previousAttempt ? previousAttempt.attemptNumber + 1 : 1,
      maxAttempts: 1,
      currentStageKey: firstStage.key,
      stagePath: JSON.stringify([firstStage.key]),
      snapshot: JSON.stringify(snapshot),
      startedAt: new Date(),
      deadline,
      createdBy: link.createdBy,
      isPreview: false,
      isPublic: true,
    },
  });

  // Claim the link atomically. If another request created an attempt in the
  // same millisecond (or won the training-retry race), discard ours and
  // return the winning one.
  const claimed = await db.simulationTestLink.updateMany({
    where: { id: link.id, attemptId: previousAttempt?.id ?? null },
    data: { attemptId: attempt.id, status: "STARTED" },
  });
  if (claimed.count === 0) {
    await db.simulationAttempt.delete({ where: { id: attempt.id } });
    const fresh = await db.simulationTestLink.findUnique({ where: { id: link.id } });
    if (fresh?.attemptId) {
      const existing = await db.simulationAttempt.findUnique({ where: { id: fresh.attemptId } });
      if (existing) return { attempt: existing, resumed: true };
    }
    throw new ServiceError("This test link was already used", "LINK_USED", 409);
  }

  return { attempt, snapshot, resumed: false };
}

/**
 * Public catalogue: only rooms the administrator has explicitly opened, and
 * only published scenarios inside them. No stage, answer or grading data is
 * exposed here.
 */
export async function listPublicRooms() {
  await ensureDrivingRoom();
  const rooms = await db.simulationRoom.findMany({
    where: { isOpen: true },
    orderBy: { refNumber: "asc" },
    include: {
      scenarios: {
        where: { status: "PUBLISHED", isActive: true, deletedAt: null },
        orderBy: { refNumber: "asc" },
        select: {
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
          coverImageUrl: true,
          scene: true,
          _count: { select: { stages: true } },
        },
      },
    },
  });
  return rooms
    .filter((room) => room.scenarios.length > 0)
    .map((room) => ({
      id: room.id,
      refNumber: room.refNumber,
      code: room.code,
      name: room.name,
      nameAr: room.nameAr,
      description: room.description,
      descriptionAr: room.descriptionAr,
      coverImageUrl: room.coverImageUrl,
      openedAt: room.openedAt?.toISOString() ?? null,
      scenarios: room.scenarios.map((scenario) => {
        const simRoom = getSim3dRoom(scenario.code);
        return {
          ...scenario,
          // Trainee sees the real mission duration, not legacy
          // question-flow minutes stored on the scenario row.
          durationMinutes:
            simRoom?.implemented ? Math.round(simRoom.scenarioSeconds / 60) : scenario.durationMinutes,
          stageCount: scenario._count.stages,
          _count: undefined,
        };
      }),
    }));
}

/** Starts (or resumes) an attempt from the fixed public /simulate entry. */
export async function startPublicRoomAttempt(params: {
  session: {
    id: string;
    traineeName: string;
    nationalId: string;
    companyName: string | null;
    city?: string | null;
    email?: string | null;
    courseName: string | null;
    examNo: string | null;
    trainerId?: string | null;
    course?: string | null;
    courseSessionId?: string | null;
  };
  roomId: string;
  scenarioId?: string | null;
}) {
  const room = await db.simulationRoom.findFirst({
    where: { id: params.roomId, isOpen: true },
    select: { id: true, code: true },
  });
  if (!room) throw new ServiceError("This simulation room is closed", "ROOM_CLOSED", 403);

  const scenario = await db.fireScenario.findFirst({
    where: {
      roomId: room.id,
      status: "PUBLISHED",
      isActive: true,
      deletedAt: null,
      ...(params.scenarioId ? { id: params.scenarioId } : {}),
    },
    include: FULL_INCLUDE,
    orderBy: { refNumber: "asc" },
  });
  if (!scenario) throw new ServiceError("No published scenario in this room", "NOT_FOUND", 404);
  // Exact sitting tag: kept from registration; if the trainee registered
  // just before the trainer opened the session, adopt the now-open one
  // when its course matches this room.
  let courseSessionId = params.session.courseSessionId ?? null;
  if (!courseSessionId && params.session.trainerId) {
    const openSession = await getOpenCourseSession(params.session.trainerId).catch(() => null);
    const scenarioCourse = scenario.code === "DEFENSIVE_DRIVING" ? "DRIVING" : "FIRE";
    if (openSession && openSession.course === scenarioCourse) courseSessionId = openSession.id;
  }
  // Course-targeted QR is enforced at start, not only filtered in list.
  if (params.session.course === "DRIVING" && scenario.code !== "DEFENSIVE_DRIVING") {
    throw new ServiceError("This entry is for Defensive Driving only", "COURSE_MISMATCH", 403);
  }
  if (params.session.course === "FIRE" && scenario.code === "DEFENSIVE_DRIVING") {
    throw new ServiceError("This entry is for Fire Safety only", "COURSE_MISMATCH", 403);
  }

  const open = await db.simulationAttempt.findFirst({
    where: {
      scenarioId: scenario.id,
      publicSessionId: params.session.id,
      status: "IN_PROGRESS",
      isPublic: true,
    },
    orderBy: { createdAt: "desc" },
  });
  if (open) return { attempt: open, room, resumed: true };
  // Same identity with an open attempt in another session (re-register
  // orphan) cannot start a second graded attempt.
  const openOther = await db.simulationAttempt.findFirst({
    where: {
      scenarioId: scenario.id,
      isPublic: true,
      nationalId: params.session.nationalId,
      status: "IN_PROGRESS",
    },
    select: { id: true },
  });
  const gradingForOpen = await gradingContext(scenario.code);
  if (openOther && !gradingForOpen.training) {
    throw new ServiceError("An attempt is already in progress for this ID", "ATTEMPT_IN_PROGRESS", 409);
  }

  // Attempt policy is tied to the public session identity, never to the
  // optional administrator-only token links. Training mode (3D rooms)
  // leaves retry open, and training runs never count against the
  // graded attempt limit.
  const grading = await gradingContext(scenario.code);
  // Cross-channel one-attempt: a finished TOKEN-link attempt (which
  // has no publicSessionId) blocks a barcode attempt for the same
  // room + identity, and vice versa (see startLinkedAttempt).
  const previous = await db.simulationAttempt.findMany({
    where: {
      scenarioId: scenario.id,
      isPublic: true,
      isPreview: false,
      nationalId: params.session.nationalId,
      status: { in: ["SUBMITTED", "GRADED", "ABANDONED"] },
    },
    orderBy: { submittedAt: "desc" },
    include: { result: { select: { grade: true } } },
  });
  const gradedPrevious = previous.filter((row) => row.result?.grade !== "TRAINING");
  const attemptLimit = grading.implemented ? 1 : scenario.maxAttempts;
  if (finishedAttemptsBlockNewAttempt(previous, { training: grading.training, limit: attemptLimit })) {
    throw new ServiceError(`Attempt limit reached (${attemptLimit})`, "ATTEMPT_LIMIT", 409);
  }
  const last = gradedPrevious[0];
  if (!grading.training && last?.submittedAt && scenario.retakeCooldownHours > 0) {
    const readyAt = last.submittedAt.getTime() + scenario.retakeCooldownHours * 3_600_000;
    if (Date.now() < readyAt) {
      throw new ServiceError(`Retake available after ${new Date(readyAt).toISOString()}`, "COOLDOWN", 409);
    }
  }

  const snapshot = toSnapshot(scenario, false);
  const firstStage = snapshot.stages[0];
  const attempt = await db.simulationAttempt.create({
    data: {
      refNumber: await nextRefNumber("SIMULATION_ATTEMPT"),
      scenarioId: scenario.id,
      scenarioVersion: scenario.version,
      roomId: room.id,
      publicSessionId: params.session.id,
      courseSessionId,
      traineeName: params.session.traineeName,
      nationalId: params.session.nationalId,
      companyName: params.session.companyName,
      city: params.session.city ?? null,
      email: params.session.email ?? null,
      courseName: params.session.courseName ?? (scenario.code === "DEFENSIVE_DRIVING" ? "Defensive Driving" : "Fire safety practical"),
      examNo: params.session.examNo,
      mode: grading.training ? "TRAINING" : "ASSESSMENT",
      status: "IN_PROGRESS",
      attemptNumber: grading.training ? previous.length + 1 : 1,
      maxAttempts: grading.implemented ? 1 : scenario.maxAttempts,
      currentStageKey: firstStage.key,
      stagePath: JSON.stringify([firstStage.key]),
      snapshot: JSON.stringify(snapshot),
      startedAt: new Date(),
      deadline: attemptDeadline(scenario),
      isPreview: false,
      isPublic: true,
      // QR attribution: the trainer whose entry code was scanned owns
      // this attempt (results/report/export/trainer isolation follow).
      createdBy: params.session.trainerId ?? null,
    },
  });
  return { attempt, room, resumed: false };
}

/** Owns-and-room check for every public /simulate API and page. */
export async function authorizePublicAttempt(
  attemptId: string,
  session: { id: string },
) {
  const attempt = await db.simulationAttempt.findUnique({
    where: { id: attemptId },
    include: { room: { select: { id: true, code: true, isOpen: true } } },
  });
  if (!attempt || !attempt.isPublic || attempt.publicSessionId !== session.id) {
    throw new ServiceError("You cannot access this attempt", "FORBIDDEN", 403);
  }
  if (attempt.room && !attempt.room.isOpen && attempt.status === "ASSIGNED") {
    throw new ServiceError("This simulation room is closed", "ROOM_CLOSED", 403);
  }
  return attempt;
}

async function finalizeAttempt(
  attemptId: string,
  options: { timedOut?: boolean } = {},
) {
  const attempt = await db.simulationAttempt.findUnique({ where: { id: attemptId } });
  if (!attempt) throw new ServiceError("Attempt not found", "NOT_FOUND", 404);
  if (attempt.status === "SUBMITTED" || attempt.status === "GRADED") {
    await db.simulationTestLink.updateMany({
      where: { attemptId: attempt.id, status: { not: "COMPLETED" } },
      data: { status: "COMPLETED" },
    });
    return db.simulationResult.findUnique({ where: { attemptId } });
  }
  const snapshot = readSnapshot(attempt);
  const decisions = safeJsonArray<StoredDecision>(attempt.answers, []);
  const outcome = gradeResponses(
    decisions.map((decision) => ({
      score: decision.score,
      maxPoints: decision.maxPoints,
      isCritical: decision.isCritical,
    })),
    {
      passScore: snapshot.scenario.passScore,
      criticalFailEnabled: true,
      timedOut: options.timedOut,
    },
  );

  // Competency summary: one bucket per question type.
  const buckets = new Map<string, { correct: number; total: number }>();
  for (const decision of decisions) {
    const question = snapshot.stages
      .flatMap((stage) => stage.questions)
      .find((candidate) => candidate.id === decision.questionId);
    const key = question?.type ?? "DECISION";
    const bucket = buckets.get(key) ?? { correct: 0, total: 0 };
    bucket.total += 1;
    if (decision.correct) bucket.correct += 1;
    buckets.set(key, bucket);
  }
  const competencies = [...buckets.entries()].map(([type, value]) => ({
    type,
    ...(COMPETENCY_BY_TYPE[type] ?? { en: type, ar: type }),
    ...value,
  }));

  const strengths = decisions
    .filter((decision) => decision.correct)
    .map((decision) => {
      const stage = snapshot.stages.find((candidate) => candidate.key === decision.stageKey);
      return { en: stage?.title ?? decision.stageKey, ar: stage?.titleAr ?? decision.stageKey };
    });
  const weaknesses = decisions
    .filter((decision) => !decision.correct)
    .map((decision) => {
      const stage = snapshot.stages.find((candidate) => candidate.key === decision.stageKey);
      return { en: stage?.title ?? decision.stageKey, ar: stage?.titleAr ?? decision.stageKey };
    });

  const completedStages = new Set(decisions.map((decision) => decision.stageKey)).size;
  const durationSec = attempt.startedAt
    ? Math.max(0, Math.round((Date.now() - attempt.startedAt.getTime()) / 1000))
    : null;

  const result = await db.$transaction(async (tx) => {
    const created = await tx.simulationResult.create({
      data: {
        attemptId: attempt.id,
        scorePercent: outcome.scorePercent,
        passed: outcome.passed,
        grade: outcome.grade satisfies Grade,
        criticalFail: outcome.criticalFail,
        criticalErrors: JSON.stringify(
          decisions.filter((decision) => decision.isCritical).map((decision) => decision.stageKey),
        ),
        competencies: JSON.stringify(competencies),
        strengths: JSON.stringify(strengths),
        weaknesses: JSON.stringify(weaknesses),
      },
    });
    await tx.simulationAttempt.update({
      where: { id: attempt.id },
      data: {
        status: "SUBMITTED",
        score: outcome.rawScore,
        maxScore: outcome.maxScore,
        scorePercent: outcome.scorePercent,
        passed: outcome.passed,
        criticalFail: outcome.criticalFail,
        submittedAt: new Date(),
        durationSec,
        timedOut: Boolean(options.timedOut),
        currentStageKey: null,
      },
    });
    await tx.simulationTestLink.updateMany({
      where: { attemptId: attempt.id },
      data: { status: "COMPLETED" },
    });
    return created;
  });

  return result;
}

export interface AttemptStateOptions {
  /** Include correctness flags (only for finished attempts / training review). */
  review?: boolean;
}

export async function getAttemptState(attemptId: string, options: AttemptStateOptions = {}) {
  let attempt = await db.simulationAttempt.findUnique({ where: { id: attemptId } });
  if (!attempt) throw new ServiceError("Attempt not found", "NOT_FOUND", 404);

  // Deadline enforcement: an unattended legacy attempt is closed as
  // timed out. Implemented 3D attempts (incl. pending questions) are
  // NEVER closed by the legacy decision grader — refreshing during
  // questions after the simulator deadline returns the same questions.
  const snapshotForDeadline = readSnapshot(attempt);
  const implemented3d = Boolean(getSim3dRoom(snapshotForDeadline.scenario.code)?.implemented);
  if (!implemented3d && !readPendingQuestions(attempt.answers) && attempt.status === "IN_PROGRESS" && attempt.deadline && Date.now() > attempt.deadline.getTime() + 5_000) {
    await finalizeAttempt(attempt.id, { timedOut: true });
    attempt = (await db.simulationAttempt.findUnique({ where: { id: attemptId } }))!;
  }

  const room = attempt.roomId
    ? await db.simulationRoom.findUnique({ where: { id: attempt.roomId }, select: { soundEnabled: true } })
    : null;

  const snapshot = readSnapshot(attempt);
  const finished = attempt.status === "SUBMITTED" || attempt.status === "GRADED";
  const path = safeJsonArray<string>(attempt.stagePath, []);
  const index = Math.max(0, stageIndex(snapshot, attempt.currentStageKey));
  const stage = finished ? undefined : snapshot.stages[index];
  const decisions = safeJsonArray<StoredDecision>(attempt.answers, []);
  const review = options.review ?? finished;

  return {
    roomSoundEnabled: room?.soundEnabled ?? true,
    attempt: {
      id: attempt.id,
      refNumber: attempt.refNumber,
      status: attempt.status,
      mode: attempt.mode,
      attemptNumber: attempt.attemptNumber,
      maxAttempts: attempt.maxAttempts,
      startedAt: attempt.startedAt?.toISOString() ?? null,
      submittedAt: attempt.submittedAt?.toISOString() ?? null,
      deadline: attempt.deadline?.toISOString() ?? null,
      durationSec: attempt.durationSec,
      secondsRemaining: attempt.deadline
        ? Math.max(0, Math.round((attempt.deadline.getTime() - Date.now()) / 1000))
        : null,
      preview: attempt.isPreview,
      timedOut: attempt.timedOut,
      scorePercent: attempt.scorePercent,
      passed: passedForFinalScore(attempt.scorePercent, attempt.passed),
      criticalFail: attempt.criticalFail,
    },
    scenario: {
      ...snapshot.scenario,
      stageCount: snapshot.stages.length,
    },
    // Staff previews are the only in-progress runs that may see the answer
    // key; real trainee attempts (public, token and assigned) never do.
    stage: visibleStage(stage, review || Boolean(attempt.isPreview)),
    stageIndex: index,
    progress: {
      current: index + 1,
      total: snapshot.stages.length,
      visited: path.length,
      percent: Math.round((path.length / snapshot.stages.length) * 100),
    },
    path,
    decisions: finished || !attempt.isPreview
      ? decisions.map((decision) => ({
          stageKey: decision.stageKey,
          correct: review ? decision.correct : undefined,
          isCritical: review ? decision.isCritical : undefined,
          score: review ? decision.score : undefined,
        }))
      : decisions,
    finished,
  };
}

export interface DecideInput {
  questionId?: string;
  answerIds?: string[];
  advance?: boolean;
}

export async function submitDecision(attemptId: string, input: DecideInput) {
  const attempt = await db.simulationAttempt.findUnique({ where: { id: attemptId } });
  if (!attempt) throw new ServiceError("Attempt not found", "NOT_FOUND", 404);
  if (attempt.status !== "IN_PROGRESS") throw new ServiceError("Attempt is not in progress", "NOT_ACTIVE", 409);
  if (getSim3dRoom(readSnapshot(attempt).scenario.code)?.implemented || readPendingQuestions(attempt.answers)) {
    throw new ServiceError("This attempt uses the 3D simulator", "SIM3D_ATTEMPT", 409);
  }
  if (attempt.deadline && Date.now() > attempt.deadline.getTime()) {
    await finalizeAttempt(attempt.id, { timedOut: true });
    throw new ServiceError("Time limit exceeded", "TIMED_OUT", 409);
  }

  const snapshot = readSnapshot(attempt);
  const index = stageIndex(snapshot, attempt.currentStageKey);
  const stage = snapshot.stages[index];
  if (!stage) throw new ServiceError("Current stage not found", "STAGE_MISSING", 409);

  const decisions = safeJsonArray<StoredDecision>(attempt.answers, []);
  const visited = new Set(safeJsonArray<string>(attempt.stagePath, []));
  let nextKey: string | null = null;
  let feedback: Record<string, unknown> | null = null;

  // Branch resolution lives in a pure helper so it is unit-tested directly.
  const answered = new Set(decisions.map((decision) => decision.questionId));
  const resolveNext = (preferred: string | null | undefined): string | null =>
    resolveNextStageKey({
      stages: snapshot.stages,
      index,
      visited,
      answeredQuestionIds: answered,
      preferred,
    });

  if (stage.isDecision) {
    const question = stage.questions.find((candidate) => candidate.id === input.questionId);
    if (!question) throw new ServiceError("Question does not belong to this stage", "QUESTION_MISMATCH", 400);
    if (decisions.some((decision) => decision.questionId === question.id)) {
      throw new ServiceError("This decision was already recorded", "ALREADY_ANSWERED", 409);
    }
    const answerIds = Array.isArray(input.answerIds) ? input.answerIds.filter(Boolean) : [];
    if (answerIds.length === 0) throw new ServiceError("Select an answer first", "NO_ANSWER", 400);
    if (answerIds.some((id) => !question.answers.some((answer) => answer.id === id))) {
      throw new ServiceError("Unknown answer option", "UNKNOWN_ANSWER", 400);
    }
    if (question.type !== "MULTIPLE_CHOICE" && answerIds.length > 1) {
      throw new ServiceError("This question accepts one answer", "TOO_MANY_ANSWERS", 400);
    }

    const scored = scoreQuestion(question, question.answers, answerIds);
    const chosen = question.answers.filter((answer) => answerIds.includes(answer.id));
    const branchAnswer = chosen[0];
    nextKey = resolveNext(branchAnswer?.nextStageKey ?? stage.nextStageKey);

    const feedbackVisible = attempt.mode === "TRAINING" || attempt.isPreview;
    feedback = {
      correct: feedbackVisible || Boolean(attempt.isPreview) ? scored.correct : undefined,
      critical: scored.isCritical,
      unsafe: chosen.some((answer) => answer.isUnsafe),
      score: feedbackVisible ? scored.score : undefined,
      maxPoints: scored.maxPoints,
      outcomeMediaUrl: branchAnswer?.outcomeMedia?.url ?? null,
      outcomeMediaType: branchAnswer?.outcomeMedia?.type ?? null,
      consequence: branchAnswer?.consequence ?? null,
      consequenceAr: branchAnswer?.consequenceAr ?? null,
      explanation: feedbackVisible ? question.explanation : null,
      explanationAr: feedbackVisible ? question.explanationAr : null,
      nextStageKey: nextKey,
    };

    decisions.push({
      stageKey: stage.key,
      questionId: question.id,
      answerIds,
      correct: scored.correct,
      score: scored.score,
      maxPoints: scored.maxPoints,
      isCritical: scored.isCritical,
      at: new Date().toISOString(),
    });
  } else {
    // Narrative stages advance along their declared next stage.
    nextKey = resolveNext(stage.nextStageKey);
    feedback = { advanced: true, nextStageKey: nextKey };
  }

  const path = safeJsonArray<string>(attempt.stagePath, []);
  if (nextKey && !path.includes(nextKey)) path.push(nextKey);

  // Last stage reached and answered: close and grade the attempt.
  if (!nextKey) {
    await db.simulationAttempt.update({
      where: { id: attempt.id },
      data: {
        answers: JSON.stringify(decisions),
        stagePath: JSON.stringify(path),
        currentStageKey: stage.key,
      },
    });
    const result = await finalizeAttempt(attempt.id);
    return {
      completed: true,
      feedback,
      resultId: result?.id ?? null,
      state: await getAttemptState(attempt.id),
    };
  }

  await db.simulationAttempt.update({
    where: { id: attempt.id },
    data: {
      answers: JSON.stringify(decisions),
      stagePath: JSON.stringify(path),
      currentStageKey: nextKey,
    },
  });

  return {
    completed: false,
    feedback,
    state: await getAttemptState(attempt.id),
  };
}

export async function finishAttempt(attemptId: string) {
  const attempt = await db.simulationAttempt.findUnique({ where: { id: attemptId } });
  if (!attempt) throw new ServiceError("Attempt not found", "NOT_FOUND", 404);
  if (attempt.status === "IN_PROGRESS" && (getSim3dRoom(readSnapshot(attempt).scenario.code)?.implemented || readPendingQuestions(attempt.answers))) {
    throw new ServiceError("This attempt uses the 3D simulator", "SIM3D_ATTEMPT", 409);
  }
  if (attempt.status !== "IN_PROGRESS") {
    const result = await db.simulationResult.findUnique({ where: { attemptId } });
    return { resultId: result?.id ?? null, alreadyFinished: true };
  }
  const result = await finalizeAttempt(attemptId);
  return { resultId: result?.id ?? null, alreadyFinished: false };
}

/**
 * Claims the single start of a 3D assessment attempt — called when
 * the trainee presses «بدء الاختبار / Start test», NOT on entry-card
 * mount. Reading the guide / welcome voice / exiting or refreshing
 * before Start burns nothing. The Start press wins an atomic
 * conditional update (IN_PROGRESS, not preview, answers still
 * unclaimed) that writes the start marker into the existing answers
 * JSON — no schema change — and sets startedAt/deadline from that
 * moment. A refresh after Start, reopen or second tab finds the
 * marker and is told the attempt already started, so the client
 * never mounts a fresh playable scene. Staff preview attempts claim
 * nothing and record nothing.
 *
 * With { peek: true } (entry-card mount) nothing is written: the
 * caller learns whether the attempt is still at the entry card,
 * already started, finished, or waiting on questions, plus the
 * current defaults (grading mode / weight / welcome-voice switch —
 * staff preview included, so the admin toggle reaches it too).
 */
export async function claimSim3dStart(
  attemptId: string,
  options: { peek?: boolean } = {},
) {
  const attempt = await db.simulationAttempt.findUnique({ where: { id: attemptId } });
  if (!attempt) throw new ServiceError("Attempt not found", "NOT_FOUND", 404);

  const snapshot = readSnapshot(attempt);
  const room = getSim3dRoom(snapshot.scenario.code);
  const decide = (row: typeof attempt) =>
    decideSim3dStartClaim({
      status: row.status,
      isPreview: row.isPreview,
      answers: row.answers,
      implemented: Boolean(room?.implemented),
      deadline: row.deadline,
      now: new Date(),
    });

  // Simulator submitted, questions pending (toggle was on): refresh
  // returns to the questions screen, never to a fresh scene.
  const pending = readPendingQuestions(attempt.answers);
  if (pending && attempt.status === "IN_PROGRESS" && !attempt.isPreview) {
    return {
      claimed: false,
      questionsPending: true,
      questions: publicSim3dQuestions(pending.questions),
      gradingMode: pending.gradingMode,
      simulatorWeightPercent: pending.simulatorWeightPercent,
    };
  }

  const decision = decide(attempt);
  if (decision.action === "reject") {
    throw new ServiceError(decision.message, decision.code, decision.status);
  }
  if (decision.action === "preview") {
    const defaults = await loadSimulatorDefaults();
    return {
      claimed: !options.peek,
      entry: Boolean(options.peek),
      preview: true,
      gradingMode: defaults.gradingMode,
      simulatorWeightPercent: defaults.simulatorWeightPercent,
      questionsExpected: sim3dQuestionsShown(defaults),
      welcomeVoiceEnabled: defaults.welcomeVoiceEnabled,
    };
  }
  if (options.peek && decision.action === "claim") {
    // Entry card: free to read/listen/exit/refresh — no write at all.
    const defaults = await loadSimulatorDefaults();
    return {
      claimed: false,
      entry: true,
      gradingMode: defaults.gradingMode,
      simulatorWeightPercent: defaults.simulatorWeightPercent,
      questionsExpected: sim3dQuestionsShown(defaults),
      welcomeVoiceEnabled: defaults.welcomeVoiceEnabled,
    };
  }
  if (decision.action === "already_finished") {
    return { claimed: false, alreadyFinished: true };
  }
  if (decision.action === "already_started") {
    const defaults = await loadSimulatorDefaults();
    return {
      claimed: false,
      alreadyStarted: true,
      reason: decision.action,
      gradingMode: defaults.gradingMode,
      simulatorWeightPercent: defaults.simulatorWeightPercent,
      questionsExpected: sim3dQuestionsShown(defaults),
      welcomeVoiceEnabled: defaults.welcomeVoiceEnabled,
    };
  }

  // Atomic claim: exactly one concurrent Start press matches the
  // unclaimed answers values; every other press updates zero rows.
  const claimed = await db.simulationAttempt.updateMany({
    where: {
      id: attempt.id,
      status: "IN_PROGRESS",
      isPreview: false,
      OR: SIM3D_UNCLAIMED_ANSWERS.map((answers) => ({ answers })),
    },
    data: {
      answers: buildSim3dStartMarker(snapshot.scenario.code, new Date()),
      // Mission clock starts at the Start press (entry-card reading /
      // welcome-voice time before it must not eat the mission window,
      // and duration reporting counts from Start, not attempt creation).
      startedAt: new Date(),
      ...(room?.implemented
        ? { deadline: new Date(Date.now() + (room.scenarioSeconds + SIM3D_DEADLINE_GRACE_SECONDS) * 1000) }
        : {}),
    },
  });
  if (claimed.count === 1) {
    // Tell the runner up front whether questions follow the simulator
    // (Admin → Defaults toggle/weight as of now) so the finish screen
    // can say so clearly. The submit response stays authoritative:
    // mode/weight/questions are frozen at simulator submit, so an
    // admin change mid-run is reflected there, not here.
    const defaults = await loadSimulatorDefaults();
    return {
      claimed: true,
      gradingMode: defaults.gradingMode,
      simulatorWeightPercent: defaults.simulatorWeightPercent,
      questionsExpected: sim3dQuestionsShown(defaults),
      welcomeVoiceEnabled: defaults.welcomeVoiceEnabled,
    };
  }

  // Lost the race (or the attempt changed under us): report the fresh
  // state instead of granting a scene.
  const fresh = await db.simulationAttempt.findUnique({ where: { id: attemptId } });
  if (!fresh) throw new ServiceError("Attempt not found", "NOT_FOUND", 404);
  const freshDecision = decide(fresh);
  if (freshDecision.action === "already_finished") {
    return { claimed: false, alreadyFinished: true };
  }
  return { claimed: false, alreadyStarted: true, reason: "already_started" as const };
}

/**
 * Submits a 3D simulator run (implemented rooms only, kitchen first).
 * The client sends only the event log + endedBy; the score is always
 * recomputed here from the log. One attempt: the attempt row is claimed
 * atomically (IN_PROGRESS → SUBMITTED) inside the same transaction that
 * writes the result, so a double-submit — double click, retry after a
 * network error, or a second tab — returns the already-stored result
 * instead of overwriting it.
 */
export async function submitSim3dAttempt(attemptId: string, body: unknown) {
  const attempt = await db.simulationAttempt.findUnique({ where: { id: attemptId } });
  if (!attempt) throw new ServiceError("Attempt not found", "NOT_FOUND", 404);

  if (attempt.status === "SUBMITTED" || attempt.status === "GRADED") {
    const existing = await db.simulationResult.findUnique({ where: { attemptId } });
    return { resultId: existing?.id ?? null, alreadyFinished: true };
  }
  if (attempt.status !== "IN_PROGRESS") {
    throw new ServiceError("Attempt is not in progress", "NOT_ACTIVE", 409);
  }
  if (attempt.isPreview) {
    throw new ServiceError("Preview attempts are not recorded", "PREVIEW_NOT_RECORDED", 409);
  }
  const pendingExisting = readPendingQuestions(attempt.answers);
  if (pendingExisting) {
    // Simulator already submitted; questions are frozen. A second
    // event log must never replace the pending simulator result.
    return {
      questionsRequired: true,
      questions: publicSim3dQuestions(pendingExisting.questions),
      gradingMode: pendingExisting.gradingMode,
      simulatorWeightPercent: pendingExisting.simulatorWeightPercent,
      alreadyFinished: false,
    };
  }
  if (!readSim3dStartClaim(attempt.answers)) {
    throw new ServiceError("Test start was not claimed", "START_NOT_CLAIMED", 409);
  }

  const snapshot = readSnapshot(attempt);
  const room = getSim3dRoom(snapshot.scenario.code);
  if (!room?.implemented) {
    throw new ServiceError(
      "This scenario does not use the 3D simulator",
      "SIM3D_NOT_IMPLEMENTED",
      409,
    );
  }

  let submission;
  try {
    submission = validateSim3dSubmission(body, { scenarioSeconds: room.scenarioSeconds });
  } catch (error) {
    if (error instanceof Sim3dValidationError) {
      throw new ServiceError(error.message, error.code, error.status);
    }
    throw error;
  }

  // A log submitted long after the wall-clock deadline (e.g. refreshed
  // and practised, then submitted) is recorded as mission-incomplete:
  // the final combined score is capped at 69 at any simulator weight
  // (withdrawn rule), never a hidden pass/fail gate on its own. The
  // grace covers a slow network on a legitimately finished run.
  const forceTimedOut = Boolean(
    attempt.deadline && Date.now() > attempt.deadline.getTime() + 60_000,
  );
  const mapping = buildSim3dResult(submission, {
    scenarioCode: snapshot.scenario.code,
    scenarioSeconds: room.scenarioSeconds,
    // Kitchen-type rooms: heat/gas isolation is a scored step. The room
    // config's pre-steps declare it; the engine already emits the event.
    requiresHeatIsolation: snapshot.scenario.code === "KITCHEN_OIL_FIRE",
    forceTimedOut,
    startClaimedAt: readSim3dStartClaim(attempt.answers)?.claimedAt ?? null,
  });

  // Grading mode + simulator weight are read once, here at simulator
  // submit, and frozen into the attempt (pending questions state or
  // the stored record): later settings changes cannot affect a run
  // that has already been submitted.
  const defaults = await loadSimulatorDefaults();
  const gradingMode: Sim3dGradingMode = defaults.gradingMode;
  const simulatorWeightPercent = defaults.simulatorWeightPercent;
  const stampedAnswers = (() => {
    const parsed = JSON.parse(mapping.attempt.answers) as {
      sim3d: Record<string, unknown>;
    };
    parsed.sim3d.gradingMode = gradingMode;
    parsed.sim3d.simulatorWeightPercent = simulatorWeightPercent;
    return JSON.stringify(parsed);
  })();

  // Optional post-simulator questions (admin toggle, default off).
  // Shown in graded mode unless the simulator weight is 100%, and in
  // training mode as a knowledge review. When shown, freeze the
  // server-computed simulator mapping + bank + mode + weight in the
  // answers JSON and keep the attempt IN_PROGRESS; the questions
  // submit finalizes. The exact answers value is the optimistic
  // lock: a concurrent/duplicate simulator submit updates zero rows.
  if (
    sim3dQuestionsShown({
      questionsEnabled: defaults.questionsEnabled,
      gradingMode,
      simulatorWeightPercent,
    })
  ) {
    // Freeze the current bank into the attempt: later admin edits
    // must not change what this trainee is graded against. The
    // admin-editable bank is the kitchen bank; other rooms use
    // their scenario code bank.
    const fullBank =
      snapshot.scenario.code === "KITCHEN_OIL_FIRE"
        ? defaults.sim3dQuestions
        : getSim3dQuestions(snapshot.scenario.code);
    // Random balanced draw for THIS attempt (admin count, default
    // 20, 0 = all), seeded by attempt id and frozen below, so a
    // refresh returns the same set and trainees differ.
    const questionBank = selectRandomSim3dQuestions(
      fullBank,
      defaults.questionsPerAttempt,
      `${attempt.id}:${snapshot.scenario.code}`,
    );
    const pendingAnswers = buildPendingQuestionsAnswers(
      stampedAnswers,
      snapshot.scenario.code,
      mapping,
      new Date(),
      questionBank,
      { gradingMode, simulatorWeightPercent },
    );
    const stored = await db.simulationAttempt.updateMany({
      where: { id: attempt.id, status: "IN_PROGRESS", answers: attempt.answers },
      data: { answers: pendingAnswers },
    });
    if (stored.count === 0) {
      const fresh = await db.simulationAttempt.findUnique({ where: { id: attemptId } });
      const freshPending = fresh ? readPendingQuestions(fresh.answers) : null;
      if (freshPending) {
        return {
          questionsRequired: true,
          questions: publicSim3dQuestions(freshPending.questions),
          gradingMode: freshPending.gradingMode,
          simulatorWeightPercent: freshPending.simulatorWeightPercent,
          alreadyFinished: false,
        };
      }
      const existing = await db.simulationResult.findUnique({ where: { attemptId } });
      return { resultId: existing?.id ?? null, alreadyFinished: true };
    }
    return {
      questionsRequired: true,
      questions: publicSim3dQuestions(questionBank),
      gradingMode,
      simulatorWeightPercent,
      alreadyFinished: false,
      score: mapping.outcome.score,
    };
  }

  // No questions: finalize now. Training mode records feedback only
  // (grade TRAINING, no score/pass on the attempt); graded mode is
  // exactly the previous simulator-only result.
  const finalOutcome = resolveSim3dFinalOutcome({
    gradingMode,
    simulatorWeightPercent,
    simulatorScore: mapping.outcome.score,
    simulatorPassed: mapping.outcome.passed,
    questionsScorePercent: null,
    fireOut: mapping.outcome.fireOut,
    criticalFail: mapping.outcome.criticalFail,
    correctWithdrawal: mapping.outcome.correctWithdrawal,
    missionComplete: mapping.outcome.missionComplete,
    withdrawnStatus: mapping.outcome.withdrawnStatus,
  });
  try {
    const result = await db.$transaction(async (tx) => {
      const claimed = await tx.simulationAttempt.updateMany({
        where: { id: attempt.id, status: "IN_PROGRESS" },
        data: {
          status: "SUBMITTED",
          score: finalOutcome.training ? null : mapping.attempt.score,
          maxScore: finalOutcome.training ? null : mapping.attempt.maxScore,
          scorePercent: finalOutcome.finalScore,
          passed: finalOutcome.passed,
          criticalFail: mapping.attempt.criticalFail,
          timedOut: mapping.attempt.timedOut,
          durationSec: mapping.attempt.durationSec,
          answers: stampedAnswers,
          submittedAt: new Date(),
          currentStageKey: null,
        },
      });
      if (claimed.count === 0) return null; // lost the race; handled below
      const created = await tx.simulationResult.create({
        data: {
          attemptId: attempt.id,
          ...mapping.result,
          // Stored result must match the final outcome: a withdrawn /
          // mission-incomplete run is capped below pass and never
          // stores the simulator-only passed flag (H1).
          ...(finalOutcome.training
            ? { scorePercent: 0, passed: false, grade: "TRAINING" }
            : {
                scorePercent: finalOutcome.finalScore ?? mapping.result.scorePercent,
                passed: finalOutcome.passed ?? false,
                grade: finalOutcome.passed
                  ? gradeForPercent(finalOutcome.finalScore ?? 0, 70)
                  : "FAIL",
              }),
        },
      });
      await tx.simulationTestLink.updateMany({
        where: { attemptId: attempt.id },
        data: { status: "COMPLETED" },
      });
      return created;
    });

    if (!result) {
      const existing = await db.simulationResult.findUnique({ where: { attemptId } });
      return { resultId: existing?.id ?? null, alreadyFinished: true };
    }
    return {
      resultId: result.id,
      alreadyFinished: false,
      gradingMode,
      score: finalOutcome.finalScore,
      passed: finalOutcome.passed,
    };
  } catch (error) {
    // Unique attemptId on SimulationResult: a concurrent submit won.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const existing = await db.simulationResult.findUnique({ where: { attemptId } });
      return { resultId: existing?.id ?? null, alreadyFinished: true };
    }
    throw error;
  }
}

/**
 * Submits the optional post-simulator questions exactly once and
 * finalizes the attempt under the mode/weight frozen at simulator
 * submit: graded final = simulatorWeight% simulator + the rest
 * questions (points-weighted), pass = final combined >= 70 only
 * (critical -20 in breakdown; withdrawn/incomplete capped 69);
 * training records feedback
 * only, no grade. Atomic: the update matches the exact pending
 * answers value, so a double-submit/refresh/second tab can never
 * change submitted answers — it returns the stored result.
 */
export async function submitSim3dQuestions(attemptId: string, body: unknown) {
  const attempt = await db.simulationAttempt.findUnique({ where: { id: attemptId } });
  if (!attempt) throw new ServiceError("Attempt not found", "NOT_FOUND", 404);
  if (attempt.status === "SUBMITTED" || attempt.status === "GRADED") {
    const existing = await db.simulationResult.findUnique({ where: { attemptId } });
    return { resultId: existing?.id ?? null, alreadyFinished: true };
  }
  if (attempt.isPreview) {
    throw new ServiceError("Preview attempts are not recorded", "PREVIEW_NOT_RECORDED", 409);
  }
  const pending = readPendingQuestions(attempt.answers);
  if (!pending) {
    throw new ServiceError("No questions are pending for this attempt", "NO_QUESTIONS_PENDING", 409);
  }
  const mapping = pending.mapping as ReturnType<typeof buildSim3dResult>;
  const answersInput =
    body && typeof body === "object" && "answers" in (body as Record<string, unknown>)
      ? (body as Record<string, unknown>).answers
      : body;
  // All questions must be answered before the one submit finalizes
  // the attempt; a partial post leaves the pending state untouched so
  // the trainee can finish answering (refresh returns to questions).
  if (missingSim3dQuestionAnswers(answersInput, pending.questions).length > 0) {
    throw new ServiceError(
      "Answer all questions before submitting / أجب عن كل الأسئلة قبل الإرسال",
      "QUESTIONS_INCOMPLETE",
      400,
    );
  }
  const grade = gradeSim3dQuestions(answersInput, pending.questions);
  const weight = pending.simulatorWeightPercent;
  const finalOutcome = resolveSim3dFinalOutcome({
    gradingMode: pending.gradingMode,
    simulatorWeightPercent: weight,
    simulatorScore: mapping.outcome.score,
    simulatorPassed: mapping.outcome.passed,
    questionsScorePercent: grade.scorePercent,
    fireOut: mapping.outcome.fireOut,
    criticalFail: mapping.outcome.criticalFail,
    correctWithdrawal: mapping.outcome.correctWithdrawal,
    missionComplete: mapping.outcome.missionComplete,
    withdrawnStatus: mapping.outcome.withdrawnStatus,
  });

  const strengths = safeJsonArray<{ en: string; ar: string }>(mapping.result.strengths, []);
  if (finalOutcome.training) {
    // Knowledge review feedback only — no percentages, no grade.
    strengths.push({
      en: `Knowledge review: ${grade.correct}/${grade.total} questions correct (training — no grade)`,
      ar: `مراجعة معرفية: ${grade.correct}/${grade.total} أسئلة صحيحة (تدريب — بدون درجة)`,
    });
  } else {
    strengths.push({
      en: `Simulator ${mapping.outcome.score}/100 (${weight}%) • Questions ${grade.earnedPoints}/${grade.totalPoints} points = ${grade.scorePercent}/100 (${100 - weight}%)`,
      ar: `المحاكي ${mapping.outcome.score}/100 (${weight}%) • الأسئلة ${grade.earnedPoints}/${grade.totalPoints} نقطة = ${grade.scorePercent}/100 (${100 - weight}%)`,
    });
  }
  const competencies = safeJsonArray<{ type: string; en: string; ar: string; correct: number; total: number }>(
    mapping.result.competencies,
    [],
  );
  competencies.push({
    type: "KNOWLEDGE",
    en: "Knowledge questions",
    ar: "الأسئلة المعرفية",
    correct: grade.correct,
    total: grade.total,
  });
  const simRecord = JSON.parse(mapping.attempt.answers) as {
    sim3d: Record<string, unknown>;
  };
  simRecord.sim3d.gradingMode = pending.gradingMode;
  simRecord.sim3d.simulatorWeightPercent = weight;
  const finalAnswers = JSON.stringify({
    ...simRecord,
    sim3dQuestions: {
      correct: grade.correct,
      total: grade.total,
      earnedPoints: grade.earnedPoints,
      totalPoints: grade.totalPoints,
      scorePercent: grade.scorePercent,
      detail: grade.detail,
      simulatorScore: mapping.outcome.score,
      finalScore: finalOutcome.finalScore,
      gradingMode: pending.gradingMode,
      simulatorWeightPercent: weight,
      bank: pending.questions,
      weighting: finalOutcome.training
        ? "training review — no grade"
        : `${weight}% simulator + ${100 - weight}% questions`,
    },
  });

  try {
    const result = await db.$transaction(async (tx) => {
      const claimed = await tx.simulationAttempt.updateMany({
        where: { id: attempt.id, status: "IN_PROGRESS", answers: attempt.answers },
        data: {
          status: "SUBMITTED",
          score: finalOutcome.finalScore,
          maxScore: finalOutcome.training ? null : 100,
          scorePercent: finalOutcome.finalScore,
          passed: finalOutcome.passed,
          criticalFail: mapping.attempt.criticalFail,
          timedOut: mapping.attempt.timedOut,
          durationSec: mapping.attempt.durationSec,
          answers: finalAnswers,
          submittedAt: new Date(),
          currentStageKey: null,
        },
      });
      if (claimed.count === 0) return null;
      const created = await tx.simulationResult.create({
        data: {
          attemptId: attempt.id,
          scorePercent: finalOutcome.finalScore ?? 0,
          passed: finalOutcome.passed ?? false,
          grade: finalOutcome.training
            ? "TRAINING"
            : finalOutcome.passed
              ? gradeForPercent(finalOutcome.finalScore ?? 0, 70)
              : "FAIL",
          criticalFail: mapping.result.criticalFail,
          criticalErrors: mapping.result.criticalErrors,
          competencies: JSON.stringify(competencies),
          strengths: JSON.stringify(strengths),
          weaknesses: mapping.result.weaknesses,
        },
      });
      await tx.simulationTestLink.updateMany({
        where: { attemptId: attempt.id },
        data: { status: "COMPLETED" },
      });
      return created;
    });
    if (!result) {
      const existing = await db.simulationResult.findUnique({ where: { attemptId } });
      return { resultId: existing?.id ?? null, alreadyFinished: true };
    }
    return {
      resultId: result.id,
      alreadyFinished: false,
      gradingMode: pending.gradingMode,
      score: finalOutcome.finalScore,
      simulatorScore: mapping.outcome.score,
      questionsScore: grade.scorePercent,
      passed: finalOutcome.passed,
    };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const existing = await db.simulationResult.findUnique({ where: { attemptId } });
      return { resultId: existing?.id ?? null, alreadyFinished: true };
    }
    throw error;
  }
}

export async function getResult(attemptId: string) {
  const attempt = await db.simulationAttempt.findUnique({
    where: { id: attemptId },
    include: { result: true, testLink: { select: { createdBy: true } }, scenario: { select: { code: true, title: true, titleAr: true, refNumber: true, category: true } } },
  });
  if (!attempt) throw new ServiceError("Attempt not found", "NOT_FOUND", 404);
  const snapshot = readSnapshot(attempt);
  const decisions = safeJsonArray<StoredDecision>(attempt.answers, []);
  // Training runs are marked by grade TRAINING (and the frozen mode
  // in the answers record); existing graded results are unaffected.
  const gradingMode: Sim3dGradingMode =
    attempt.result?.grade === "TRAINING" ? "training" : "graded";
  // Combined simulator+questions breakdown (frozen at submit), and
  // display recompute: existing results pass iff combined final >=70.
  const combined = (() => {
    try {
      const parsed = JSON.parse(attempt.answers ?? "{}") as { sim3dQuestions?: Record<string, unknown> };
      const q = parsed.sim3dQuestions;
      if (!q || typeof q.simulatorScore !== "number" || typeof q.scorePercent !== "number") return null;
      return {
        simulatorScore: q.simulatorScore,
        questionsScorePercent: q.scorePercent,
        simulatorWeightPercent: typeof q.simulatorWeightPercent === "number" ? q.simulatorWeightPercent : 70,
        finalScore: typeof q.finalScore === "number" ? q.finalScore : attempt.scorePercent,
      };
    } catch { return null; }
  })();
  // Which trainer this result belongs to (link creator first), for the
  // printed report; unowned rows belong to the administration.
  const assignment = attempt.assignmentId
    ? await db.simulationAssignment.findUnique({ where: { id: attempt.assignmentId }, select: { assignedBy: true } })
    : null;
  const attributable = {
    createdBy: attempt.createdBy,
    testLinkCreatedBy: attempt.testLink?.createdBy ?? null,
    assignmentAssignedBy: assignment?.assignedBy ?? null,
  };
  const ownerId = trainerOwnerId(attributable);
  const owner = ownerId
    ? await db.user.findUnique({ where: { id: ownerId }, select: { id: true, fullName: true, role: true } })
    : null;
  const trainer = trainerAttribution(attributable, new Map(owner ? [[owner.id, owner]] : []));
  const displayScore = attempt.scorePercent ?? attempt.result?.scorePercent ?? null;
  const withdrawn = readWithdrawnStatus(attempt.answers);
  const displayPassed = withdrawn ? false : gradingMode === "training" ? attempt.passed : passedForFinalScore(displayScore, attempt.passed, attempt.result?.grade);
  return {
    combined,
    gradingMode,
    attempt: {
      id: attempt.id,
      refNumber: attempt.refNumber,
      traineeName: attempt.traineeName,
      employeeId: attempt.employeeId,
      nationalId: attempt.nationalId,
      companyName: attempt.companyName,
      courseName: attempt.courseName,
      examNo: attempt.examNo,
      mode: attempt.mode,
      attemptNumber: attempt.attemptNumber,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      durationSec: attempt.durationSec,
      timedOut: attempt.timedOut,
      criticalFail: attempt.criticalFail,
      scorePercent: attempt.scorePercent,
      passed: displayPassed,
      withdrawn,
      status: resultStatusFor({ passed: displayPassed, grade: attempt.result?.grade, withdrawn }),
      score: attempt.score,
      maxScore: attempt.maxScore,
      scenarioVersion: attempt.scenarioVersion,
      preview: attempt.isPreview,
      trainer,
    },
    scenario: snapshot.scenario,
    result: attempt.result
      ? {
          ...attempt.result,
          passed: gradingMode === "training" ? attempt.result.passed : (displayPassed ?? attempt.result.passed),
          grade: gradeForFinalScore(displayScore, attempt.result.grade),
          competencies: safeJsonArray<{
            type: string;
            en: string;
            ar: string;
            correct: number;
            total: number;
          }>(attempt.result.competencies, []),
          strengths: safeJsonArray<{ en: string; ar: string }>(attempt.result.strengths, []),
          weaknesses: safeJsonArray<{ en: string; ar: string }>(attempt.result.weaknesses, []),
          criticalErrors: safeJsonArray<string>(attempt.result.criticalErrors, []),
        }
      : null,
    decisions: decisions.map((decision) => {
      const stage = snapshot.stages.find((candidate) => candidate.key === decision.stageKey);
      const question = snapshot.stages
        .flatMap((candidate) => candidate.questions)
        .find((candidate) => candidate.id === decision.questionId);
      return {
        stageKey: decision.stageKey,
        stageTitle: stage?.title ?? decision.stageKey,
        stageTitleAr: stage?.titleAr ?? decision.stageKey,
        question: question?.text ?? "",
        questionAr: question?.textAr ?? "",
        answers: (question?.answers ?? [])
          .filter((answer) => decision.answerIds.includes(answer.id))
          .map((answer) => ({ text: answer.text, textAr: answer.textAr, isCorrect: answer.isCorrect, isUnsafe: answer.isUnsafe })),
        correct: decision.correct,
        isCritical: decision.isCritical,
        score: decision.score,
        maxPoints: decision.maxPoints,
        explanation: question?.explanation ?? null,
        explanationAr: question?.explanationAr ?? null,
      };
    }),
  };
}

/** True when this attempt may be read by a given user. Admin sees all;
 * trainers/reviewers only their own; trainees only themselves. */
export function canViewAttempt(
  attempt: {
    createdBy: string | null;
    traineeId: string | null;
    testLinkCreatedBy?: string | null;
    assignmentAssignedBy?: string | null;
  },
  user: { id: string; role: string },
  traineeId?: string | null,
) {
  if (isAdmin(user)) return true;
  if (user.role === "TRAINEE") {
    if (attempt.createdBy === user.id) return true;
    return Boolean(traineeId && attempt.traineeId === traineeId);
  }
  return ownsAttempt(attempt, user);
}

/** Loads an attempt and enforces owner-or-admin (read and write alike). */
export async function authorizeAttempt(
  attemptId: string,
  user: { id: string; email: string; role: string },
) {
  const attempt = await db.simulationAttempt.findUnique({
    where: { id: attemptId },
    include: {
      trainee: { select: { id: true, email: true } },
      testLink: { select: { createdBy: true } },
    },
  });
  if (!attempt) throw new ServiceError("Attempt not found", "NOT_FOUND", 404);
  if (isAdmin(user)) return attempt;
  if (user.role === "TRAINEE") {
    const allowed = attempt.createdBy === user.id || attempt.trainee?.email === user.email;
    if (!allowed) throw new ServiceError("You cannot access this attempt", "FORBIDDEN", 403);
    return attempt;
  }
  let assignmentAssignedBy: string | null = null;
  if (attempt.assignmentId) {
    const assignment = await db.simulationAssignment.findUnique({
      where: { id: attempt.assignmentId },
      select: { assignedBy: true },
    });
    assignmentAssignedBy = assignment?.assignedBy ?? null;
  }
  const allowed = ownsAttempt(
    {
      createdBy: attempt.createdBy,
      testLinkCreatedBy: attempt.testLink?.createdBy ?? null,
      assignmentAssignedBy,
    },
    user,
  );
  if (!allowed) throw new ServiceError("You cannot access this attempt", "FORBIDDEN", 403);
  return attempt;
}
