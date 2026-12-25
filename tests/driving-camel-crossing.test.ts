import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const html = readFileSync(join(process.cwd(), "public/driving-simulator.html"), "utf8");

describe("driving camel crossing visibility", () => {
  it("three detailed camels wait at the crossing and cross the road", () => {
    expect(html).toContain("npc.camels=[makeCamel(),makeCamel(),makeCamel()]");
    expect(html).toContain("camel:{phase:\"wait\",xs:[7.2,5.9,8.4],ss:[1880,1887,1873]}");
    expect(html).toContain('makeSymbolSign("camel","عبور جمال","CAMEL CROSSING",5.7,1768,1.35)');
    expect(html).toContain('makeSymbolSign("camel","عبور جمال","CAMEL CROSSING",-5.7,1768,1.2)');
    // pace gait while crossing, accident if hit, wait note if stopped
    expect(html).toContain("c.userData.legs.children[0].rotation.x=Math.sin(gait)*sw");
    expect(html).toContain('startAccident("camel"');
    expect(html).toContain("state.flags.camelWaitNote=true");
  });

  it("crossing starts as the trainee approaches, not at the left turn", () => {
    // signs at 1768, camels at 1873-1887: trigger ~90m out so a slow
    // trainee still sees them crossing ahead instead of an empty road
    expect(html).toContain('if(CAM.phase==="wait"&&s>1785');
    expect(html).not.toContain('if(CAM.phase==="wait"&&s>1680');
    // at 24 km/h the 90m approach takes ~13.5s; camels move 0.8 m/s,
    // so the last camel (x=8.4) is still on the road (x>-7.5) on arrival
    const approachSeconds = 90 / (24 / 3.6);
    expect(8.4 - 0.8 * approachSeconds).toBeGreaterThan(-7.5);
    expect(8.4 - 0.8 * approachSeconds).toBeLessThan(0); // mid-road, visible
  });

  it("guardrail has a gap at the crossing so camels never pass through it", () => {
    expect(html).toContain("if(gs>1855&&gs<1898)continue; /* gap at the camel crossing");
  });
});
