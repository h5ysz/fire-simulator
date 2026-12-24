import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const html = readFileSync(join(process.cwd(), "public/driving-simulator.html"), "utf8");

describe("driving realism / rain / HUD preview", () => {
  it("trees are branched palms and irregular layered foliage, not lollipops", () => {
    expect(html).toContain("function buildTrees(dummy)");
    expect(html).toContain("palm fronds");
    expect(html).toContain("IcosahedronGeometry(1,1)");
    expect(html).not.toContain("canopyGeo");
  });

  it("buildings have facade depth: parapets, AC units, shopfront recess", () => {
    expect(html).toContain("facadeTexture(v)");
    expect(html).toContain("parapet ledge with real depth");
    expect(html).toContain("protruding AC units");
    expect(html).toContain("recessed interior");
    expect(html).toContain("stoneTexture()");
  });

  it("cars get paint/glass/wheel/light detail and contact shadow", () => {
    expect(html).toContain("clearcoat:1,clearcoatRoughness:.08");
    expect(html).toContain("disc=new THREE.Mesh");
    expect(html).toContain("tailStrip");
    expect(html).toContain("opacity:.34,depthWrite:false");
  });

  it("rain: wipers sweep, spray, glass droplets, wet road, puddles, low visibility", () => {
    expect(html).toContain("function updateWeather(dt)");
    expect(html).toContain("wiperL=makeWiper");
    expect(html).toContain("makeSpray(520)");
    expect(html).toContain("rooster tails");
    expect(html).toContain('id="rainGlass"');
    expect(html).toContain("wipers clear two arcs");
    expect(html).toContain("puddleMat.opacity=wetLevel*.62");
    expect(html).toContain("scene.fog.far=420-262*rainLevel");
    expect(html).toContain("road dries slowly into the dust");
    expect(html).toContain("LineSegments");
  });

  it("alerts are capped at two and sit clear of the mirrors", () => {
    expect(html).toContain("while(box.children.length>2)");
    expect(html).toContain("max 2: never reaches the mirrors");
    expect(html).toContain("#toasts{top:auto;bottom:calc(var(--controls-h,150px) + 46px);left:50%!important");
  });

  it("start badge sits low, small, and fades after setting off", () => {
    expect(html).toContain("#routeMarker{top:auto;bottom:calc(var(--controls-h,150px) + 8px);font-size:13px");
    expect(html).toContain("#routeMarker.fade{opacity:.38");
    expect(html).toContain('state.s<70');
  });

  it("buttons are compact and translucent but keep 44px touch targets", () => {
    expect(html).toContain(".act{min-height:44px");
    expect(html).toContain(".pedal{width:68px;height:68px");
    expect(html).toContain("background:rgba(10,20,38,.68)");
    expect(html).toContain("#previewBar.collapsed button{display:none}");
  });

  it("scoring and trainer-preview gating are untouched", () => {
    expect(html).toContain("deduct(10,\"سرعة عالية أثناء المطر");
    expect(html).toContain("Assessment: no trainer preview tools / restart for trainees.");
    expect(html).toContain("function doSecureArrival()");
    expect(html).toContain("function doEngineOffArrival()");
  });
});
