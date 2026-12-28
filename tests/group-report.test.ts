import { describe, expect, it } from "vitest";
import { clusterGroupRows, groupPeriodKindFor, riyadhDateRange, riyadhDayRange, todayInRiyadh } from "@/lib/simulations/group-report";

describe("group report Riyadh day", () => {
  it("covers the full Riyadh calendar day in UTC", () => {
    const range = riyadhDayRange("2026-12-20");
    expect(range?.gte.toISOString()).toBe("2026-12-19T21:00:00.000Z");
    expect(range?.lt.toISOString()).toBe("2026-12-20T21:00:00.000Z");
  });
  it("covers an inclusive multi-day Riyadh range and rejects reversed ranges", () => {
    const range = riyadhDateRange("2026-12-01", "2026-12-25");
    expect(range?.gte.toISOString()).toBe("2026-11-30T21:00:00.000Z");
    expect(range?.lt.toISOString()).toBe("2026-12-25T21:00:00.000Z");
    expect(riyadhDateRange("2026-12-25", "2026-12-01")).toBeNull();
    expect(riyadhDateRange("2026-12-01", "2026-02-31")).toBeNull();
  });
  it("rejects invalid dates", () => {
    expect(riyadhDayRange("2026-02-31")).toBeNull();
    expect(riyadhDayRange("20/12/2026")).toBeNull();
  });
  it("uses actual course windows: morning 08:00-14:00, evening 14:00-20:00 Riyadh", () => {
    expect(groupPeriodKindFor("2026-12-20T04:59:59Z")).toBe("OUTSIDE"); // 07:59 Riyadh
    expect(groupPeriodKindFor("2026-12-20T05:00:00Z")).toBe("MORNING"); // 08:00
    expect(groupPeriodKindFor("2026-12-20T09:00:00Z")).toBe("MORNING"); // 12:00 noon test stays morning
    expect(groupPeriodKindFor("2026-12-20T10:59:59Z")).toBe("MORNING"); // 13:59
    expect(groupPeriodKindFor("2026-12-20T11:00:00Z")).toBe("EVENING"); // 14:00
    expect(groupPeriodKindFor("2026-12-20T16:00:00Z")).toBe("EVENING"); // 19:00 evening test
    expect(groupPeriodKindFor("2026-12-20T16:59:59Z")).toBe("EVENING"); // 19:59
    expect(groupPeriodKindFor("2026-12-20T17:00:00Z")).toBe("OUTSIDE"); // 20:00
    expect(groupPeriodKindFor(null)).toBe("OUTSIDE");
  });
  it("orders chronologically and separates morning, evening and outside segments", () => {
    const rows = [
      { id: "evening", submittedAt: "2026-12-20T16:05:00Z" }, // 19:05
      { id: "noon", submittedAt: "2026-12-20T09:10:00Z" }, // 12:10
      { id: "early", submittedAt: "2026-12-20T04:30:00Z" }, // 07:30 outside
      { id: "morning", submittedAt: "2026-12-20T08:40:00Z" }, // 11:40
      { id: "late", submittedAt: "2026-12-20T17:20:00Z" }, // 20:20 outside
    ];
    const clusters = clusterGroupRows(rows);
    expect(clusters.map((cluster) => cluster.kind)).toEqual(["OUTSIDE", "MORNING", "EVENING", "OUTSIDE"]);
    expect(clusters[1].rows.map((row) => row.id)).toEqual(["morning", "noon"]);
    expect(clusters.flatMap((cluster) => cluster.rows)).toHaveLength(5); // nothing lost
    expect(clusters[1].start?.toISOString()).toBe("2026-12-20T08:40:00.000Z");
    expect(clusters[1].end?.toISOString()).toBe("2026-12-20T09:10:00.000Z");
  });
  it("separates the same period on different days in a range report", () => {
    const clusters = clusterGroupRows([
      { id: "day1", submittedAt: "2026-12-01T09:00:00Z" },
      { id: "day2", submittedAt: "2026-12-02T09:00:00Z" },
    ]);
    expect(clusters.map((cluster) => cluster.date)).toEqual(["2026-12-01", "2026-12-02"]);
  });
  it("uses Riyadh date near midnight UTC", () => {
    expect(todayInRiyadh(new Date("2026-12-20T22:30:00Z"))).toBe("2026-12-21");
  });
});
