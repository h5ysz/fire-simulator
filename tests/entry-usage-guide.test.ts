import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SIM3D_ROOMS } from "@/components/sim3d/room-config";

describe("entry usage guide", () => {
  it("every room explains scenario, goal and principles bilingually", () => {
    expect(SIM3D_ROOMS).toHaveLength(8);
    for (const room of SIM3D_ROOMS) {
      for (const section of [room.entryGuide.about, room.entryGuide.goal, room.entryGuide.principles]) {
        expect(section.ar.length).toBeGreaterThan(20);
        expect(section.en.length).toBeGreaterThan(20);
      }
      const guide = `${room.entryGuide.about.ar} ${room.entryGuide.goal.ar} ${room.entryGuide.principles.ar}`;
      expect(guide).not.toMatch(/أولًا.*ثانيًا|الخطوة الأولى|PASS|سحب مسمار|مسك الخرطوم/);
    }
  });

  it("fire and driving entry cards show usage without revealing step order", () => {
    const fire = readFileSync("src/components/sim3d/simulator-3d.tsx", "utf8");
    const driving = readFileSync("public/driving-simulator.html", "utf8");
    for (const text of ["عن هذه الغرفة", "هدف المهمة", "طريقة الاستخدام", "مبادئ سلامة عامة"]) expect(fire).toContain(text);
    for (const text of ["عن هذه الرحلة", "هدف المهمة", "طريقة الاستخدام", "مبادئ سلامة عامة"]) expect(driving).toContain(text);
    expect(driving).not.toContain("ماذا سيحدث في الرحلة؟");
  });
});
