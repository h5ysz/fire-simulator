import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getSim3dRoom } from "@/components/sim3d/room-config";

const driving = readFileSync("public/driving-simulator.html", "utf8");

// Extract a pure top-level function from the simulator and evaluate it,
// so the arithmetic under test is the arithmetic that ships.
function pureFn<T extends (...args: never[]) => unknown>(name: string): T {
  const start = driving.indexOf(`function ${name}(`);
  expect(start, name).toBeGreaterThan(-1);
  let depth = 0;
  let end = start;
  for (let i = driving.indexOf("{", start); i < driving.length; i++) {
    if (driving[i] === "{") depth++;
    else if (driving[i] === "}") {
      depth--;
      if (depth === 0) {
        end = i + 1;
        break;
      }
    }
  }
  return new Function(`${driving.slice(start, end)}; return ${name};`)() as T;
}

const hornAbuseDue = pureFn<(times: number[], now: number, last: number) => boolean>("hornAbuseDue");
const gearShiftAllowed = pureFn<(speed: number) => boolean>("gearShiftAllowed");
const reverseSpeedNext =
  pureFn<(speed: number, gas: boolean, brake: boolean, dt: number) => number>("reverseSpeedNext");
const cruiseSpeedNext =
  pureFn<(speed: number, target: number, dt: number) => number>("cruiseSpeedNext");
const cruiseUnsafeReason =
  pureFn<(s: number, ctx?: Record<string, boolean>) => string | null>("cruiseUnsafeReason");
const cruiseSetAllowed =
  pureFn<(speed: number, reason: string | null) => boolean>("cruiseSetAllowed");

describe("horn / reverse / cruise buttons, keys and guide", () => {
  it("buttons appear after moving off, bilingual, with state labels", () => {
    expect(driving).toContain('addBtn("horn","📯",T("بوري","Horn")');
    expect(driving).toContain('T("رجوع للخلف","Reverse")');
    expect(driving).toContain('T("تقدم D","Forward D")');
    expect(driving).toContain('T("مثبت السرعة","Cruise")');
    expect(driving).toContain('" — إلغاء","Cruise "');
    // Horn + indicators are available before move-off too (mobile);
    // reverse/cruise stay in the movedOff branch.
    const movedOffBranch = driving.indexOf('addBtn("checkBoth"');
    expect(driving.indexOf('addBtn("horn"')).toBeLessThan(movedOffBranch);
    expect(driving.indexOf('addBtn("gear"')).toBeGreaterThan(movedOffBranch);
    expect(driving.indexOf('addBtn("cruise"')).toBeGreaterThan(movedOffBranch);
    expect(driving).toContain('bar.classList.toggle("prep",!state.movedOff)');
  });

  it("physical keys F horn, V gear, T cruise (Arabic layout safe)", () => {
    expect(driving).toContain('e.code==="KeyF")doHorn()');
    expect(driving).toContain('e.code==="KeyV")toggleGear()');
    expect(driving).toContain('e.code==="KeyT")toggleCruise()');
  });

  it("entry guide how-to, keys and ordered procedure mention all three, bilingual", () => {
    expect(driving).toContain("البوري تنبيه قصير عند خطر أمامك ولا يغني عن الفرملة");
    expect(driving).toContain("the horn is a short warning for a hazard ahead and never replaces braking");
    expect(driving).toContain("<b>F</b> بوري، <b>V</b> رجوع للخلف/تقدم، <b>T</b> مثبت السرعة");
    expect(driving).toContain("<b>F</b> horn, <b>V</b> reverse/forward gear, <b>T</b> cruise control");
    expect(driving).toContain("ولا ترجع للخلف إلا متوقفًا تمامًا بعد فحص المرايا والنقطة العمياء");
    expect(driving).toContain("reverse only when fully stopped after mirror/blind-spot checks");
    expect(driving).toContain("ولا تثبّت السرعة إلا بين 40–60");
    expect(driving).toContain("set cruise only at 40–60");
    // ordered procedure step comes before the arrival step
    expect(driving.indexOf("استخدم البوري بوريًا قصيرًا")).toBeLessThan(
      driving.indexOf('data-ar="عند الوصول:'),
    );
  });

  it("room-config entryGuide and passSequence stay in sync", () => {
    const room = getSim3dRoom("DEFENSIVE_DRIVING")!;
    const procedures = room.entryGuide.procedures.map((s) => `${s.ar} ${s.en}`).join(" ");
    expect(procedures).toContain("رجوع للخلف R");
    expect(procedures).toContain("مثبت سرعة فقط 40–60");
    expect(procedures).toContain("Reverse (R) only when stopped");
    const pass = room.passSequence.map((s) => `${s.ar} ${s.en}`).join(" ");
    expect(pass).toContain("بوري للتنبيه لا بدل الفرملة");
    expect(pass).toContain("cruise only on a safe stretch");
  });

  it("rubric is bilingual for horn abuse, reverse faults and unsafe cruise", () => {
    expect(driving).toContain("إساءة استخدام البوري: أكثر من 3 مرات دون خطر خلال 10 ثوانٍ");
    expect(driving).toContain("Horn abuse: more than 3 honks with no hazard within 10 seconds");
    expect(driving).toContain("تبديل الغيار إلى الرجوع R أو التقدم D أثناء الحركة");
    expect(driving).toContain("الرجوع للخلف دون فحص مرايا / نقطة عمياء حديث");
    expect(driving).toContain("الرجوع للخلف بسرعة فوق 8 كم/ساعة باستمرار");
    expect(driving).toContain("تثبيت السرعة خارج 40–60 أو في منطقة غير آمنة");
    expect(driving).toContain("Setting cruise outside 40–60 or in an unsafe zone");
  });
});

describe("horn logic", () => {
  it("dual-tone audible horn, context detection, hesitation, never replaces braking", () => {
    expect(driving).toContain("[400,500].forEach");
    expect(driving).toContain("function hornContext()");
    for (const ctx of ['return "ped"', 'return "camel"', 'return "bus"', 'return "emergency"', 'return "cross"', 'return "lead"'])
      expect(driving).toContain(ctx);
    expect(driving).toContain("state.hesitatePedUntil=state.elapsed+1.6");
    expect(driving).toContain("state.hesitateCamelUntil=state.elapsed+1.6");
    expect(driving).toContain("البوري لا يغني عنها");
    expect(driving).toContain("the horn never replaces them");
  });

  it("abuse: >3 no-hazard honks in 10s deducts once per 20s", () => {
    expect(hornAbuseDue([0, 2, 4], 5, -99)).toBe(false);
    expect(hornAbuseDue([0, 2, 4, 6], 7, -99)).toBe(true);
    expect(hornAbuseDue([0, 2, 4, 6], 7, 0)).toBe(false); // within 20s cooldown
    expect(hornAbuseDue([0, 2, 4, 6], 27, 7)).toBe(false); // honks aged out
    expect(driving).toContain("deduct(5,\"إساءة استخدام البوري دون خطر");
  });
});

describe("reverse logic", () => {
  it("gear shifts only when stopped (<2 km/h either direction)", () => {
    expect(gearShiftAllowed(0)).toBe(true);
    expect(gearShiftAllowed(1.9)).toBe(true);
    expect(gearShiftAllowed(2)).toBe(false);
    expect(gearShiftAllowed(-5)).toBe(false);
    expect(driving).toContain("حاولت تبديل الغيار أثناء الحركة");
    expect(driving).toContain("رجعت للخلف دون فحص مرايا / نقطة عمياء حديث");
  });

  it("signed speed: gas reverses to at most ~12, brake stops at zero", () => {
    let speed = 0;
    for (let i = 0; i < 600; i++) speed = reverseSpeedNext(speed, true, false, 1 / 60);
    expect(speed).toBeLessThan(-8);
    expect(speed).toBeGreaterThanOrEqual(-12);
    for (let i = 0; i < 120; i++) speed = reverseSpeedNext(speed, false, true, 1 / 60);
    expect(speed).toBe(0);
    // coasting in reverse decays to a stop, never rolls forward
    speed = -6;
    for (let i = 0; i < 600; i++) speed = reverseSpeedNext(speed, false, false, 1 / 60);
    expect(speed).toBe(0);
    expect(driving).toContain("if(state.s<0){state.s=0;");
    expect(driving).toContain("رجعت للخلف بسرعة عالية");
    expect(driving).toContain("state.reverseFastT>=1.2");
  });

  it("rear camera renders the real scene behind with label and guidelines", () => {
    expect(driving).toContain('id="rearCam"');
    expect(driving).toContain("كاميرا الرجوع — V"); // reverse gear key is V
    expect(driving).toContain("Rear camera — V");
    expect(driving).toContain("rearCam3d=new THREE.PerspectiveCamera");
    expect(driving).toContain("routePoint(state.s-26,state.x,.35)");
    expect(driving).toContain("renderer.render(scene,rearCam3d)");
    expect(driving).toContain('state.gear==="R"');
    // rear camera: small strip at the very top (rear-view-mirror position),
    // never mid-screen on the phone
    expect(driving).toContain("#rearCam{top:calc(var(--hud-h,148px) + 8px);width:min(176px,46vw)}");
    expect(driving).toContain("#rearCam{top:calc(var(--hud-h,92px) + 8px);width:min(190px,30vw)}");
    // dash + HUD show gear and absolute speed
    expect(driving).toContain('document.getElementById("gearVal").textContent=state.gear');
    expect(driving).toContain("Math.round(Math.abs(state.speed))");
    // collisions/bump use absolute speed so reversing contact still counts
    expect(driving).toContain("if(Math.abs(state.speed)<=10){");
  });
});

describe("cruise logic", () => {
  it("safe only on dry open straight stretches; hazards are unsafe", () => {
    expect(cruiseUnsafeReason(150)).toBeNull();
    expect(cruiseUnsafeReason(960)).toBeNull();
    expect(cruiseUnsafeReason(2700)).toBeNull();
    expect(cruiseUnsafeReason(2200)).toBe("rain");
    expect(cruiseUnsafeReason(1200)).toBe("school");
    expect(cruiseUnsafeReason(1450)).toBe("bump");
    expect(cruiseUnsafeReason(1600)).toBe("works");
    expect(cruiseUnsafeReason(1850)).toBe("camel");
    expect(cruiseUnsafeReason(620)).toBe("turn");
    expect(cruiseUnsafeReason(2550)).toBe("roundabout");
    expect(cruiseUnsafeReason(3250)).toBe("emergency");
    expect(cruiseUnsafeReason(150, { rain: true })).toBe("rain");
    expect(cruiseUnsafeReason(150, { phone: true })).toBeNull(); // ringing phone does not cancel cruise
    expect(cruiseUnsafeReason(150, { gapClose: true })).toBe("gap");
    expect(cruiseUnsafeReason(420)).toBeNull();
    expect(cruiseUnsafeReason(2900)).toBeNull();
    expect(cruiseUnsafeReason(500)).toBe("notOpen");
  });

  it("set only 40–60, maintains target, brake/gas/hazard behaviour wired", () => {
    expect(cruiseSetAllowed(39, null)).toBe(false);
    expect(cruiseSetAllowed(40, null)).toBe(true);
    expect(cruiseSetAllowed(60, null)).toBe(true);
    expect(cruiseSetAllowed(61, null)).toBe(false);
    expect(cruiseSetAllowed(50, "rain")).toBe(false);
    let speed = 44;
    for (let i = 0; i < 600; i++) speed = cruiseSpeedNext(speed, 52, 1 / 60);
    expect(speed).toBe(52); // actually holds the set speed exactly
    expect(driving).toContain('if(input.brake)cancelCruise("brake")');
    expect(driving).toContain('cancelCruise("hazard")');
    expect(driving).toContain("state.cruise.on&&canDrive&&!input.brake"); // holds even while gas still held
    expect(driving).toContain("مثبت سرعة آمن في مقطع مفتوح");
    expect(driving).toContain("حاولت تثبيت السرعة خارج 40–60 أو في منطقة غير آمنة");
    expect(driving).toContain('T("مثبت ","CRUISE ")+state.cruise.target');
  });

  it("autopilot stays in D with no cruise; scoring rules preserved", () => {
    expect(driving).toContain('state.gear="D";state.cruise.on=false; /* autopilot always drives forward, no cruise */');
    expect(driving).toContain("الانسحاب ليس حلًا");
    expect(driving).toContain("deductSilent(50");
  });
});
