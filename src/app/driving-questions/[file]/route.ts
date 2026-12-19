import { DRIVING_QUESTION_IMAGES } from "@/lib/simulations/driving-question-images";

/** Serves approved SAF18 slide images at /driving-questions/image*.jpg */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  const { file } = await params;
  const encoded = DRIVING_QUESTION_IMAGES[file];
  if (!encoded) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(encoded, "base64"), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
