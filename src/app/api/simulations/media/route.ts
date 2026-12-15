import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import { fail, handle, ok, requireAction } from "@/lib/api/http";

const MAX_BYTES = 24 * 1024 * 1024;
const ALLOWED: Record<string, "IMAGE" | "VIDEO" | "AUDIO" | "DIAGRAM"> = {
  "image/jpeg": "IMAGE",
  "image/png": "IMAGE",
  "image/webp": "IMAGE",
  "image/svg+xml": "DIAGRAM",
  "video/mp4": "VIDEO",
  "video/webm": "VIDEO",
  "audio/mpeg": "AUDIO",
  "audio/mp3": "AUDIO",
  "audio/wav": "AUDIO",
  "audio/ogg": "AUDIO",
  "audio/webm": "AUDIO",
};

/** Lists the media library of one scenario so editors can bind stage/answer media. */
export async function GET(request: Request) {
  return handle(async () => {
    const auth = await requireAction("edit");
    if ("response" in auth) return auth.response;
    const scenarioId = new URL(request.url).searchParams.get("scenarioId") ?? "";
    if (!scenarioId) return fail("scenarioId is required", 400, "MISSING_SCENARIO");
    const items = await db.scenarioMedia.findMany({
      where: { scenarioId },
      orderBy: [{ order: "asc" }, { createdAt: "asc" }],
    });
    return ok({ items });
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const auth = await requireAction("edit");
    if ("response" in auth) return auth.response;

    const form = await request.formData().catch(() => null);
    if (!form) return fail("Expected multipart form data");
    const file = form.get("file");
    const scenarioId = String(form.get("scenarioId") ?? "");
    if (!(file instanceof File)) return fail("No file was uploaded");
    if (file.size > MAX_BYTES) return fail("File is larger than 24 MB", 413, "TOO_LARGE");

    const kind = ALLOWED[file.type];
    if (!kind) return fail("Only JPEG, PNG, WebP, SVG, MP4, WebM or audio files are accepted", 415, "UNSUPPORTED_TYPE");

    const scenario = await db.fireScenario.findFirst({ where: { id: scenarioId, deletedAt: null } });
    if (!scenario) return fail("Scenario not found", 404, "NOT_FOUND");

    const extension = (file.name.split(".").pop() ?? "bin").toLowerCase().replace(/[^a-z0-9]/g, "");
    const fileName = `${randomUUID()}.${extension || "bin"}`;
    const uploadDir = path.join(process.cwd(), "public", "simulations", "uploads");

    try {
      await mkdir(uploadDir, { recursive: true });
      await writeFile(path.join(uploadDir, fileName), Buffer.from(await file.arrayBuffer()));
    } catch (error) {
      console.error("[media] write failed", error);
      return fail(
        "The local filesystem is read-only here. Use an external media URL instead.",
        501,
        "READ_ONLY_FS",
      );
    }

    const url = `/simulations/uploads/${fileName}`;
    const media = await db.scenarioMedia.create({
      data: {
        scenarioId,
        type: kind,
        url,
        alt: file.name,
        altAr: file.name,
        isPlaceholder: false,
        createdBy: auth.user.id,
      },
    });

    return ok(media, { status: 201 });
  });
}
