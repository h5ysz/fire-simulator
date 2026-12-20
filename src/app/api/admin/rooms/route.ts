import { db } from "@/lib/db";
import { fail, handle, ok, requireAction } from "@/lib/api/http";
import { nextRefNumber } from "@/lib/api/ref-number";
import { attemptOwnerWhere } from "@/lib/simulations/ownership-scope";
import type { OwnerActor } from "@/lib/simulations/ownership";
import { ensureDrivingRoom } from "@/lib/simulations/driving-room-repair";

async function decorate(roomId: string, user: OwnerActor) {
  const owner = await attemptOwnerWhere(user);
  const [trainees, attempts, results, passed] = await Promise.all([
    db.simulationAttempt.findMany({
      where: { roomId, nationalId: { not: null }, ...owner },
      select: { nationalId: true },
      distinct: ["nationalId"],
    }),
    db.simulationAttempt.count({ where: { roomId, ...owner } }),
    db.simulationAttempt.count({ where: { roomId, status: { in: ["SUBMITTED", "GRADED"] }, ...owner } }),
    db.simulationAttempt.count({ where: { roomId, passed: true, ...owner } }),
  ]);
  return {
    traineesEntered: trainees.length,
    attempts,
    results,
    passRate: results ? Math.round((passed / results) * 100) : null,
  };
}

export async function GET() {
  return handle(async () => {
    const auth = await requireAction("view-results");
    if ("response" in auth) return auth.response;

    await ensureDrivingRoom();
    const rooms = await db.simulationRoom.findMany({
      include: {
        scenarios: {
          where: { deletedAt: null },
          orderBy: { refNumber: "asc" },
          select: {
            id: true,
            refNumber: true,
            code: true,
            title: true,
            titleAr: true,
            status: true,
            isActive: true,
          },
        },
      },
      orderBy: { refNumber: "asc" },
    });

    return ok(
      await Promise.all(
        rooms.map(async (room) => ({
          id: room.id,
          refNumber: room.refNumber,
          code: room.code,
          name: room.name,
          nameAr: room.nameAr,
          description: room.description,
          descriptionAr: room.descriptionAr,
          coverImageUrl: room.coverImageUrl,
          isOpen: room.isOpen,
          soundEnabled: room.soundEnabled,
          openedAt: room.openedAt?.toISOString() ?? null,
          closedAt: room.closedAt?.toISOString() ?? null,
          scenarios: room.scenarios,
          ...(await decorate(room.id, auth.user)),
        })),
      ),
    );
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const auth = await requireAction("create");
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "ADMIN") return fail("Administrator only", 403, "FORBIDDEN");

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const name = String(body?.name ?? "").trim();
    const nameAr = String(body?.nameAr ?? "").trim();
    const rawCode = String(body?.code ?? "").trim();
    if (name.length < 2 || nameAr.length < 2) return fail("Room name is required in both languages");

    const code = (rawCode || name)
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 60);
    if (!code) return fail("Room code is required");

    const room = await db.simulationRoom.create({
      data: {
        refNumber: await nextRefNumber("SIMULATION_ROOM"),
        code,
        name,
        nameAr,
        description: body?.description ? String(body.description) : null,
        descriptionAr: body?.descriptionAr ? String(body.descriptionAr) : null,
        coverImageUrl: body?.coverImageUrl ? String(body.coverImageUrl) : null,
        isOpen: false,
        soundEnabled: true,
        createdBy: auth.user.id,
      },
    });
    await db.auditLog.create({
      data: {
        userId: auth.user.id,
        userName: auth.user.fullName,
        action: "CREATE",
        entity: "SimulationRoom",
        entityId: room.id,
        entityRef: room.refNumber,
        description: `Created room ${room.name}`,
        descriptionAr: `أنشأ غرفة المحاكاة ${room.nameAr}`,
      },
    });
    return ok(room, { status: 201 });
  });
}
