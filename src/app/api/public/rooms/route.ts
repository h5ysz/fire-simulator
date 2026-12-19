import { handle, ok } from "@/lib/api/http";
import { requirePublicSession } from "@/lib/public/session";
import { listPublicRooms } from "@/lib/simulations/service";

export async function GET() {
  return handle(async () => {
    const session = await requirePublicSession();
    const rooms = await listPublicRooms();
    // A course-targeted trainer QR shows only that course section.
    const filtered =
      session.course === "DRIVING"
        ? rooms.filter((room) => room.scenarios.some((sc) => sc.code === "DEFENSIVE_DRIVING"))
        : session.course === "FIRE"
          ? rooms.filter((room) => room.scenarios.some((sc) => sc.code !== "DEFENSIVE_DRIVING"))
          : rooms;
    return ok(filtered);
  });
}
