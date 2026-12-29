import {readFileSync} from "node:fs";import {describe,expect,it} from "vitest";
const h=readFileSync("public/driving-simulator.html","utf8");
function fn(n:string){const m=h.match(new RegExp("function "+n+"\\([^)]*\\)\\{[^}]*\\}"));if(!m)throw Error(n);return eval("("+m[0]+")");}
describe("driving camera arrival dust",()=>{
 it("rear camera compact top",()=>{expect(h).toContain("width:min(200px,38vw)");expect(h).toContain("width:min(176px,46vw)");expect(h).toContain("#rearCam{top:calc(var(--hud-h,112px) + 8px)");});
 it("bounce grows with speed",()=>{expect(h).toContain("amp:Math.min(.62,.06+v*v*.00028)");expect(h).toContain("bumpOffset(state.bumpT");});
 it("dust after rain and arrival bay",()=>{const d=fn("dustZone"),a=fn("arrivalBay");expect(d(2400)).toBe(true);expect(d(2200)).toBe(false);expect(a(3430,2.7)).toBe(true);expect(a(3470,2)).toBe(false);expect(a(3430,0.5)).toBe(false);expect(a(3430,4.2)).toBe(false);expect(h).toContain("arrivalCloseT>=0.45");expect(h).toContain("state.s>=3470");});
 it("dust scored lights speed",()=>{expect(h).toContain("لم تشغّل الأنوار أثناء الغبار");expect(h).toContain("سرعة عالية أثناء الغبار");expect(h).toContain("dustOverlay");});
});
