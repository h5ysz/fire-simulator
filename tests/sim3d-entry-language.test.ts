import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Owner requirement (2026-12-19): the simulator ENTRY menu (before the
// test starts) must carry an unmistakable «العربية | English» switcher
// at the top of the entry card — buried/hidden counts as missing.
// The shared Simulator3D component serves all live rooms (kitchen,
// panel, transformer, warehouse) on both the staff-preview and the
// trainee token paths, so pinning it here covers every room.
const source = readFileSync("src/components/sim3d/simulator-3d.tsx", "utf8");

describe("simulator entry-menu language switcher", () => {
  it("defines a segmented العربية | English switcher wired to setLang", () => {
    expect(source).toContain("const languageSwitcher = (");
    expect(source).toContain('onClick={() => setLang("ar")}');
    expect(source).toContain('onClick={() => setLang("en")}');
    expect(source).toContain("العربية");
    expect(source).toContain("English");
    expect(source).toContain('aria-pressed={lang === "ar" ? "true" : "false"}');
    expect(source).toContain('aria-pressed={lang === "en" ? "true" : "false"}');
  });

  it("renders it atop the entry (intro) card, before the title/start", () => {
    const introAt = source.indexOf("{/* Intro overlay */}");
    const switcherAt = source.indexOf("{languageSwitcher}", introAt);
    const titleAt = source.indexOf("room.title.en", introAt);
    const startAt = source.indexOf('t("Start test", "بدء الاختبار")', introAt);
    expect(introAt).toBeGreaterThan(-1);
    expect(switcherAt).toBeGreaterThan(introAt);
    expect(switcherAt).toBeLessThan(titleAt);
    expect(switcherAt).toBeLessThan(startAt);
  });

  it("also renders it atop the result card", () => {
    const resultAt = source.indexOf("{/* Result overlay */}");
    const switcherAt = source.indexOf("{languageSwitcher}", resultAt);
    const headingAt = source.indexOf('t("Simulator result", "نتيجة المحاكي")', resultAt);
    expect(resultAt).toBeGreaterThan(-1);
    expect(switcherAt).toBeGreaterThan(resultAt);
    expect(switcherAt).toBeLessThan(headingAt);
  });
});
