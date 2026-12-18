import Link from "next/link";
import { Simulator3DLoader } from "@/components/sim3d/simulator-loader";

// Staff-only preview of the interactive 3D simulators. Lives under the
// authenticated (app) layout, so trainees never reach it; the trainee
// flow mounts the same component inside the attempt runner.
// Room selector: ?room=kitchen (default) | ?room=panel
export default async function Simulator3DPreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ room?: string }>;
}) {
  const { room } = await searchParams;
  const isPanel = room === "panel";
  const scenarioCode = isPanel ? "ELECTRICAL_PANEL_FIRE" : "KITCHEN_OIL_FIRE";
  const tab =
    "rounded-full px-3.5 py-1.5 text-sm font-extrabold transition";
  const active = "bg-burgundy-deep text-white";
  const inactive = "bg-black/5 text-muted hover:bg-black/10";
  return (
    <main className="mx-auto w-full max-w-6xl px-3 py-4 sm:px-5">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold text-burgundy-deep">
            {isPanel
              ? "معاينة المحاكي ثلاثي الأبعاد — غرفة لوحات الكهرباء"
              : "معاينة المحاكي ثلاثي الأبعاد — غرفة المطبخ"}
          </h1>
          <p className="text-sm text-muted">
            {isPanel
              ? "3D simulator preview (staff only) — electrical panel room: alarm, isolate, choose CO₂/ABC/water, arc-flash zone, withdrawal."
              : "3D simulator preview (staff only) — kitchen cooking-oil fire, wet-chemical extinguisher."}
          </p>
        </div>
        <span className="rounded-full bg-amber/15 px-3 py-1 text-xs font-bold text-amber">
          نسخة تجريبية للمعاينة · Preview
        </span>
      </div>
      <nav className="mb-3 flex flex-wrap gap-2" aria-label="Preview room">
        <Link href="/simulations/3d-preview?room=kitchen" className={`${tab} ${isPanel ? inactive : active}`}>
          المطبخ · Kitchen
        </Link>
        <Link href="/simulations/3d-preview?room=panel" className={`${tab} ${isPanel ? active : inactive}`}>
          لوحات الكهرباء · Electrical panel
        </Link>
      </nav>
      {/* Staff preview: restart allowed, nothing recorded. Trainees get
          the default assessment mode — one attempt, no retry. Key
          remounts the scene cleanly when switching rooms. */}
      <Simulator3DLoader key={scenarioCode} scenarioCode={scenarioCode} mode="preview" />
    </main>
  );
}
