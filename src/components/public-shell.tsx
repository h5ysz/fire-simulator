"use client";

import { Flame, Languages, ShieldCheck } from "lucide-react";
import { useI18n } from "@/lib/i18n/context";

/** Minimal standalone chrome for public trainee routes (no app nav). */
export function PublicShell({
  children,
  badge,
  notice,
}: {
  children: React.ReactNode;
  badge?: { en: string; ar: string };
  notice?: { en: string; ar: string };
}) {
  const { t, isAr, toggle } = useI18n();
  const pick = (value?: { en: string; ar: string }) => (value ? t(value.en, value.ar) : undefined);

  return (
    <div className="min-h-screen">
      <header className="border-b border-line-soft bg-ink/80 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center gap-3 px-4 sm:px-6">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-ember/15 text-ember ring-1 ring-ember/40">
            <Flame className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-500">GCC LAB</p>
            <p className="truncate text-sm font-bold text-white">
              {t("Fire Safety Simulator", "محاكي السلامة من الحرائق")}
            </p>
          </div>
          <div className="ms-auto flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-[11px] font-semibold text-slate-400 sm:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5 text-mint" />
              {pick(badge) ?? t("Secure test link", "رابط اختبار آمن")}
            </span>
            <button
              type="button"
              onClick={toggle}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:border-ember/50 hover:text-white"
            >
              <Languages className="h-3.5 w-3.5" />
              {isAr ? "English" : "العربية"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-10">{children}</main>

      <footer className="mx-auto w-full max-w-5xl px-4 pb-8 text-center text-[11px] text-slate-600 sm:px-6">
        {pick(notice) ??
          t(
            "This link is personal to the named trainee. Do not share it.",
            "هذا الرابط مخصص للمتدرب المذكور فقط. لا تشاركه مع الآخرين.",
          )}
      </footer>
    </div>
  );
}
