import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const html = readFileSync(join(process.cwd(), "public/driving-simulator.html"), "utf8");

function loadHelpers() {
  const m = html.match(
    /var RB_CENTER=2550[\s\S]*?function smoothAccelNext\(prev,target,dt\)\{[\s\S]*?\n\}/,
  );
  if (!m) throw new Error("roundabout/smoothing helpers not found");
  return new Function(
    `${m[0]}; return {RB_CENTER,RB_RADIUS,RB_ISLAND,RB_OUTER,roundCarPose,roundConflict,roundCarNext,expLerp,smoothAccelNext};`,
  )();
}

describe("driving alerts, rear camera, roundabout, smoothness", () => {
  it("toasts are small, semi-transparent, top-side — never bottom-centre", () => {
    expect(html).toContain(
      "#toasts{top:calc(var(--hud-h,112px) + 128px);bottom:auto;right:10px;left:auto!important;transform:none;width:min(300px,62vw)",
    );
    expect(html).toContain(".toast{font-size:12px");
    expect(html).toContain("background:rgba(10,20,38,.72)");
    expect(html).not.toContain("width:min(540px,88vw)");
    // portrait: far right below the right mirror; landscape: top between mirrors
    expect(html).toContain("#toasts{top:calc(var(--hud-h,148px) + 142px);right:max(8px");
    expect(html).toContain("#toasts{top:calc(var(--hud-h,92px) + 8px);right:max(10px"); // landscape: small, top-right, never centre
    expect(html).toContain("while(box.children.length>2)"); // max 2 visible
  });

  it("hazard banner is a compact top strip and rear camera is small at the very top", () => {
    expect(html).toContain(
      "#hazardBanner{top:calc(var(--hud-h,112px) + 6px);bottom:auto;padding:7px 14px;font-size:clamp(13px,2.4vw,16px)",
    );
    expect(html).toContain(
      "#rearCam{top:calc(var(--hud-h,112px) + 8px);width:min(200px,38vw)" // below HUD, not covering its centre,
    );
    expect(html).toContain("#rearCam{top:calc(var(--hud-h,148px) + 8px);width:min(176px,46vw)}");
    expect(html).toContain("#rearCam{top:calc(var(--hud-h,92px) + 8px);width:min(190px,30vw)}");
    expect(html).not.toContain("width:min(340px,62vw)");
  });

  it("roundabout is wide: small island, wide ring, clear apron and curb gap", () => {
    const H = loadHelpers();
    expect(H.RB_ISLAND).toBeLessThanOrEqual(3.4);
    expect(H.RB_OUTER - H.RB_ISLAND).toBeGreaterThanOrEqual(9.5); // circulating lane width
    expect(html).toContain("RingGeometry(RB_ISLAND,RB_OUTER,56)");
    expect(html).toContain("sidewalk/curb gap through the roundabout");
    expect(html).toContain("Math.abs(s-2550)<62"); // no facades/buildings in the ring
    expect(html).toContain("Math.abs(ts-2550)<40"); // no trees in the ring
    // wide chord is not punished as off-road, island check is radial
    expect(html).toContain("!(state.s>2500&&state.s<2600)");
    expect(html).toContain("Math.hypot(s-RB_CENTER,state.x)<RB_ISLAND+0.7");
    expect(html).toContain("targetX=5.4");
  });

  it("roundabout warning comes before the dust and repeats to the mouth", () => {
    expect(html).toContain(
      'makeGantry("دوار أمامك — خفف السرعة","ROUNDABOUT AHEAD — SLOW DOWN",2312)',
    );
    expect(html).toContain('makeSymbolSign("roundabout","دوار أمامك — خفف","ROUNDABOUT — SLOW",-5.7,2340,1.35)');
    expect(html).toContain('makeSymbolSign("roundabout","دوار أمامك — خفف","ROUNDABOUT — SLOW",5.7,2472,1.45)');
    expect(html).toContain('makeRoadPaint("دوار — خفف","ROUNDABOUT",2408');
    expect(html).toContain('makeSymbolSign("giveway","أفسح الطريق","GIVE WAY",5.7,2518,1.2)');
    expect(html).toContain("دوار أمامك في الغبار — خفّف وأفسح");
  });

  it("circulating car never teleports: wait, circulate and exit are continuous", () => {
    const H = loadHelpers();
    const rb = { phase: "wait", a: 4.2, w: 0, exitX: 0, exitV: 0 };
    let prev = H.roundCarNext(rb, 1 / 60, 2000); // waiting, placed from angle
    expect(prev.s).toBeCloseTo(H.roundCarPose(4.2).s, 6);
    let maxStep = 0;
    // player approaches, enters, clears; car must move smoothly throughout
    for (let t = 0; t < 90; t += 1 / 60) {
      const playerS = t < 20 ? 2400 + t * 7 : t < 30 ? 2540 + (t - 20) * 4 : 2700;
      const pose = H.roundCarNext(rb, 1 / 60, playerS);
      const stepDist = Math.hypot(pose.s - prev.s, pose.x - prev.x);
      maxStep = Math.max(maxStep, stepDist);
      prev = pose;
      if (rb.phase === "gone") break;
    }
    expect(rb.phase).toBe("gone"); // it does leave, through the east arm
    expect(maxStep).toBeLessThan(0.35); // <= ~21 m/s at 60fps, no jumps
    expect(prev.s).toBe(H.RB_CENTER); // exits along the east arm
    expect(prev.x).toBeGreaterThan(30);
  });

  it("yield conflict is only when the car approaches/crosses the entry mouth", () => {
    const H = loadHelpers();
    expect(H.roundConflict(0)).toBe(true); // at the entry mouth
    expect(H.roundConflict(5.6)).toBe(true); // approaching it
    expect(H.roundConflict(Math.PI)).toBe(false); // far side
    expect(H.roundConflict(Math.PI / 2)).toBe(false); // east arm, clear
    // scoring unchanged: -10 yield, -5 exit signal, -10 island
    expect(html).toContain('deduct(10,"دخلت الدوار دون إفساح الطريق لمن داخله"');
    expect(html).toContain('deduct(5,"خرجت من الدوار دون إشارة يمين قبل الخروج"');
    expect(html).toContain('deduct(10,"صعدت جزيرة الدوار');
  });

  it("movement smoothing is frame-rate independent", () => {
    const H = loadHelpers();
    // steering exp-lerp: same result after 0.5s at 30Hz and 120Hz
    const run = (hz: number) => {
      let v = 0;
      for (let i = 0; i < hz / 2; i++) v = H.expLerp(v, 1, 7, 1 / hz);
      return v;
    };
    expect(Math.abs(run(30) - run(120))).toBeLessThan(0.001);
    // jerk-limited accel: gas eases in, brake bites faster, both bounded
    expect(H.smoothAccelNext(0, 11, 1 / 60)).toBeCloseTo(0.5, 5);
    expect(H.smoothAccelNext(0, -27, 1 / 60)).toBeCloseTo(-55 / 60, 5);
    let a = 0;
    for (let i = 0; i < 60; i++) a = H.smoothAccelNext(a, 11, 1 / 60);
    expect(a).toBe(11);
    expect(html).toContain("state.accel=smoothAccelNext(state.accel,accel,dt)");
    expect(html).toContain("state.steer=expLerp(state.steer,steerTarget");
    expect(html).toContain("camSmoothX=expLerp(camSmoothX,state.x,7,dt)");
    expect(html).toContain("glanceSmooth=expLerp(glanceSmooth");
    // fixed physics substeps + dynamic resolution instead of judder
    expect(html).toContain("Math.ceil(total/(1/60))");
    expect(html).toContain("dynScale");
  });
});
