/** UTC range covering one calendar day in Asia/Riyadh (UTC+3, no DST). */
export function riyadhDayRange(date: string): { gte: Date; lt: Date } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const start = new Date(`${date}T00:00:00+03:00`);
  if (Number.isNaN(start.getTime())) return null;
  // Reject overflow dates such as 2026-02-31.
  const check = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit" }).format(start);
  if (check !== date) return null;
  return { gte: start, lt: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

export function todayInRiyadh(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export type GroupPeriod = "ALL" | "MORNING" | "EVENING";
/** Proposed cutoff: morning = completion before 12:00 Riyadh; evening = 12:00 onwards. */
export const GROUP_PERIOD_CUTOFF_HOUR = 12;
export function groupPeriodFor(value: string | Date | null | undefined): Exclude<GroupPeriod, "ALL"> | null {
  if (!value) return null;
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return null;
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", hourCycle: "h23" }).format(date));
  return hour < GROUP_PERIOD_CUTOFF_HOUR ? "MORNING" : "EVENING";
}
