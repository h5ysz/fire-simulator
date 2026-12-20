"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Check, Download, ExternalLink, Printer, Projector, RefreshCw } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { api } from "@/lib/client/api";
import { useI18n } from "@/lib/i18n/context";

interface EntryQr {
  code: string | null;
  path: string;
  trainerName: string;
}

interface CourseSession {
  id: string;
  course: "FIRE" | "DRIVING";
  period: "MORNING" | "EVENING";
  sessionDate: string;
  status: "OPEN" | "CLOSED";
  traineeCount: number;
}

/**
 * The trainer's own fixed entry QR. Trainees who scan it are attributed to
 * this trainer. The code can be regenerated (old QR stops working for new
 * entries); the projector view polls so it always shows the current code.
 */
export function TrainerEntryQr() {
  const { t } = useI18n();
  const [entry, setEntry] = useState<EntryQr | null>(null);
  const [origin, setOrigin] = useState("");
  const [projector, setProjector] = useState(false);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [course, setCourse] = useState<"" | "fire" | "driving">("");
  const [active, setActive] = useState<CourseSession | null>(null);
  const [today, setToday] = useState("");
  const [openCourse, setOpenCourse] = useState<"FIRE" | "DRIVING">("FIRE");
  const [openPeriod, setOpenPeriod] = useState<"MORNING" | "EVENING">(() => {
    const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
    return hour < 14 ? "MORNING" : "EVENING";
  });
  const [sessionBusy, setSessionBusy] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const qrRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      setEntry(await api.get<EntryQr>("/api/simulations/my-entry-qr"));
      const session = await api.get<{ active: CourseSession | null; today: string }>("/api/simulations/my-course-session");
      setActive(session.active);
      setToday(session.today);
    } catch {
      // Card simply stays hidden if the account has no entry QR.
    }
  }, []);

  useEffect(() => {
    setOrigin(window.location.origin);
    void load();
  }, [load]);

  // Projector view reflects the current code live (e.g. after regenerating
  // from another device).
  useEffect(() => {
    if (!projector) return;
    const timer = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(timer);
  }, [projector, load]);

  if (!entry) return null;
  // One fixed QR: while a course session is open it routes into that
  // session (its course wins); otherwise the manual course choice applies.
  const effectiveCourse = active ? (active.course === "DRIVING" ? "driving" : "fire") : course;
  const url = `${origin}${entry.path}${effectiveCourse ? `&course=${effectiveCourse}` : ""}`;
  const sessionLabel = active
    ? `${active.course === "DRIVING" ? t("🚗 Defensive Driving", "🚗 القيادة الوقائية") : t("🔥 Fire Safety", "🔥 سلامة الحرائق")} · ${active.period === "MORNING" ? t("Morning", "صباحية") : t("Evening", "مسائية")} · ${active.sessionDate}`
    : null;

  async function openSession() {
    setSessionBusy(true); setSessionError(null);
    try {
      const result = await api.post<{ active: CourseSession; today: string }>("/api/simulations/my-course-session", { course: openCourse, period: openPeriod });
      setActive(result.active); setToday(result.today);
    } catch (cause) {
      setSessionError(cause instanceof Error ? cause.message : t("Could not open the session.", "تعذر فتح الدورة."));
    } finally { setSessionBusy(false); }
  }

  async function closeSession() {
    if (!window.confirm(t("Close this course session? Trainees already registered keep their results in it.", "إقفال هذه الدورة؟ المتدربون المسجلون تبقى نتائجهم فيها."))) return;
    setSessionBusy(true); setSessionError(null);
    try {
      await api.patch("/api/simulations/my-course-session", { sessionId: active?.id });
      setActive(null);
    } catch (cause) {
      setSessionError(cause instanceof Error ? cause.message : t("Could not close the session.", "تعذر إقفال الدورة."));
    } finally { setSessionBusy(false); }
  }

  async function regenerate() {
    if (
      !window.confirm(
        t(
          "Regenerate your QR code? The old QR/link will stop working for new trainees. Existing results keep your name.",
          "تحديث الباركود؟ الباركود والرابط القديم سيتوقفان عن استقبال متدربين جدد، والنتائج السابقة تبقى باسمك.",
        ),
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      setEntry(await api.post<EntryQr>("/api/simulations/my-entry-qr"));
    } finally {
      setBusy(false);
    }
  }

  function download() {
    const svg = qrRef.current?.querySelector("svg");
    if (!svg) return;
    const serialized = new XMLSerializer().serializeToString(svg);
    const svgUrl = URL.createObjectURL(new Blob([serialized], { type: "image/svg+xml;charset=utf-8" }));
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 528;
      canvas.height = 528;
      const context = canvas.getContext("2d");
      if (!context) return;
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (!blob) return;
        const pngUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = pngUrl;
        link.download = `gcc-lab-entry-qr-${effectiveCourse || "all"}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(pngUrl);
        URL.revokeObjectURL(svgUrl);
      }, "image/png");
    };
    image.src = svgUrl;
  }

  async function openProjector() {
    setProjector(true);
    await load();
    try {
      await document.documentElement.requestFullscreen?.();
    } catch {
      // In-page projector view still works without fullscreen.
    }
  }

  return (
    <>
      <Card className="mt-4 grid gap-4 p-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center qr-entry-card">
        <div ref={qrRef} data-my-entry-qr className="justify-self-center rounded-xl border border-line-soft bg-white p-3 shadow-sm">
          <QRCodeSVG
            value={url}
            size={132}
            level="M"
            bgColor="#ffffff"
            fgColor="#751928"
            marginSize={2}
            title={t("My fixed trainee entry QR", "باركود دخول متدربيّ الثابت")}
          />
        </div>
        <div className="w-full min-w-0 text-center sm:text-start">
          <p className="text-sm font-bold leading-relaxed text-slate-200">
            {t("My fixed trainee entry QR", "باركود دخول متدربيّ الثابت")} — {entry.trainerName}
          </p>
          <p className="mt-1 break-all text-sm font-mono leading-relaxed text-sky" dir="ltr">{url}</p>
          <div className="no-print mt-3 rounded-xl border border-line bg-black/15 p-3 text-start">
            {active ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-mint/15 px-2.5 py-1 text-[11px] font-extrabold text-mint">{t("Session open", "الدورة مفتوحة")}</span>
                <span className="text-xs font-bold text-slate-200">{sessionLabel}</span>
                <span className="text-[11px] text-slate-400">{active.traineeCount} {t("trainees so far", "متدرب حتى الآن")}</span>
                <Button onClick={() => void closeSession()} variant="secondary" loading={sessionBusy} disabled={sessionBusy}>
                  {t("Close session", "إقفال الدورة")}
                </Button>
                <p className="w-full text-[11px] leading-relaxed text-slate-400">
                  {t("This same fixed QR now routes trainees into this session; their results are tagged to it for the group report.", "نفس هذا الباركود الثابت يوجّه المتدربين الآن لهذه الدورة، ونتائجهم تنوسم بها في التقرير الجماعي.")}
                </p>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-extrabold text-slate-200">{t("Open a course", "افتح دورة")}</span>
                <span className="text-[11px] text-slate-400">{today}</span>
                {([["FIRE", "🔥 Fire Safety", "🔥 سلامة الحرائق"], ["DRIVING", "🚗 Defensive Driving", "🚗 القيادة الوقائية"]] as const).map(([key, en, ar]) => (
                  <button key={key} type="button" onClick={() => setOpenCourse(key)} aria-pressed={openCourse === key}
                    className={openCourse === key ? "rounded-lg border border-ember/60 bg-ember/15 px-2.5 py-1.5 text-[11px] font-extrabold text-white" : "rounded-lg border border-line px-2.5 py-1.5 text-[11px] font-bold text-slate-400"}>
                    {t(en, ar)}
                  </button>
                ))}
                {([["MORNING", "Morning", "صباحية"], ["EVENING", "Evening", "مسائية"]] as const).map(([key, en, ar]) => (
                  <button key={key} type="button" onClick={() => setOpenPeriod(key)} aria-pressed={openPeriod === key}
                    className={openPeriod === key ? "rounded-lg border border-ember/60 bg-ember/15 px-2.5 py-1.5 text-[11px] font-extrabold text-white" : "rounded-lg border border-line px-2.5 py-1.5 text-[11px] font-bold text-slate-400"}>
                    {t(en, ar)}
                  </button>
                ))}
                <Button onClick={() => void openSession()} variant="primary" loading={sessionBusy} disabled={sessionBusy}>
                  {t("Open session", "افتح الدورة")}
                </Button>
                <p className="w-full text-[11px] leading-relaxed text-slate-400">
                  {t("Open the sitting first, then show this same QR: everyone who scans it joins that exact course and period.", "افتح الدورة أولًا ثم اعرض نفس الباركود: كل من يمسحه يدخل تلك الدورة والفترة بالضبط.")}
                </p>
              </div>
            )}
            {sessionError && <p className="mt-2 text-[11px] font-bold text-rose">{sessionError}</p>}
          </div>
          {!active && (
          <div className="no-print mt-3 flex flex-wrap justify-center gap-1.5 sm:justify-start" role="group" aria-label={t("QR course", "دورة الباركود")}>
            {(
              [
                ["", "All courses", "كل الدورات"],
                ["fire", "🔥 Fire Safety", "🔥 سلامة الحرائق"],
                ["driving", "🚗 Defensive Driving", "🚗 القيادة الوقائية"],
              ] as const
            ).map(([key, en, ar]) => (
              <button
                key={key || "all"}
                type="button"
                onClick={() => setCourse(key)}
                aria-pressed={course === key}
                className={
                  course === key
                    ? "rounded-lg border border-ember/60 bg-ember/15 px-2.5 py-1.5 text-[11px] font-extrabold text-white"
                    : "rounded-lg border border-line px-2.5 py-1.5 text-[11px] font-bold text-slate-400"
                }
              >
                {t(en, ar)}
              </button>
            ))}
          </div>
          )}
          <p className="mt-2 text-xs leading-relaxed subtle">
            {t(
              "Trainees who scan this QR are registered under your name; their results appear in your account only.",
              "المتدربون الذين يمسحون هذا الباركود يُسجَّلون باسمك، وتظهر نتائجهم في حسابك فقط.",
            )}
          </p>
        </div>
        <div className="no-print flex flex-wrap justify-center gap-2 sm:col-span-2 lg:justify-end">
          <Button onClick={() => void openProjector()} variant="primary">
            <Projector className="h-4 w-4" />
            {t("Project QR", "عرض الباركود للبروجيكتور")}
          </Button>
          <Button onClick={download} variant="secondary">
            <Download className="h-4 w-4" />
            {t("Download QR", "تنزيل الباركود")}
          </Button>
          <Button onClick={() => window.print()} variant="secondary">
            <Printer className="h-4 w-4" />
            {t("Print QR", "طباعة الباركود")}
          </Button>
          <Button
            onClick={() => {
              void navigator.clipboard.writeText(url);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1800);
            }}
            variant={copied ? "primary" : "secondary"}
          >
            {copied ? <Check className="h-4 w-4" /> : <ExternalLink className="h-4 w-4" />}
            {copied ? t("Copied", "تم النسخ") : t("Copy link", "نسخ الرابط")}
          </Button>
          <Button onClick={() => void regenerate()} variant="secondary" loading={busy} disabled={busy}>
            <RefreshCw className="h-4 w-4" />
            {t("Regenerate QR", "تحديث الباركود")}
          </Button>
        </div>
      </Card>

      {projector && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(event) => { if (event.target === event.currentTarget) setProjector(false); }}
          className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-white px-6 py-8 text-burgundy-deep"
        >
          <button
            type="button"
            onClick={() => {
              setProjector(false);
              void document.exitFullscreen?.().catch(() => undefined);
            }}
            className="absolute end-5 top-5 rounded-xl border border-line px-4 py-2 text-sm font-bold text-burgundy hover:bg-burgundy-pale"
          >
            {t("Exit display", "إنهاء العرض")}
          </button>
          <p className="mb-4 text-center text-lg font-bold sm:text-xl">
            GCC LAB — {entry.trainerName} · {sessionLabel ?? (course === "driving" ? t("Defensive Driving", "القيادة الوقائية") : course === "fire" ? t("Fire Safety", "سلامة الحرائق") : t("All courses", "كل الدورات"))}
          </p>
          <div className="w-[min(88vw,520px)] rounded-3xl border-2 border-burgundy/20 bg-white p-4 shadow-[0_20px_70px_-30px_rgba(74,15,30,0.45)] sm:p-7 [&>svg]:h-auto [&>svg]:w-full">
            <QRCodeSVG
              value={url}
              size={440}
              level="M"
              bgColor="#ffffff"
              fgColor="#751928"
              marginSize={3}
              title={t("Scan to enter the GCC LAB fire simulator", "امسح للدخول إلى محاكي سلامة الحرائق")}
            />
          </div>
          <h2 className="mt-5 text-center text-2xl font-black sm:text-3xl">{t("Scan to enter", "امسح للدخول")}</h2>
          <p className="mt-2 max-w-full break-all text-center text-sm text-burgundy-deep/70 sm:text-base" dir="ltr">{url}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-4 inline-flex items-center gap-2 rounded-xl border border-line px-4 py-2 text-sm font-bold text-burgundy hover:bg-burgundy-pale"
          >
            <RefreshCw className="h-4 w-4" />
            {t("Refresh QR", "تحديث العرض")}
          </button>
        </div>
      )}
    </>
  );
}
