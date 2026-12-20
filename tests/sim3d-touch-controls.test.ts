import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  joystickVector,
  lookSensitivity,
  parseSensitivity,
  WALK_SPEED,
} from "@/components/sim3d/touch-controls";

describe("mobile touch controls (owner: movement/right hard, 2026-12-20)", () => {
  it("deadzone is tiny: 1px drag is still, 4px already moves", () => {
    expect(joystickVector(1, 0)).toEqual({ x: 0, y: 0 });
    expect(joystickVector(4, 0).x).toBeGreaterThan(0.1);
  });

  it("full speed at a short 40px throw, clamped beyond", () => {
    expect(joystickVector(40, 0).x).toBeCloseTo(1, 5);
    expect(joystickVector(90, 0).x).toBeCloseTo(1, 5);
    expect(joystickVector(0, -40).y).toBeCloseTo(-1, 5);
  });

  it("response curve + lateral boost: half-drag right beats old linear 0.5", () => {
    // Old: 20px of a 55px throw = 0.36. Now ≈0.70.
    expect(joystickVector(20, 0).x).toBeGreaterThan(0.65);
    // Lateral (strafe) is boosted over forward at the same drag.
    expect(joystickVector(20, 0).x).toBeGreaterThan(Math.abs(joystickVector(0, -20).y));
  });

  it("sensitivity levels scale movement and look, persisted values parse", () => {
    expect(joystickVector(20, 0, "low").x).toBeLessThan(joystickVector(20, 0, "normal").x);
    expect(joystickVector(20, 0, "high").x).toBeGreaterThan(joystickVector(20, 0, "normal").x);
    expect(lookSensitivity("high")).toBeGreaterThan(lookSensitivity("normal"));
    expect(lookSensitivity("normal")).toBeCloseTo(0.0052, 6);
    expect(lookSensitivity("normal", true)).toBeCloseTo(0.0062, 6);
    expect(parseSensitivity("high")).toBe("high");
    expect(parseSensitivity("junk")).toBe("normal");
    expect(parseSensitivity(null)).toBe("normal");
  });

  it("walk speed raised from 2.6", () => {
    expect(WALK_SPEED).toBeGreaterThan(2.6);
  });
});

describe("archive mother staging (owner: «الأم في إخلاء ماطلعت»)", () => {
  const src = readFileSync("src/components/sim3d/simulator-3d.tsx", "utf8");

  it("mother starts inside even the portrait opening frame", () => {
    // Spawn (1.55, 4.35), yaw 0.26; portrait half-HFOV ≈ 25.6°.
    const spawn = { x: 1.55, z: 4.35 };
    const yaw = 0.26;
    const f = { x: -Math.sin(yaw), z: -Math.cos(yaw) };
    const mother = { x: 0.35, z: 1.95 };
    const d = { x: mother.x - spawn.x, z: mother.z - spawn.z };
    const dist = Math.hypot(d.x, d.z);
    const angleDeg = (Math.acos((d.x * f.x + d.z * f.z) / dist) * 180) / Math.PI;
    expect(dist).toBeLessThan(3);
    expect(angleDeg).toBeLessThan(23);
    expect(src).toContain('"MOTHER", "أم الطفل", "MOTHER", "mother",\n    0.35, 1.95,');
    expect(src).toContain("labelScale: 1.05"); // smaller label: no crosshair overlap
    expect(src).toContain("motherCallout");
  });

  it("mobile landscape dock is a single scrollable row", () => {
    expect(src).toContain("flex touch-pan-x gap-1.5 overflow-x-auto");
    expect(src).toContain("data-sim-scrollable");
  });
});
