import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Yaser 2026-12-29: archive clerk stuck inside at 8/9 («معلق ومايطلع»).
 * Root causes: tapping the clerk with a ready extinguisher was
 * swallowed as spray, and shout/reroute/direct-main excluded the
 * clerk (and lift visitor) entirely, so no order could move him.
 */
const sim = readFileSync("src/components/sim3d/simulator-3d.tsx", "utf8");

describe("archive clerk stuck at 8/9", () => {
  it("person/worker under crosshair stays clickable with ready extinguisher", () => {
    expect(sim).toContain('best.action.startsWith("person:")');
    expect(sim).toContain("(!sprayReady || personHover)");
    expect(sim).toContain("if (sprayReady && !personHover) { squeezeStart(); return; }");
  });

  it("shout, direct-main and reroute include clerk + lift in earshot", () => {
    expect(sim).not.toContain('if (person.role === "clerk" && !game.clerkStopped) continue;');
    expect(sim).not.toContain('if (person.role === "lift" && !person.directed) continue;');
    const clerkStoppedEmits = sim.match(/emit\("clerk_stopped"\)/g) ?? [];
    // direct person + shout + direct-main + reroute
    expect(clerkStoppedEmits.length).toBeGreaterThanOrEqual(4);
  });

  it("anti-stuck watchdog re-routes an evacuating person after 5s", () => {
    expect(sim).toContain("Anti-stuck watchdog");
    expect(sim).toContain("game.elapsed - person.stuckSince > 5");
    expect(sim).toContain("archiveRouteRef.current(person, game.mainExitCut ? \"side\" : person.dest)");
  });

  it("clerk deep by east shelves routes via central aisle", () => {
    expect(sim).toContain('person.role === "clerk" && from.z < -1.4 && from.x > 3.5');
    expect(sim).toContain("new THREE.Vector3(3.2, 0, aisleZ)");
  });
});
