import { db } from "@/lib/db";
import { fail, handle, ok, requireUser } from "@/lib/api/http";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, ctx: Ctx) {
  return handle(async () => {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    if (auth.user.role !== "ADMIN") return fail("Administrator only", 403, "FORBIDDEN");

    const { id } = await ctx.params;
    const room = await db.simulationRoom.findUnique({ where: { id } });
    if (!room) return fail("Room not found", 404, "NOT_FOUND");

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown> | null;
    const isOpen = typeof body?.isOpen === "boolean" ? body.isOpen : undefined;
    const soundEnabled = typeof body?.soundEnabled === "boolean" ? body.soundEnabled : undefined;
    const changesOpenState = isOpen !== undefined;
    const changesSoundState = soundEnabled !== undefined;
    if (!changesOpenState && !changesSoundState) return fail("Provide isOpen or soundEnabled");

    const updated = await db.simulationRoom.update({
      where: { id },
      data: {
        ...(changesOpenState ? { isOpen } : {}),
        ...(changesSoundState ? { soundEnabled } : {}),
        ...(changesOpenState && isOpen
          ? { openedBy: auth.user.id, openedAt: new Date(), closedAt: null }
          : changesOpenState ? { closedAt: new Date() } : {}),
        ...(body?.name ? { name: String(body.name) } : {}),
        ...(body?.nameAr ? { nameAr: String(body.nameAr) } : {}),
      },
    });
    await db.auditLog.create({
      data: {
        userId: auth.user.id,
        userName: auth.user.fullName,
        action: "UPDATE",
        entity: "SimulationRoom",
        entityId: room.id,
        entityRef: room.refNumber,
        description: changesOpenState
          ? `${isOpen ? "Opened" : "Closed"} room ${room.name}`
          : `${soundEnabled ? "Enabled" : "Muted"} sound for room ${room.name}`,
        descriptionAr: changesOpenState
          ? isOpen ? `فتح غرفة المحاكاة ${room.nameAr}` : `أغلق غرفة المحاكاة ${room.nameAr}`
          : soundEnabled ? `فعّل الصوت لغرفة ${room.nameAr}` : `كتم الصوت لغرفة ${room.nameAr}`,
      },
    });
    return ok({
      id: updated.id,
      isOpen: updated.isOpen,
      soundEnabled: updated.soundEnabled,
      openedAt: updated.openedAt?.toISOString() ?? null,
      closedAt: updated.closedAt?.toISOString() ?? null,
    });
  });
}
