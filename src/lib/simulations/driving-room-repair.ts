import { db } from "@/lib/db";

/**
 * Request-time repair for the approved Defensive Driving room.
 *
 * PR #39 repaired this only from Next instrumentation (server-process
 * startup). On Vercel that hook is not a reliable delivery mechanism for a
 * data repair: a function instance can serve requests without the hook
 * having completed, and its failures were logged and swallowed, so the
 * room stayed absent from Admin > Simulation Rooms with no retry.
 *
 * The relevant read paths (admin rooms, trainee catalogue, staff catalog)
 * therefore call this before querying. It is one indexed lookup when
 * healthy, idempotent, preserves the admin's open/closed + sound choices,
 * and never touches attempts or results. A newly created room starts
 * closed; opening it for trainees remains the admin's decision.
 */
let inFlight: Promise<boolean> | null = null;

async function repair(): Promise<boolean> {
  const scenario = await db.fireScenario.findUnique({
    where: { code: "DEFENSIVE_DRIVING" },
    select: {
      id: true,
      roomId: true,
      status: true,
      isActive: true,
      deletedAt: true,
      room: { select: { id: true, code: true } },
    },
  });
  // No scenario row at all needs the full ensure-stages seed (stages,
  // questions); instrumentation still owns that first-creation path.
  if (!scenario) return false;

  const healthy =
    scenario.status === "PUBLISHED" &&
    scenario.isActive &&
    scenario.deletedAt === null &&
    scenario.room?.code === "DEFENSIVE_DRIVING";
  if (healthy) return true;

  const [admin, rooms] = await Promise.all([
    db.user.findFirst({ where: { role: "ADMIN" }, select: { id: true } }),
    db.simulationRoom.findMany({ select: { refNumber: true } }),
  ]);
  const nextRoomNumber =
    rooms.reduce((max, room) => {
      const match = /^RM-(\d+)$/.exec(room.refNumber);
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0) + 1;

  const room = await db.simulationRoom.upsert({
    where: { code: "DEFENSIVE_DRIVING" },
    create: {
      refNumber: `RM-${String(nextRoomNumber).padStart(6, "0")}`,
      code: "DEFENSIVE_DRIVING",
      name: "Defensive Driving — one journey, get in to arrive",
      nameAr: "القيادة الوقائية — رحلة واحدة من الركوب إلى الوصول",
      description:
        "SAF18 defensive-driving journey: seatbelt and mirrors, following distance, indicators, signs and traffic light, pedestrian, speed bump, phone, rain and overtaking — arrive safely; leaving early is Withdrawn.",
      descriptionAr:
        "رحلة قيادة وقائية SAF18: الحزام والمرايا، مسافة الأمان، الإشارات، العلامات وإشارة المرور، المشاة، المطب، الجوال، المطر والتجاوز — الوصول بسلام؛ والخروج المبكر «منسحب».",
      isOpen: false,
      createdBy: admin?.id ?? null,
    },
    // Preserve the admin's open/closed choice and sound setting.
    update: {},
    select: { id: true },
  });

  await db.fireScenario.update({
    where: { id: scenario.id },
    data: {
      status: "PUBLISHED",
      isActive: true,
      deletedAt: null,
      publishedAt: new Date(),
      roomId: room.id,
    },
  });
  return true;
}

export async function ensureDrivingRoom(): Promise<boolean> {
  if (!inFlight) {
    inFlight = repair().finally(() => {
      inFlight = null;
    });
  }
  try {
    return await inFlight;
  } catch (error) {
    // Never break the fire rooms' catalogue because the driving repair
    // hiccuped; the next relevant request retries (no success is cached).
    console.error("[driving-room-repair] failed, will retry on next request:", error);
    return false;
  }
}
