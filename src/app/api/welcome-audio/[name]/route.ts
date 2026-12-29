import { readFile } from "node:fs/promises";
import path from "node:path";
const names = new Set(["welcome-fire-ar","welcome-fire-en","welcome-driving-ar","welcome-driving-en"]);
export async function GET(req: Request, { params }: { params: Promise<{name:string}> }) {
  const { name } = await params;
  if (!names.has(name)) return new Response("Not found", { status: 404 });
  const data = await readFile(path.join(process.cwd(), "src/lib/welcome-audio", `${name}.txt`), "utf8");
  const audio = Buffer.from(data, "base64");
  const headers: Record<string, string> = {
    "Content-Type": "audio/mpeg",
    "Cache-Control": "public, max-age=31536000, immutable",
    "Accept-Ranges": "bytes",
  };
  // Range support so playback can start progressively instead of
  // waiting for the whole file (slow trainee connections).
  const range = req.headers.get("range");
  const match = range?.match(/^bytes=(\d*)-(\d*)$/);
  if (match && (match[1] !== "" || match[2] !== "")) {
    let start: number;
    let end: number;
    if (match[1] === "") {
      const suffix = Number(match[2]);
      start = Math.max(0, audio.length - suffix);
      end = audio.length - 1;
    } else {
      start = Number(match[1]);
      end = match[2] === "" ? audio.length - 1 : Math.min(Number(match[2]), audio.length - 1);
    }
    if (start > end || start >= audio.length) {
      return new Response(null, {
        status: 416,
        headers: { ...headers, "Content-Range": `bytes */${audio.length}` },
      });
    }
    const chunk = audio.subarray(start, end + 1);
    return new Response(chunk, {
      status: 206,
      headers: {
        ...headers,
        "Content-Range": `bytes ${start}-${end}/${audio.length}`,
        "Content-Length": String(chunk.length),
      },
    });
  }
  return new Response(audio, {
    headers: { ...headers, "Content-Length": String(audio.length) },
  });
}
