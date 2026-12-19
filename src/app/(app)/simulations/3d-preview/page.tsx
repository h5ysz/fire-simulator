import Link from "next/link";
import { Simulator3DLoader } from "@/components/sim3d/simulator-loader";

// Staff-only preview of the interactive 3D simulators. Lives under the
// authenticated (app) layout, so trainees never reach it; the trainee
// flow mounts the same component inside the attempt runner.
// Room selector: ?room=kitchen (default) | ?room=panel | ?room=transformer | ?room=warehouse | ?room=gas-station | ?room=industrial | ?room=archive
const ROOMS = {
  kitchen: {
    scenarioCode: "KITCHEN_OIL_FIRE",
    titleAr: "معاينة المحاكي ثلاثي الأبعاد — غرفة المطبخ — حريق زيت الطهي",
    titleEn: "3D simulator preview — Kitchen room",
    descEn:
      "3D simulator preview (staff only) — kitchen cooking-oil fire, wet-chemical extinguisher.",
    tabAr: "المطبخ",
    tabEn: "Kitchen",
  },
  panel: {
    scenarioCode: "ELECTRICAL_PANEL_FIRE",
    titleAr: "معاينة المحاكي ثلاثي الأبعاد — غرفة لوحات الكهرباء",
    titleEn: "3D simulator preview — Electrical panel room",
    descEn:
      "3D simulator preview (staff only) — electrical panel room: alarm, isolate, choose CO₂/ABC/water, arc-flash zone, withdrawal.",
    tabAr: "لوحات الكهرباء",
    tabEn: "Electrical panel",
  },
  transformer: {
    scenarioCode: "ELECTRICAL_TRANSFORMER_FIRE",
    titleAr: "معاينة المحاكي ثلاثي الأبعاد — ساحة المحولات الكهربائية",
    titleEn: "3D simulator preview — Transformer yard",
    descEn:
      "3D simulator preview (staff only) — transformer yard: alarm, isolate the transformer, choose CO₂/ABC/water, safety barrier, withdrawal via the gate.",
    tabAr: "ساحة المحولات",
    tabEn: "Transformer yard",
  },
  warehouse: {
    scenarioCode: "WAREHOUSE_FIRE",
    titleAr: "معاينة المحاكي ثلاثي الأبعاد — حريق كرتون في مستودع تخزين",
    titleEn: "3D simulator preview — Cardboard warehouse fire",
    descEn:
      "3D simulator preview (staff only) — cardboard warehouse: alarm along the wall, confirm exits, choose water/ABC/CO₂/wet chemical, parked forklift, roller shutter and flammable paint/solvent store temptations, withdrawal through the fire door.",
    tabAr: "المستودع",
    tabEn: "Warehouse",
  },
  "gas-station": {
    scenarioCode: "GASOLINE_FIRE",
    titleAr: "معاينة المحاكي ثلاثي الأبعاد — محطة البنزين",
    titleEn: "3D simulator preview — Gas station",
    descEn:
      "3D simulator preview (staff only) — petrol pump fire: evacuate customers upwind, alarm, remote fuel emergency stop, choose foam/ABC/CO₂/water, vehicle temptation, spreading-pool withdrawal.",
    tabAr: "محطة البنزين",
    tabEn: "Gas station",
  },
  industrial: {
    scenarioCode: "INDUSTRIAL_EQUIPMENT_FIRE",
    titleAr: "معاينة المحاكي ثلاثي الأبعاد — المنطقة الصناعية — عمال إلى نقطة التجمع",
    titleEn: "3D simulator preview — Industrial area",
    descEn:
      "3D simulator preview (staff only) — hydraulic unit at the end of line 3 spraying oil mist: e-stop, direct operators/workers to muster, alarm, isolate, call fire service, headcount + report the missing worker, choose ABC/foam/CO₂/wet chemical/water.",
    tabAr: "المنطقة الصناعية",
    tabEn: "Industrial area",
  },
  archive: {
    scenarioCode: "WOODEN_ROOM_FIRE",
    titleAr: "معاينة المحاكي ثلاثي الأبعاد — إخلاء قاعة الأرشيف العامة — الممر يمتلئ دخانًا",
    titleEn: "3D simulator preview — Public archive hall evacuation — the corridor fills with smoke",
    descEn:
      "3D simulator preview (staff only) — public archive hall evacuation: alarm and shout directions, wheelchair visitor, hidden child and mother, clerk going back for documents, filming/lift visitors, main exit cut by smoke so reroute to the side step-free exit, door containment, call the fire service, water/ABC only last.",
    tabAr: "قاعة الأرشيف العامة",
    tabEn: "Public archive hall",
  },
} as const;

type PreviewRoom = keyof typeof ROOMS;

export default async function Simulator3DPreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ room?: string }>;
}) {
  const { room } = await searchParams;
  const activeRoom: PreviewRoom =
    room === "panel" || room === "transformer" || room === "warehouse" || room === "gas-station" || room === "industrial" || room === "archive"
      ? room
      : "kitchen";
  const active = ROOMS[activeRoom];
  const tab =
    "rounded-full px-3.5 py-1.5 text-sm font-extrabold transition";
  const activeTab = "bg-burgundy-deep text-white";
  const inactiveTab = "bg-black/5 text-muted hover:bg-black/10";
  return (
    <main className="mx-auto w-full max-w-6xl px-3 py-4 sm:px-5">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold text-burgundy-deep">
            {active.titleAr} · {active.titleEn}
          </h1>
          <p className="text-sm text-muted">{active.descEn}</p>
        </div>
        <span className="rounded-full bg-amber/15 px-3 py-1 text-xs font-bold text-amber">
          نسخة تجريبية للمعاينة · Preview
        </span>
      </div>
      <nav className="dark-scene-ui mb-3 flex flex-wrap gap-2" aria-label="Preview room">
        {(Object.keys(ROOMS) as PreviewRoom[]).map((key) => (
          <Link
            key={key}
            href={`/simulations/3d-preview?room=${key}`}
            className={`${tab} ${key === activeRoom ? activeTab : inactiveTab}`}
          >
            {ROOMS[key].tabAr} · {ROOMS[key].tabEn}
          </Link>
        ))}
      </nav>
      {/* Staff preview: restart allowed, nothing recorded. Trainees get
          the default assessment mode — one attempt, no retry. Key
          remounts the scene cleanly when switching rooms. */}
      <Simulator3DLoader
        key={active.scenarioCode}
        scenarioCode={active.scenarioCode}
        mode="preview"
      />
    </main>
  );
}
