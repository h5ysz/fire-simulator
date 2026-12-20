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
  const qrRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      setEntry(await api.get<EntryQr>("/api/simulations/my-entry-qr"));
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
  const url = `${origin}${entry.path}${course ? `&course=${course}` : ""}`;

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
        link.download = `gcc-lab-entry-qr-${course || "all"}.png`;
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
          <div className="mt-3 flex flex-wrap justify-center gap-1.5 sm:justify-start" role="group" aria-label={t("QR course", "دورة الباركود")}>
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
          <p className="mt-2 text-xs leading-relaxed subtle">
            {t(
              "Trainees who scan this QR are registered under your name; their results appear in your account only.",
              "المتدربون الذين يمسحون هذا الباركود يُسجَّلون باسمك، وتظهر نتائجهم في حسابك فقط.",
            )}
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2 sm:col-span-2 lg:justify-end">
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
            GCC LAB — {entry.trainerName} · {course === "driving" ? t("Defensive Driving", "القيادة الوقائية") : course === "fire" ? t("Fire Safety", "سلامة الحرائق") : t("All courses", "كل الدورات")}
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
