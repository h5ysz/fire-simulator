import { readFile } from "node:fs/promises";
import path from "node:path";
const names = new Set(["welcome-fire-ar","welcome-fire-en","welcome-driving-ar","welcome-driving-en"]);
export async function GET(_req: Request, { params }: { params: Promise<{name:string}> }) {
  const { name } = await params;
  if (!names.has(name)) return new Response("Not found", { status: 404 });
  const data = await readFile(path.join(process.cwd(), "src/lib/welcome-audio", `${name}.txt`), "utf8");
  return new Response(Buffer.from(data, "base64"), { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=31536000, immutable" } });
}
