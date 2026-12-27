import { data as fireAr } from "@/lib/welcome-audio/welcome-fire-ar";
import { data as fireEn } from "@/lib/welcome-audio/welcome-fire-en";
import { data as drivingAr } from "@/lib/welcome-audio/welcome-driving-ar";
import { data as drivingEn } from "@/lib/welcome-audio/welcome-driving-en";
const files: Record<string,string> = {"welcome-fire-ar":fireAr,"welcome-fire-en":fireEn,"welcome-driving-ar":drivingAr,"welcome-driving-en":drivingEn};
export async function GET(_req: Request, { params }: { params: Promise<{name:string}> }) {
  const { name } = await params; const data = files[name];
  if (!data) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(data, "base64"), { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=31536000, immutable" } });
}
