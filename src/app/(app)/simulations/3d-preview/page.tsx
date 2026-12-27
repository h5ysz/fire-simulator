import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getSessionUser } from "@/lib/auth/session";
import { Simulator3DLoader } from "@/components/sim3d/simulator-loader";
import { loadSimulatorDefaults } from "@/lib/simulations/settings";

// Staff-only preview of the interactive 3D simulators. Lives under the
// authenticated (app) layout, so trainees never reach it; the trainee
// flow mounts the same component inside the attempt runner.
// No ?room= (or an unknown one) shows the trainer room/course chooser
// first and mounts no simulator. Explicit ?room=kitchen|panel|transformer|
// warehouse|gas-station|industrial|archive|driving opens that room.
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
  driving: {
    scenarioCode: "DEFENSIVE_DRIVING",
    titleAr: "معاينة المدرب — القيادة الوقائية (رحلة واحدة من الركوب إلى الوصول)",
    titleEn: "Trainer preview — Defensive Driving (one journey, get in to arrive)",
    descEn:
      "Defensive Driving preview (staff only, SAF18): seatbelt and mirrors, following distance, indicators and mirror checks, traffic light and signs, speed bump, pedestrian, phone, rain, overtaking blind spot — collisions end the journey. Unlimited, nothing recorded.",
    tabAr: "🚗 القيادة الوقائية",
    tabEn: "Defensive Driving",
  },
} as const;

type PreviewRoom = keyof typeof ROOMS;

const ROOM_META: Record<PreviewRoom, { icon: string; duration: string; descAr: string }> = {
  kitchen: { icon: "🍳", duration: "3:00", descAr: "حريق زيت طهي في المقلاة وطفاية كيميائية رطبة على الحامل ومحبس غاز." },
  panel: { icon: "⚡", duration: "3:00", descAr: "إنذار وعزل القاطع واختيار الطفاية الصحيحة للوحة كهرباء مشتعلة." },
  transformer: { icon: "🔌", duration: "4:00", descAr: "عزل من غرفة التحكم أو الفني مع إبلاغ التحكم والبقاء خلف الحاجز." },
  warehouse: { icon: "📦", duration: "4:00", descAr: "حريق كراتين ومواد قابلة للاشتعال موسومة ورافعة وباب رولر." },
  "gas-station": { icon: "⛽", duration: "4:00", descAr: "إخلاء العملاء عكس الريح ثم الإنذار وإيقاف الوقود الطارئ والإطفاء." },
  industrial: { icon: "🏭", duration: "5:00", descAr: "توجيه العمال إلى نقطة التجمع وعدّ الحضور والإبلاغ عن المفقود." },
  archive: { icon: "🗂️", duration: "5:00", descAr: "إخلاء جمهور وكرسي متحرك وطفل مختبئ مع دخان قد يقطع المخرج الرئيسي." },
  driving: { icon: "🚗", duration: "7:00", descAr: "رحلة واحدة من الركوب وربط الحزام إلى الوصول بسلام." },
};

const FIRE_ROOMS: PreviewRoom[] = [
  "kitchen",
  "panel",
  "transformer",
  "warehouse",
  "gas-station",
  "industrial",
  "archive",
];

export default async function Simulator3DPreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ room?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN" && user.role !== "TRAINER") redirect("/dashboard");
  const { room } = await searchParams;
  const activeRoom: PreviewRoom | null =
    room !== undefined && room in ROOMS ? (room as PreviewRoom) : null;
  const active = activeRoom ? ROOMS[activeRoom] : null;
  const welcomeVoiceEnabled = activeRoom ? (await loadSimulatorDefaults()).welcomeVoiceEnabled : true;
  const tab =
    "rounded-full px-3.5 py-1.5 text-sm font-extrabold transition";
  const activeTab = "bg-burgundy-deep text-white";
  const inactiveTab = "bg-black/5 text-muted hover:bg-black/10";
  if (!activeRoom || !active) {
    const card = (key: PreviewRoom) => (
      <Link
        key={key}
        href={`/simulations/3d-preview?room=${key}`}
        className="group flex min-h-36 flex-col rounded-3xl border border-black/10 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-burgundy-deep/40 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-burgundy-deep sm:p-5"
      >
        <span className="mb-3 flex items-start justify-between gap-3">
          <span className="text-3xl" aria-hidden="true">{ROOM_META[key].icon}</span>
          <span className="rounded-full bg-black/5 px-2.5 py-1 text-xs font-extrabold text-muted">
            ⏱ {ROOM_META[key].duration}
          </span>
        </span>
        <span className="text-lg font-extrabold text-burgundy-deep">{ROOMS[key].tabAr}</span>
        <span className="text-sm font-bold text-muted" dir="ltr">{ROOMS[key].tabEn}</span>
        <span className="mt-2 text-sm leading-6 text-muted">{ROOM_META[key].descAr}</span>
        <span className="mt-auto pt-4 text-sm font-extrabold text-burgundy-deep">
          افتح المعاينة ← <span dir="ltr">Open preview</span>
        </span>
      </Link>
    );
    return (
      <main className="mx-auto w-full max-w-6xl px-3 py-4 sm:px-5 sm:py-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-burgundy-deep sm:text-3xl">
              معاينة كمدرب — اختر الغرفة أو الدورة
            </h1>
            <p className="mt-1 text-sm font-bold text-muted" dir="ltr">
              Trainer preview — choose a room or course
            </p>
          </div>
          <span className="rounded-full bg-amber/15 px-3 py-1.5 text-xs font-bold text-amber">
            بلا حد، لا تُستهلك محاولة ولا تُسجَّل نتيجة · Unlimited, nothing recorded
          </span>
        </div>

        <section aria-labelledby="fire-preview-heading">
          <h2 id="fire-preview-heading" className="mb-3 text-lg font-extrabold">
            🔥 سلامة الحرائق · <span dir="ltr">Fire Safety</span>
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {FIRE_ROOMS.map(card)}
          </div>
        </section>

        <section aria-labelledby="driving-preview-heading" className="mt-7">
          <h2 id="driving-preview-heading" className="mb-3 text-lg font-extrabold">
            🚗 القيادة الوقائية · <span dir="ltr">Defensive Driving</span>
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{card("driving")}</div>
        </section>
      </main>
    );
  }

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
          معاينة كمدرب — بلا حد، لا تُستهلك محاولة ولا تُسجَّل نتيجة · Trainer preview — unlimited, nothing recorded
        </span>
      </div>
      <nav className="dark-scene-ui mb-3 flex flex-wrap gap-2" aria-label="Preview room">
        <Link href="/simulations/3d-preview" className={`${tab} bg-burgundy-deep/10 text-burgundy-deep hover:bg-burgundy-deep/20`}>
          ← كل الغرف والدورات · All rooms
        </Link>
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
      {activeRoom === "driving" ? (
        <iframe
          title="Defensive Driving Simulator — محاكي القيادة الوقائية"
          src={`/driving-simulator.html?mode=preview&lang=${(await cookies()).get("fs_lang")?.value === "en" ? "en" : "ar"}${welcomeVoiceEnabled ? "" : "&welcome=0"}`}
          className="h-[calc(100dvh-190px)] min-h-[540px] w-full rounded-2xl border-0 bg-[#0a1220] shadow-sm"
          allow="fullscreen"
        />
      ) : (
        <Simulator3DLoader
          key={active.scenarioCode}
          scenarioCode={active.scenarioCode}
          mode="preview"
          welcomeVoiceEnabled={welcomeVoiceEnabled}
        />
      )}
    </main>
  );
}
