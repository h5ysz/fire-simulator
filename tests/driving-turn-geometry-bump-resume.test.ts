import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const html = readFileSync(join(process.cwd(), "public/driving-simulator.html"), "utf8");

function bumpBounce(speed: number) {
  const m = html.match(/function bumpBounce\(speed\)\{.*?\};\}/);
  if (!m) throw new Error("bumpBounce not found");
  return new Function(`${m[0]}; return bumpBounce;`)()(speed);
}

describe("driving turn geometry, bump feel, mobile resume", () => {
  it("chevrons sit outside the curve beyond the opening, never mid-road before it", () => {
    expect(html).toContain("makeTurnChevrons()");
    expect(html).toContain("r.position.set(-3.1,0,-(TURN_R+13.5))");
    expect(html).toContain("l.position.set(TURN_L-TURN_R+13.5,0,-TURN_R+3.1)");
    expect(html).not.toContain("makeChevron(TURN_R-26,0,1)");
    expect(html).not.toContain("makeChevron(TURN_L-26,0,-1)");
  });

  it("turn openings are paved and marked, sidewalks/curbs gap at the mouths", () => {
    expect(html).toContain("makeTurnAprons(asphaltMat)");
    expect(html).toContain("walkGaps");
    expect(html).toContain("no pole in a turn mouth");
    expect(html).toContain("Math.abs(ls-TURN_L)<32");
  });

  it("speed bump bounce grows strongly with speed and scrubs speed", () => {
    const slow = bumpBounce(15), mid = bumpBounce(25), fast = bumpBounce(45);
    expect(mid.amp).toBeGreaterThan(0.2);
    expect(fast.amp).toBeGreaterThan(mid.amp);
    expect(fast.amp).toBeGreaterThanOrEqual(0.6);
    expect(slow.amp).toBeLessThan(mid.amp);
    expect(fast.scrub).toBeGreaterThan(mid.scrub);
    expect(html).toContain("function sndBump(speed)");
    expect(html).toContain("sndBump(state.speed)");
    expect(html).toContain("cockpit.userData.baseY");
    // scoring unchanged: fast crossing still -10 above 32
    expect(html).toContain("state.speed+bb.scrub>32");
  });

  it("leaving on mobile pauses in place and one tap resumes with state preserved", () => {
    expect(html).toContain('id="resumeOverlay"');
    expect(html).toContain('id="resumeBtn"');
    expect(html).toContain("function suspendForLeave()");
    expect(html).toContain("function resumeFromLeave()");
    expect(html).toContain('document.addEventListener("visibilitychange"');
    expect(html).toContain('window.addEventListener("pagehide",suspendForLeave)');
    expect(html).toContain('document.addEventListener("fullscreenchange"');
    expect(html).toContain("window.visualViewport");
    expect(html).toContain("function clearInputs()");
  });
});
