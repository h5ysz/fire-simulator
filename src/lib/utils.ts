import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Picks the Arabic field when the UI is Arabic and a translation exists. */
export function pick<T extends Record<string, unknown>>(row: T, field: string, lang: "ar" | "en") {
  const base = String(row[field] ?? "");
  if (lang !== "ar") return base;
  const arValue = row[`${field}Ar`];
  return typeof arValue === "string" && arValue.trim() ? arValue : base;
}

export function formatDateTime(value: string | Date | null | undefined, lang: "ar" | "en") {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-SA" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function formatDuration(seconds: number | null | undefined, lang: "ar" | "en") {
  if (seconds == null) return "—";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return lang === "ar" ? `${mins} د ${secs} ث` : `${mins}m ${secs}s`;
}

export function gradeLabel(grade: string, lang: "ar" | "en") {
  const map: Record<string, { en: string; ar: string }> = {
    EXCELLENT: { en: "Excellent", ar: "ممتاز" },
    VERY_GOOD: { en: "Very good", ar: "جيد جداً" },
    GOOD: { en: "Good", ar: "جيد" },
    PASS: { en: "Acceptable", ar: "مقبول" },
    FAIL: { en: "Fail", ar: "راسب" },
  };
  return map[grade]?.[lang] ?? grade;
}
