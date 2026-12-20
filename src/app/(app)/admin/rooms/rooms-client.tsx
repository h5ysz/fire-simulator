"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import {
  Check,
  DoorOpen,
  ExternalLink,
  Lock,
  Plus,
  RefreshCw,
  Volume2,
  VolumeX,
  Users,
} from "lucide-react";
import { Badge, Button, Card, EmptyState, Input, Label, SectionTitle, Stat } from "@/components/ui";
import { api } from "@/lib/client/api";
import { useI18n } from "@/lib/i18n/context";

interface RoomScenario {
  id: string;
  refNumber: string;
  title: string;
  titleAr: string;
  status: string;
  isActive: boolean;
}

interface RoomRow {
  id: string;
  refNumber: string;
  code: string;
  name: string;
  nameAr: string;
  description: string | null;
  descriptionAr: string | null;
  isOpen: boolean;
  soundEnabled: boolean;
  openedAt: string | null;
  closedAt: string | null;
  scenarios: RoomScenario[];
  traineesEntered: number;
  attempts: number;
  results: number;
  passRate: number | null;
}

const EMPTY_ROOM = { code: "", name: "", nameAr: "", description: "", descriptionAr: "" };

export function RoomsClient({ currentUserName }: { currentUserName: string }) {
  const { t, isAr } = useI18n();
  const [rooms, setRooms] = useState<RoomRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY_ROOM });
  const [formError, setFormError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [projectorQr, setProjectorQr] = useState(false);
  const [origin, setOrigin] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRooms(await api.get<RoomRow[]>("/api/admin/rooms"));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not load rooms.", "تعذر تحميل الغرف."));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const stats = useMemo(
    () => ({
      open: rooms.filter((room) => room.isOpen).length,
      closed: rooms.filter((room) => !room.isOpen).length,
      attempts: rooms.reduce((sum, room) => sum + room.attempts, 0),
      trainees: rooms.reduce((sum, room) => sum + room.traineesEntered, 0),
    }),
    [rooms],
  );

  async function toggle(room: RoomRow) {
    setBusy(room.id);
    setError(null);
    try {
      await api.patch(`/api/admin/rooms/${room.id}`, { isOpen: !room.isOpen });
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not change room state.", "تعذر تغيير حالة الغرفة."));
    } finally {
      setBusy(null);
    }
  }

  async function toggleRoomSound(room: RoomRow) {
    setBusy(room.id);
    setError(null);
    try {
      await api.patch(`/api/admin/rooms/${room.id}`, { soundEnabled: !room.soundEnabled });
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not change room audio.", "تعذر تغيير صوت الغرفة."));
    } finally {
      setBusy(null);
    }
  }

  async function createRoom(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    setCreated(null);
    setBusy("new");
    try {
      const room = await api.post<RoomRow>("/api/admin/rooms", form);
      setForm({ ...EMPTY_ROOM });
      setCreated(room.nameAr);
      await load();
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : t("Could not create room.", "تعذر إنشاء الغرفة."));
    } finally {
      setBusy(null);
    }
  }

  async function downloadQr() {
    const svg = document.querySelector<HTMLDivElement>("[data-trainee-entry-qr] svg");
    if (!svg) return;

    const serialized = new XMLSerializer().serializeToString(svg);
    const svgBlob = new Blob([serialized], { type: "image/svg+xml;charset=utf-8" });
    const svgUrl = URL.createObjectURL(svgBlob);
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      const scale = 4;
      canvas.width = 132 * scale;
      canvas.height = 132 * scale;
      const context = canvas.getContext("2d");
      if (!context) {
        URL.revokeObjectURL(svgUrl);
        return;
      }
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (!blob) {
          URL.revokeObjectURL(svgUrl);
          return;
        }
        const pngUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = pngUrl;
        link.download = "gcc-lab-trainee-entry-qr.png";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(pngUrl);
        URL.revokeObjectURL(svgUrl);
      }, "image/png");
    };
    image.src = svgUrl;
  }

  async function openProjectorView() {
    setProjectorQr(true);
    try {
      await document.documentElement.requestFullscreen?.();
    } catch {
      // Browser policy may deny fullscreen; the in-page projector view still works.
    }
  }

  async function copyEntry() {
    const url = `${origin || window.location.origin}/simulate`;
    await navigator.clipboard.writeText(url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-ember">
            {t("Simulation control", "التحكم في المحاكاة")}
          </p>
          <h1 className="mt-1 text-2xl font-black text-white">{t("Simulation rooms", "غرف المحاكاة")}</h1>
          <p className="mt-1 text-sm subtle">
            {t(
              "You are the only person who can open or close a room. Closing a room stops new attempts and keeps every previous result.",
              "أنت وحدك من يفتح الغرف ويغلقها. الإغلاق يوقف المحاولات الجديدة ويحتفظ بكل النتائج السابقة.",
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => void load()} disabled={loading}>
            <RefreshCw className="h-4 w-4" />
            {t("Refresh", "تحديث")}
          </Button>
          <Link href="/admin/tests">
            <Button variant="secondary">
              {t("Optional individual links", "روابط فردية اختيارية")}
              <ExternalLink className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={t("Open rooms", "غرف مفتوحة")} value={stats.open} tone="mint" />
        <Stat label={t("Closed rooms", "غرف مغلقة")} value={stats.closed} tone="slate" />
        <Stat label={t("Trainees entered", "متدربون دخلوا")} value={stats.trainees} tone="sky" />
        <Stat label={t("Total attempts", "إجمالي المحاولات")} value={stats.attempts} tone="amber" />
      </div>

      <Card className="grid gap-4 p-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center qr-entry-card">
        <div data-trainee-entry-qr className="justify-self-center rounded-xl border border-line-soft bg-white p-3 shadow-sm">
          <QRCodeSVG
            value={origin ? `${origin}/simulate` : "/simulate"}
            size={132}
            level="M"
            bgColor="#ffffff"
            fgColor="#751928"
            marginSize={2}
            title={t("GCC LAB fixed trainee entry QR", "باركود دخول المتدربين الثابت لمختبر الخليج")}
          />
        </div>
        <div className="w-full min-w-0 text-center sm:text-start">
          <p className="text-sm font-bold leading-relaxed text-slate-200">{t("Fixed trainee entry QR and link", "باركود ورابط دخول المتدربين الثابت")}</p>
          <p className="mt-1 break-all text-sm font-mono leading-relaxed text-sky" dir="ltr">
            {origin ? `${origin}/simulate` : "/simulate"}
          </p>
          <p className="mt-2 text-xs leading-relaxed subtle">
            {t("Print or display this QR. Trainees scan it, register their own details, and see only open rooms.", "اطبع الباركود أو اعرضه؛ يمسحه المتدربون، ويسجّلون بياناتهم بأنفسهم، ويرون الغرف المفتوحة فقط.")}
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2 sm:col-span-2 lg:justify-end">
          <Button onClick={() => void openProjectorView()} variant="primary">
            {t("Project QR", "عرض الباركود للبروجيكتور")}
          </Button>
          <Button onClick={() => void downloadQr()} variant="secondary">
            {t("Download QR", "تنزيل الباركود")}
          </Button>
          <Button onClick={() => window.print()} variant="secondary">
            {t("Print QR", "طباعة الباركود")}
          </Button>
          <Button onClick={() => void copyEntry()} variant={copied ? "primary" : "secondary"}>
            {copied ? <Check className="h-4 w-4" /> : <ExternalLink className="h-4 w-4" />}
            {copied ? t("Copied", "تم النسخ") : t("Copy link", "نسخ الرابط")}
          </Button>
        </div>
      </Card>

      {projectorQr && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(event) => { if (event.target === event.currentTarget) setProjectorQr(false); }}
          className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-white px-6 py-8 text-burgundy-deep"
        >
          <button
            type="button"
            onClick={() => {
              setProjectorQr(false);
              void document.exitFullscreen?.().catch(() => undefined);
            }}
            className="absolute end-5 top-5 rounded-xl border border-line px-4 py-2 text-sm font-bold text-burgundy hover:bg-burgundy-pale"
          >
            {t("Exit display", "إنهاء العرض")}
          </button>
          <p className="mb-4 text-center text-lg font-bold sm:text-xl">GCC LAB — {t("Virtual Fire Training", "التدريب والمحاكاة الافتراضية للحرائق")}</p>
          <div className="rounded-3xl border-2 border-burgundy/20 bg-white p-5 shadow-[0_20px_70px_-30px_rgba(74,15,30,0.45)] sm:p-7">
              <QRCodeSVG
              value={origin ? `${origin}/simulate` : "/simulate"}
              size={440}
              level="M"
              bgColor="#ffffff"
              fgColor="#751928"
              marginSize={3}
              title={t("Scan to enter the GCC LAB fire simulator", "امسح للدخول إلى محاكي سلامة الحرائق")}
            />
          </div>
          <h2 className="mt-5 text-center text-2xl font-black sm:text-3xl">{t("Scan to enter", "امسح للدخول")}</h2>
          <p className="mt-2 text-center text-sm text-burgundy-deep/70 sm:text-base" dir="ltr">
            {origin ? `${origin}/simulate` : "/simulate"}
          </p>
        </div>
      )}

      {error && <p className="rounded-xl bg-rose/10 p-3 text-sm text-rose">{error}</p>}

      {loading ? (
        <p className="text-sm subtle">{t("Loading rooms…", "جارٍ تحميل الغرف…")}</p>
      ) : rooms.length === 0 ? (
        <EmptyState
          title={t("No rooms yet", "لا توجد غرف بعد")}
          hint={t("Create the first simulation room below.", "أنشئ أول غرفة محاكاة أدناه.")}
          icon={<DoorOpen className="h-6 w-6" />}
        />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {rooms.map((room) => (
            <Card key={room.id} className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-bold text-white">{isAr ? room.nameAr : room.name}</h2>
                    <Badge tone={room.isOpen ? "mint" : "slate"}>
                      {room.isOpen ? t("OPEN", "مفتوحة") : t("CLOSED", "مغلقة")}
                    </Badge>
                    <Badge tone={room.soundEnabled ? "sky" : "amber"}>
                      {room.soundEnabled ? t("Audio on", "الصوت يعمل") : t("Audio muted", "الصوت مكتوم")}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[11px] font-mono text-slate-500" dir="ltr">
                    {room.refNumber} · {room.code}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant={room.isOpen ? "danger" : "primary"}
                    onClick={() => void toggle(room)}
                    disabled={busy === room.id}
                    loading={busy === room.id}
                  >
                    {room.isOpen ? <Lock className="h-4 w-4" /> : <DoorOpen className="h-4 w-4" />}
                    {room.isOpen ? t("Close room", "إغلاق الغرفة") : t("Open room", "فتح الغرفة")}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => void toggleRoomSound(room)}
                    disabled={busy === room.id}
                    aria-label={room.soundEnabled ? t("Mute room audio", "كتم صوت الغرفة") : t("Enable room audio", "تشغيل صوت الغرفة")}
                    title={room.soundEnabled ? t("Mute audio for all trainees in this room", "اكتم الصوت عن جميع المتدربين في هذه الغرفة") : t("Enable audio for trainees in this room", "فعّل الصوت للمتدربين في هذه الغرفة")}
                  >
                    {room.soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-amber" />}
                    {room.soundEnabled ? t("Mute audio", "كتم الصوت") : t("Enable audio", "تشغيل الصوت")}
                  </Button>
                </div>
              </div>

              <p className="text-sm subtle">{isAr ? room.descriptionAr ?? room.description : room.description ?? room.descriptionAr}</p>

              <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <div className="rounded-lg bg-white/5 p-2">
                  <p className="text-slate-500">{t("Entered", "داخلون")}</p>
                  <p className="mt-0.5 font-bold text-white">{room.traineesEntered}</p>
                </div>
                <div className="rounded-lg bg-white/5 p-2">
                  <p className="text-slate-500">{t("Attempts", "المحاولات")}</p>
                  <p className="mt-0.5 font-bold text-white">{room.attempts}</p>
                </div>
                <div className="rounded-lg bg-white/5 p-2">
                  <p className="text-slate-500">{t("Results", "النتائج")}</p>
                  <p className="mt-0.5 font-bold text-white">{room.results}</p>
                </div>
                <div className="rounded-lg bg-white/5 p-2">
                  <p className="text-slate-500">{t("Pass rate", "نسبة النجاح")}</p>
                  <p className="mt-0.5 font-bold text-white">{room.passRate == null ? "—" : `${room.passRate}%`}</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {room.scenarios.length === 0 ? (
                  <span className="text-xs text-amber">
                    {t("No published scenario in this room", "لا يوجد سيناريو منشور في هذه الغرفة")}
                  </span>
                ) : (
                  room.scenarios.map((scenario) => (
                    <Badge key={scenario.id} tone={scenario.status === "PUBLISHED" && scenario.isActive ? "sky" : "slate"}>
                      {scenario.refNumber} · {isAr ? scenario.titleAr : scenario.title}
                    </Badge>
                  ))
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Card className="space-y-4 p-5">
        <SectionTitle
          title={t("Add a simulation room", "إضافة غرفة محاكاة")}
          subtitle={t("New rooms start closed until you open them.", "الغرف الجديدة تبدأ مغلقة حتى تفتحها أنت.")}
        />
        <form onSubmit={(event) => void createRoom(event)} className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>{t("Room code", "رمز الغرفة")}</Label>
            <Input
              value={form.code}
              onChange={(event) => setForm({ ...form, code: event.target.value })}
              placeholder={isAr ? "TRANSFORMER_YARD" : "TRANSFORMER_YARD"}
              dir="ltr"
            />
          </div>
          <div className="space-y-1.5">
            <Label>{t("English name", "الاسم بالإنجليزية")}</Label>
            <Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>{t("Arabic name", "الاسم بالعربية")}</Label>
            <Input value={form.nameAr} onChange={(event) => setForm({ ...form, nameAr: event.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>{t("English description", "الوصف بالإنجليزية")}</Label>
            <Input value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>{t("Arabic description", "الوصف بالعربية")}</Label>
            <Input value={form.descriptionAr} onChange={(event) => setForm({ ...form, descriptionAr: event.target.value })} />
          </div>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <Button type="submit" loading={busy === "new"} disabled={busy === "new"}>
              <Plus className="h-4 w-4" />
              {t("Create room", "إنشاء الغرفة")}
            </Button>
            {formError && <span className="text-sm text-rose">{formError}</span>}
            {created && (
              <span className="text-sm text-mint">
                <Users className="me-1 inline h-4 w-4" />
                {t("Created", "تم إنشاء")}: {created}
              </span>
            )}
          </div>
        </form>
        <p className="text-[11px] subtle">
          {t("Signed in as", "مسجّل الدخول كـ")}: {currentUserName}
        </p>
      </Card>
    </div>
  );
}
