"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, Play } from "lucide-react";
import { Button } from "@/components/ui";
import { api, ApiError } from "@/lib/client/api";
import { useI18n } from "@/lib/i18n/context";

const ERROR_TEXT: Record<string, { en: string; ar: string }> = {
  LINK_EXPIRED: { en: "This link has expired.", ar: "انتهت صلاحية هذا الرابط." },
  LINK_REVOKED: { en: "This link has been revoked.", ar: "تم إلغاء هذا الرابط." },
  LINK_COMPLETED: { en: "This test is already completed.", ar: "تم إكمال هذا الاختبار مسبقاً." },
  NOT_PUBLISHED: { en: "The scenario is not available.", ar: "السيناريو غير متاح." },
};

export function StartTestButton({ token, resume }: { token: string; resume: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      await api.post(`/api/public/t/${token}/start`);
      router.push(`/t/${token}/run`);
      router.refresh();
    } catch (cause) {
      const code = cause instanceof ApiError ? cause.code : undefined;
      const known = code ? ERROR_TEXT[code] : undefined;
      setError(
        known
          ? t(known.en, known.ar)
          : cause instanceof Error
            ? cause.message
            : t("Could not start the test. Try again.", "تعذر بدء الاختبار. حاول مرة أخرى."),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {error && (
        <div className="mb-3 flex items-start gap-2 rounded-xl border border-rose/35 bg-rose/10 px-3 py-2 text-xs text-rose">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {error}
        </div>
      )}
      <Button size="lg" className="w-full" loading={busy} onClick={start}>
        <Play className="h-4 w-4" />
        {resume
          ? t("Resume the simulation", "متابعة المحاكاة")
          : t("Confirm and start the simulation", "تأكيد البيانات وبدء المحاكاة")}
        <ArrowRight className="h-4 w-4 rtl:rotate-180" />
      </Button>
    </div>
  );
}
