import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const html = readFileSync(join(process.cwd(), "public/driving-simulator.html"), "utf8");

describe("driving overhaul preview", () => {
  it("makes Saudi signs much larger and readable", () => {
    expect(html).toContain("var w=4.35*sc,h=w*1340/1024,bottom=1.05;");
    expect(html).toContain('fitFont(g,ar,"900",228');
    expect(html).toContain("makeGantry(");
    expect(html).toContain("makeTurnChevrons()");
    expect(html).toContain("makeRoadPaint(");
  });

  it("adds richer roadside detail", () => {
    expect(html).toContain("buildRoadsideLife(dummy);");
    expect(html).toContain("facadeTexture(v)");
    expect(html).toContain("موقف حافلات");
    expect(html).toContain("guardrail on open stretches");
    expect(html).toContain("delineator posts with red reflectors");
  });

  it("arrival: marked bay, handbrake, engine off, ends promptly", () => {
    expect(html).toContain("PARK INSIDE THE LINES");
    expect(html).toContain("Marked parking bay: white lines match the scoring range exactly");
    expect(html).toContain("وقفت خارج خطوط الموقف المخصص");
    expect(html).toContain("function doSecureArrival()");
    expect(html).toContain("function doEngineOffArrival()");
    expect(html).toContain("state.parkedSecure&&state.engineOff");
    expect(html).toContain('T("تم الوصول ✓","Arrived ✓")');
    expect(html).not.toContain("finishBtn"); // dead finish button removed; arrival ends itself
  });

  it("clear start and finish/parking markers on road and screen", () => {
    expect(html).toContain("makeStartFinishMarkers()");
    expect(html).toContain("نقطة البداية");
    expect(html).toContain("نقطة النهاية — الموقف");
    expect(html).toContain('id="routeMarker"');
    expect(html).toContain("نقطة النهاية / الموقف بعد");
  });

  it("declutters HUD without removing controls", () => {
    expect(html).toContain("Overhaul preview: calmer HUD");
    expect(html).toContain('id="actionBar"');
    expect(html).toContain('id="brakeBtn"');
    expect(html).toContain('id="gasBtn"');
  });
});
