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

/** Inclusive Asia/Riyadh calendar-date range: from 00:00 to the day after `to`. */
export function riyadhDateRange(from: string, to: string): { gte: Date; lt: Date } | null {
  const first = riyadhDayRange(from);
  const last = riyadhDayRange(to);
  if (!first || !last || from > to) return null;
  return { gte: first.gte, lt: last.lt };
}

export function riyadhDateOf(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  const date = typeof value === "string" ? new Date(value) : value;
  return Number.isNaN(date.getTime()) ? null : todayInRiyadh(date);
}

/**
 * Course periods follow Yaser's actual course windows (Asia/Riyadh):
 * morning course 08:00-14:00 (test around noon) and evening course
 * 14:00-20:00 (test around 19:00). Classification uses completion time.
 * Results outside both windows are kept and labelled OUTSIDE, never dropped.
 */
export type GroupPeriodKind = "MORNING" | "EVENING" | "OUTSIDE";
export const GROUP_PERIOD_WINDOWS: Record<Exclude<GroupPeriodKind, "OUTSIDE">, { fromHour: number; toHour: number }> = {
  MORNING: { fromHour: 8, toHour: 14 },
  EVENING: { fromHour: 14, toHour: 20 },
};

export function groupPeriodKindFor(value: string | Date | null | undefined): GroupPeriodKind {
  if (!value) return "OUTSIDE";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "OUTSIDE";
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? "0");
  const minutes = hour * 60 + minute;
  if (minutes >= GROUP_PERIOD_WINDOWS.MORNING.fromHour * 60 && minutes < GROUP_PERIOD_WINDOWS.MORNING.toHour * 60) return "MORNING";
  if (minutes >= GROUP_PERIOD_WINDOWS.EVENING.fromHour * 60 && minutes < GROUP_PERIOD_WINDOWS.EVENING.toHour * 60) return "EVENING";
  return "OUTSIDE";
}

export interface GroupSessionTag {
  id: string;
  course: string;
  period: string;
  sessionDate: string;
  trainerName?: string;
}

export interface GroupCluster<T> {
  /** 1-based segment number within the day, in chronological order. */
  index: number;
  kind: GroupPeriodKind;
  rows: T[];
  start: Date | null;
  end: Date | null;
  /** Exact trainer sitting when rows are tagged; null = time-window fallback. */
  session: GroupSessionTag | null;
  /** Asia/Riyadh calendar date of this segment, for multi-day reports. */
  date: string | null;
}

function rowTime(row: { submittedAt?: string | Date | null; startedAt?: string | Date | null }): number | null {
  const value = row.submittedAt ?? row.startedAt;
  if (!value) return null;
  const time = (typeof value === "string" ? new Date(value) : value).getTime();
  return Number.isNaN(time) ? null : time;
}

/**
 * Sort chronologically by completion time and split into contiguous
 * morning/evening/outside segments, so the printed report shows a clear
 * separator between the day's course sessions.
 */
export function clusterGroupRows<T extends {
  submittedAt?: string | Date | null; startedAt?: string | Date | null;
  courseSession?: GroupSessionTag | null;
}>(rows: T[]): GroupCluster<T>[] {
  const sorted = [...rows].sort((a, b) => (rowTime(a) ?? Number.MAX_SAFE_INTEGER) - (rowTime(b) ?? Number.MAX_SAFE_INTEGER));
  const clusters: GroupCluster<T>[] = [];
  for (const row of sorted) {
    const time = rowTime(row);
    const session = row.courseSession ?? null;
    // Tagged rows take their exact sitting period even outside the usual
    // windows; untagged old rows fall back to completion-time windows.
    const kind: GroupPeriodKind = session && (session.period === "MORNING" || session.period === "EVENING")
      ? session.period
      : groupPeriodKindFor(time === null ? null : new Date(time));
    const date = session?.sessionDate ?? riyadhDateOf(time === null ? null : new Date(time));
    const current = clusters[clusters.length - 1];
    const sameSegment = current && current.kind === kind && current.date === date &&
      ((current.session?.id ?? null) === (session?.id ?? null));
    if (!sameSegment) {
      clusters.push({ index: clusters.length + 1, kind, rows: [], start: time === null ? null : new Date(time), end: time === null ? null : new Date(time), session, date });
    }
    const cluster = clusters[clusters.length - 1];
    cluster.rows.push(row);
    if (time !== null) {
      if (cluster.start === null) cluster.start = new Date(time);
      cluster.end = new Date(time);
    }
  }
  return clusters;
}
