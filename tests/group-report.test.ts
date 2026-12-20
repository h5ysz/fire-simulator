import { describe, expect, it } from "vitest";
import { groupPeriodFor, riyadhDayRange, todayInRiyadh } from "@/lib/simulations/group-report";

describe("group report Riyadh day", () => {
  it("covers the full Riyadh calendar day in UTC", () => {
    const range = riyadhDayRange("2026-12-20");
    expect(range?.gte.toISOString()).toBe("2026-12-19T21:00:00.000Z");
    expect(range?.lt.toISOString()).toBe("2026-12-20T21:00:00.000Z");
  });
  it("rejects invalid dates", () => {
    expect(riyadhDayRange("2026-02-31")).toBeNull();
    expect(riyadhDayRange("20/12/2026")).toBeNull();
  });
  it("splits morning/evening at 12:00 Riyadh completion time", () => {
    expect(groupPeriodFor("2026-12-20T08:59:59Z")).toBe("MORNING"); // 11:59 Riyadh
    expect(groupPeriodFor("2026-12-20T09:00:00Z")).toBe("EVENING"); // 12:00 Riyadh
    expect(groupPeriodFor(null)).toBeNull();
  });
  it("uses Riyadh date near midnight UTC", () => {
    expect(todayInRiyadh(new Date("2026-12-20T22:30:00Z"))).toBe("2026-12-21");
  });
});
