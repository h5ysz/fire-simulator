import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync(
  "src/app/(app)/simulations/3d-preview/page.tsx",
  "utf8",
);

describe("trainer preview chooser", () => {
  it("opens on the chooser instead of defaulting into the kitchen", () => {
    expect(page).toContain("const activeRoom: PreviewRoom | null");
    expect(page).toContain("room !== undefined && room in ROOMS");
    expect(page).toContain("if (!activeRoom || !active)");
    expect(page).toContain("معاينة كمدرب — اختر الغرفة أو الدورة");
    expect(page).not.toContain(': "kitchen"');
  });

  it("offers all seven fire rooms plus Defensive Driving", () => {
    for (const room of [
      "kitchen",
      "panel",
      "transformer",
      "warehouse",
      "gas-station",
      "industrial",
      "archive",
      "driving",
    ]) {
      expect(page).toContain(room.includes("-") ? `"${room}": {` : `${room}: {`);
    }
    expect(page).toContain("FIRE_ROOMS.map(card)");
    expect(page).toContain('card("driving")');
  });

  it("keeps a way back to the chooser from an opened room", () => {
    expect(page).toContain('href="/simulations/3d-preview"');
    expect(page).toContain("كل الغرف والدورات");
    // Driving must not cover the page navigation with a fixed iframe.
    expect(page).not.toContain('className="fixed inset-0 z-[60]');
  });
});
