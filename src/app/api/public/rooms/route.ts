import { handle, ok } from "@/lib/api/http";
import { requirePublicSession } from "@/lib/public/session";
import { listPublicRooms } from "@/lib/simulations/service";

export async function GET() {
  return handle(async () => {
    await requirePublicSession();
    const rooms = await listPublicRooms();
    return ok(rooms);
  });
}
