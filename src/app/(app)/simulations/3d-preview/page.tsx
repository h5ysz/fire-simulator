import { Simulator3DLoader } from "@/components/sim3d/simulator-loader";

// Staff-only preview of the new interactive 3D simulator (kitchen pilot).
// Lives under the authenticated (app) layout, so trainees never reach it;
// the trainee flow will mount the same component inside the attempt
// runner once the event-log submission endpoint is wired up.
export default function Simulator3DPreviewPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-3 py-4 sm:px-5">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold text-burgundy-deep">
            معاينة المحاكي ثلاثي الأبعاد — غرفة المطبخ
          </h1>
          <p className="text-sm text-muted">
            3D simulator preview (staff only) — kitchen cooking-oil fire, wet-chemical extinguisher.
          </p>
        </div>
        <span className="rounded-full bg-amber/15 px-3 py-1 text-xs font-bold text-amber">
          نسخة تجريبية للمعاينة · Preview
        </span>
      </div>
      {/* Staff preview: restart allowed, nothing recorded. Trainees get
          the default assessment mode — one attempt, no retry. */}
      <Simulator3DLoader scenarioCode="KITCHEN_OIL_FIRE" mode="preview" />
    </main>
  );
}
