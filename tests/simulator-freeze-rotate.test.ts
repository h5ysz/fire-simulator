import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const fire = readFileSync(
  join(process.cwd(), "src/components/sim3d/simulator-3d.tsx"),
  "utf8",
);
const driving = readFileSync(
  join(process.cwd(), "public/driving-simulator.html"),
  "utf8",
);

// Owner report 2026-12-29: some simulators leave the picture stuck
// (frozen last frame), especially around rotating the phone.
describe("simulator freeze / rotate hardening", () => {
  it("fire rooms handle WebGL context loss and restore", () => {
    expect(fire).toContain('addEventListener("webglcontextlost"');
    expect(fire).toContain('addEventListener("webglcontextrestored"');
    expect(fire).toContain("e.preventDefault()");
    expect(fire).toContain("loseContextExt.restoreContext()");
    expect(fire).toContain("توقّف العرض لحظة — اضغط للمتابعة");
  });

  it("fire mission clock pauses while the picture is frozen", () => {
    expect(fire).toContain("if (contextLostRef.current)");
  });

  it("fire resize skips no-op sizes and relayouts only on orientation flip", () => {
    expect(fire).toContain("if (w === lastW && h === lastH) return;");
    expect(fire).toContain("if (portrait !== lastPortrait)");
  });

  it("fire quality step-down never recompiles shaders mid-test", () => {
    expect(fire).toContain("!firstFrameDone");
    expect(fire).not.toContain("m.needsUpdate = true");
  });

  it("driving handles WebGL context loss and pauses the journey", () => {
    expect(driving).toContain('addEventListener("webglcontextlost"');
    expect(driving).toContain('addEventListener("webglcontextrestored"');
    expect(driving).toContain("loseContextExt.restoreContext()");
    expect(driving).toContain("if(window.__ctxLost){lastT=now;return;}");
  });

  it("driving resize skips unchanged sizes (rotation/visualViewport bursts)", () => {
    expect(driving).toContain("if(w===lastResizeW&&h===lastResizeH)return;");
  });

  it("driving quality change never flips shadowMap after first frame", () => {
    expect(driving).toContain("if(!window.__firstFrame)renderer.shadowMap.enabled");
  });
});
