import { FIRE_BOOK_IMAGES } from "@/lib/simulations/fire-book-images";

/** Serves approved SAF02 fire-book page images at /fire-book/page-*.jpg */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  const { file } = await params;
  const encoded = FIRE_BOOK_IMAGES[file];
  if (!encoded) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(encoded, "base64"), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
