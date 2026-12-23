import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const driving = readFileSync("public/driving-simulator.html", "utf8");
const fire = readFileSync("src/components/sim3d/simulator-3d.tsx", "utf8");

describe("button simplification", () => {
  it("driving prep shows essentials plus one vehicle-check group", () => {
    expect(driving).toContain('var ESSENTIAL=["seat","mirrors","belt","engine","handbrake","blind"]');
    expect(driving).toContain('var CHECKS=["dash","tires","lights","fuelroute"]');
    expect(driving).toContain("فحص السيارة");
    expect(driving).toContain("Vehicle check");
  });
  it("steering hidden before moving off, one mirrors button while driving", () => {
    expect(driving).toContain('steer.style.visibility=state.movedOff?"visible":"hidden"'); // space reserved: pedals never jump
    expect(driving).toContain('addBtn("checkBoth"');
    expect(driving).not.toContain('addBtn("checkL"');
    // mirror elements themselves stay tappable per side
    expect(driving).toContain('getElementById("mirrorL").onclick');
    expect(driving).toContain('getElementById("mirrorR").onclick');
  });
  it("fire quality/FOV/info/sound folded behind settings gear", () => {
    expect(fire).toContain("settingsOpen");
    expect(fire).toContain("<Settings");
    expect(fire).toContain("{settingsOpen && (");
  });
});

describe("simulator result shows mission outcome, not pass/fail", () => {
  it("fire result headline is mission outcome", () => {
    expect(fire).toContain("تم إطفاء الحريق ✓");
    expect(fire).toContain("تم إنجاز المهمة ✓");
    expect(fire).toContain("لم تُنجز المهمة");
    expect(fire).not.toContain('t("Passed", "ناجح")');
    expect(fire).not.toContain('t("Failed", "راسب")');
  });
  it("driving result headline is arrival outcome", () => {
    expect(driving).toContain("وصلت بسلام ✓");
    expect(driving).toContain("لم تُنجز المهمة");
    expect(driving).not.toContain('T("ناجح ✓","Pass ✓")');
    expect(driving).not.toContain('T("راسب","Fail")');
    expect(driving).toContain('T("منسحب","Withdrawn")');
  });
});
