import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sim = readFileSync("src/components/sim3d/simulator-3d.tsx", "utf8");

describe("mobile simulator fullscreen / scroll lock", () => {
  it("requests fullscreen from the Start tap on touch/small screens", () => {
    expect(sim).toContain("enterFullscreen();");
    expect(sim).toContain("requestFullscreen");
    expect(sim).toContain("webkitRequestFullscreen");
    expect(sim).toContain("(pointer: coarse)");
  });

  it("locks page scroll and blocks page drag while playing", () => {
    expect(sim).toContain('body.style.overflow = "hidden"');
    expect(sim).toContain('body.style.overscrollBehavior = "none"');
    expect(sim).toContain('document.addEventListener("touchmove", preventScroll, { passive: false })');
    expect(sim).toContain("fixed inset-0 z-[70] h-[100dvh]");
    expect(sim).toContain("touch-none overscroll-none");
  });

  it("exits fullscreen on finish and exit so result/questions scroll", () => {
    expect(sim).toContain("exitFullscreen();");
    expect(sim).toContain("document.exitFullscreen()");
  });

  it("does not force a 560px minimum taller than a short phone viewport", () => {
    expect(sim).toContain("min-h-[min(560px,100dvh)]");
    expect(sim).not.toContain("min-h-[560px]");
  });
});
