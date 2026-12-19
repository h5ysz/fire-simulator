import { handle, ok } from "@/lib/api/http";
import { requirePublicSession } from "@/lib/public/session";
import { listPublicRooms } from "@/lib/simulations/service";

export async function GET() {
  return handle(async () => {
    const session = await requirePublicSession();
    const rooms = await listPublicRooms();
    // A course-targeted trainer QR shows only that course section.
    const filtered =
      session.course === "DRIVING" || session.course === "FIRE"
        ? rooms
            .map((room) => ({
              ...room,
              scenarios: room.scenarios.filter((sc) =>
                session.course === "DRIVING" ? sc.code === "DEFENSIVE_DRIVING" : sc.code !== "DEFENSIVE_DRIVING",
              ),
            }))
            .filter((room) => room.scenarios.length > 0)
        : rooms;
    return ok(filtered);
  });
}
