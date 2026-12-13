"use client";

import { Printer } from "lucide-react";
import { useI18n } from "@/lib/i18n/context";

export function PrintButton({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <button
      onClick={() => window.print()}
      className="inline-flex items-center gap-2 rounded-lg bg-ember px-3.5 py-2 text-xs font-bold text-white hover:brightness-110"
    >
      <Printer className="h-3.5 w-3.5" />
      {label ?? t("Print / save as PDF", "طباعة / حفظ PDF")}
    </button>
  );
}
